import { eq, inArray, sql } from 'drizzle-orm';
import { createDbClient } from '../db/client.js';
import { episodes, importOffsets, liens, medias } from '../db/neon/schema.js';
import { notifyBrainBatch } from '../utils/batch-import.js';
import { createLog } from '../utils/log.js';

const MIN_DURATION_SEC = 1200; // 20 min
const MAX_DURATION_SEC = 12600; // 3h30
const DM_CURSOR_KEY = 'drama_dm_cursor';
const YT_CURSOR_KEY = 'drama_yt_cursor';
const DM_MAX_PAGES = 10;

const DM_DISCOVERY_QUERIES = [
  'short drama full',
  'short drama vf',
  'short drama vostfr',
  'vertical drama full',
  'full drama eng sub',
  'ceo short drama full',
  'billionaire short drama full',
  'mafia short drama full',
  'reborn short drama full',
  'alpha short drama full',
];

const YT_DISCOVERY_QUERIES = [
  'short drama full movie eng sub',
  'short drama vf complet',
  'vertical drama full movie',
  'billionaire short drama full movie',
  'ceo short drama full movie eng sub',
  'mafia short drama full movie',
  'short drama vostfr complet',
  'reborn short drama full movie',
];

const UA = 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36';
const YT_HEADERS = {
  'User-Agent': UA,
  'Accept-Language': 'en-US,en;q=0.9',
  'Cookie': 'CONSENT=YES+cb.20210328-17-p0.en+FX+667',
};

export interface DramaEpisodeInput {
  number: number;
  title: string;
  durationSec: number;
  url: string;
  allowEmbed: boolean;
}

export interface DramaCandidate {
  source: 'dailymotion_video' | 'dailymotion_playlist' | 'dailymotion_playlist_single' | 'youtube_video' | 'youtube_playlist';
  feed: 'relevance' | 'recent' | 'channel_playlist' | 'playlist';
  externalId: string;
  rawTitle: string;
  description?: string;
  tags?: string[];
  firstVideoTitle?: string;
  createdTimeSec?: number;
  durationSec: number;
  apiLang: string;
  allowEmbed: boolean;
  thumbnail: string | null;
  ownerId?: string;
  channel: string;
  url: string;
  embedUrl: string;
  isMultiEpisodePlaylist: boolean;
  episodeCount: number;
  episodes: DramaEpisodeInput[];
}

export interface DramaLinkInput {
  source: DramaCandidate['source'];
  sourceSite: 'dailymotion' | 'youtube';
  playerHost: string;
  externalId: string;
  url: string;
  embedUrl: string;
  mode: 'embed' | 'external';
  language: 'FR' | 'EN';
  hasSubtitles: boolean;
  durationSec: number;
  channel: string;
  episodeCount: number;
  episodes: DramaEpisodeInput[];
}

export interface DeduplicatedDrama {
  cleanTitle: string;
  normTitle: string;
  rawTitle: string;
  externalId: string;
  metadataSource: 'dailymotion' | 'youtube';
  synopsis: string;
  genres: string;
  year?: number;
  durationSec: number;
  primaryLanguage: 'FR' | 'EN';
  languages: ('FR' | 'EN')[];
  thumbnail: string | null;
  isMultiEpisodePlaylist: boolean;
  episodeCount: number;
  links: DramaLinkInput[];
}

const FORMAT_BLACKLIST_RE = /\b(trailer|teaser|bande[\s-]?annonce|recap|explained|review|reaction|podcast|interview|gameplay|walkthrough|let'?s\s+play|soundtrack|official\s+mv|ost|behind\s+the\s+scenes)\b/i;
const STANDALONE_EP_RE = /\b(?:ep(?:isode)?|part|pt)\s*\.?\s*0?1\b/i;
const FULL_MARKER_RE = /\b(full|complete|all\s+episodes|complet|int[eé]gral)\b/i;
const GENERIC_TITLE_RE = /^(?:(?:short|full|vertical|unknown|mini|ai|chinese|korean|japanese|english|french|hindi|spanish|new|best|hot)\s+)*(?:drama|series|movie|film|episode|episodes|chinese|korean|japanese|english|french|hindi|spanish)\s*\d*$/i;
const RECENT_DRAMA_SIGNAL_RE = /\b(short\s*drama|vertical\s*drama|mini\s*drama|full\s*drama|full\s*episodes?|complete\s*episodes?|dramabox|reelshort|dramawave|ceo|billionaire|trillionaire|mafia|heiress|alpha|reborn|pdg|milliardaire|trillionnaire|vf|vostfr|eng\s*sub|eng\s*dub)\b/i;
const PLAYLIST_SHORT_DRAMA_SIGNAL_RE = /\b(short\s*drama|vertical\s*drama|mini\s*drama|reelshort|dramabox|dramawave|billionaire|ceo|heiress|alpha|mafia)\b/i;
const FILENAME_RE = /\.(?:mp4|mkv|avi|mov|webm)$/i;
const SUBTITLES_RE = /\b(eng\s*sub|english\s*sub(?:titled)?|sub\s*eng|vostfr|stfr|french\s*sub|sous[\s-]?titres?\s*fr|sub(?:titles)?)\b/i;

function sleep(ms: number): Promise<void> {
  return new Promise((r) => setTimeout(r, ms));
}

async function fetchJson(url: string, headers: Record<string, string> = { 'User-Agent': UA }): Promise<any> {
  const res = await fetch(url, { headers, signal: AbortSignal.timeout(15000) });
  if (!res.ok) throw new Error(`HTTP ${res.status} for ${url}`);
  return res.json();
}

async function fetchTextWithRetry(url: string, headers: Record<string, string>, retries = 1): Promise<string> {
  for (let attempt = 0; ; attempt++) {
    try {
      const res = await fetch(url, { headers, signal: AbortSignal.timeout(15000) });
      if (!res.ok) throw new Error(`HTTP ${res.status} for ${url}`);
      return await res.text();
    } catch (err) {
      if (attempt >= retries) throw err;
      await sleep(1000);
    }
  }
}

export function parseDurationText(txt: string): number {
  if (!txt || typeof txt !== 'string') return 0;
  const parts = txt.trim().split(':').map((p) => parseInt(p, 10));
  if (parts.some((n) => Number.isNaN(n))) return 0;
  if (parts.length === 3) return parts[0] * 3600 + parts[1] * 60 + parts[2];
  if (parts.length === 2) return parts[0] * 60 + parts[1];
  if (parts.length === 1) return parts[0];
  return 0;
}

export function cleanDramaTitle(rawTitle: string): string {
  let t = String(rawTitle || '').normalize('NFKC').trim();
  t = t.replace(/[\p{Emoji_Presentation}\p{Extended_Pictographic}\uFE0F\u200D]/gu, ' ');
  t = t.replace(/#\S+/g, ' ');
  t = t.replace(/【[^】]*】/g, ' ');
  t = t.replace(/《[^》]*》/g, ' ');
  t = t.replace(/\[[^\]]*\]/g, ' ');
  t = t.replace(/\(([^)]*)\)/g, (full, inner) => {
    if (/(eng|sub|dub|vf|vostfr|full|movie|drama|episode|complete|complet|hd|720p|1080p|4k|202\d)/i.test(inner)) {
      return ' ';
    }
    return full;
  });

  const segments = t.split(/\s*[|｜]\s*/).map((s) => s.trim()).filter(Boolean);
  const keptSegments = segments.filter((seg) => {
    if (/^(?:full(?:\s+short|\s+vertical)?\s+(?:drama|movie)|short\s+drama(?:\s+\d+)?|vertical\s+drama|eng(?:lish)?\s*(?:sub|dub)|vf|vostfr|complete(?:\s+series|\s+short\s+drama|\s+episodes?)?|full\s+episodes?|full\s+season|new|hd|720p|1080p|202\d)$/i.test(seg)) {
      return false;
    }
    if (/^(?:lesbian\s+)?(?:romance|revenge|love-?torture|hidden\s+identity|billionaire|ceo|drama)(?:\s+full\s+movie)?(?:\s*,\s*.*)?$/i.test(seg) && segments.length > 1) {
      return false;
    }
    return true;
  });
  t = (keptSegments[0] ?? segments[0] ?? t).trim();

  const noisePatterns = [
    /^(?:vf|vostfr|eng\s*sub|eng\s*dub|full(?:\s+movie|\s+hd)?)\s*(?:[:\-–—]\s*|\s+)/gi,
    /\s*[-–—]\s*(?:full\s+(?:short|vertical)?\s*(?:drama|movie)|complete\s+(?:short\s+)?drama|complete\s+episodes?|movie\s+version|eng(?:lish)?\s*(?:sub|dub)|vf|vostfr).*$/gi,
    /\b(?:full\s+short\s+drama|full\s+vertical\s+drama|full\s+english\s+drama|full\s+drama|full\s+movie|complete\s+short\s+drama|complete\s+series|complete\s+episodes?|full\s+episodes?|full\s+season|full\s+ep|movie\s+version|english\s+sub(?:titled)?|eng\s*sub|eng\s*dub|short\s+drama|vertical\s+drama|mini\s+drama|cdrama|kdrama|hd\s*720p|1080p|720p|4k|hd)\b/gi,
    /\b(?:full|complete|complet|int[eé]gral|new|series|hd)\b\s*$/gi,
    /\b(?:202[0-9])\b/g,
  ];
  for (const re of noisePatterns) {
    t = t.replace(re, ' ');
  }
  t = t
    .replace(/^[\s\-–—_:|,/\\!！.…]+|[\s\-–—_:|,/\\.…]+$/g, '')
    .replace(/\s+/g, ' ')
    .trim();
  t = t.replace(/(?:\s+|[-–—]\s*)\b(?:full|complete|complet|int[eé]gral|new|series|hd)\b$/gi, '');

  return t
    .replace(/^[\s\-–—_:|,/\\!！.…]+|[\s\-–—_:|,/\\.…]+$/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

export function normalizeForDedup(title: string): string {
  return String(title || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

export function toSlug(title: string): string {
  return String(title || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 450);
}

/**
 * Priorise les sous-titres / doublages FR et EN dans le titre ou les tags avant
 * la langue audio de l'API (ex. un drama audio zh/ko sous-titré Eng Sub reste EN).
 */
export function detectLanguage(rawTitle: string, apiLang = '', tags: string[] = []): 'FR' | 'EN' | 'OTHER' {
  const combined = `${String(rawTitle || '')} ${Array.isArray(tags) ? tags.join(' ') : ''}`.normalize('NFKC');
  const lang = String(apiLang || '').toLowerCase();

  if (
    /\b(vf|vostfr|stfr|french\s*sub|sous[\s-]?titres?\s*fr|fran[cç]ais|french|mariage|enceinte|quitt[eé]e?|[eé]pouse|pdg|milliardaire|trillionnaire|vengeance|seconde\s+chance|belle-m[eè]re|fermi[eè]re|mendiant|sir[eè]ne|s[oœ]ur|humili[eé]|pauvre|ouvrier|cach[eé])\b/i.test(combined)
  ) {
    return 'FR';
  }
  if (/\b(eng\s*sub|english\s*sub(?:titled)?|sub\s*eng|eng\s*dub|english\s*dub)\b/i.test(combined)) {
    return 'EN';
  }
  if (lang === 'fr') return 'FR';
  if (lang === 'en') return 'EN';
  if (lang) return 'OTHER';
  if (/\b(espa[nñ]ol|sub\s*esp|latino|portugu[eê]s|dublado|bilion[aá]rio|abuelo|enfermeiro|melora\s+drama)\b/i.test(combined)) {
    return 'OTHER';
  }
  return 'EN';
}

export function extractDramaGenres(rawTitle: string, tags: string[] = [], isMultiEpisodePlaylist = false): string {
  const text = `${rawTitle} ${tags.join(' ')}`;
  const genres = ['Short Drama', isMultiEpisodePlaylist ? 'Série' : 'Film'];
  const subGenres: Array<[string, RegExp]> = [
    ['Romance', /\b(romance|love|bride|wife|husband|married|marriage|kiss)\b/i],
    ['Mafia', /\b(mafia|don|godfather|underworld|gang|cartel)\b/i],
    ['Billionaire', /\b(billionaire|trillionaire|ceo|boss|heiress|rich|milliardaire|trillionnaire|pdg)\b/i],
    ['Revenge', /\b(revenge|betrayed|betrayal|vengeance|divorce|divorced|cheat)\b/i],
    ['Fantasy', /\b(alpha|lycan|werewolf|dragon|witch|magic|reborn|transmigrated|cursed|elf|snake|princess|dynasty)\b/i],
    ['Esports', /\b(esports?|gaming|gamer)\b/i],
  ];
  for (const [label, re] of subGenres) {
    if (re.test(text)) genres.push(label);
  }
  return genres.join(', ');
}

export function extractDramaYear(rawTitle: string, createdTimeSec?: number): number | undefined {
  const m = String(rawTitle || '').match(/\b(202[0-9])\b/);
  if (m) return parseInt(m[1], 10);
  if (createdTimeSec && createdTimeSec > 0) {
    return new Date(createdTimeSec * 1000).getUTCFullYear();
  }
  return undefined;
}

function isRandomHashOrFilename(rawTitle: string, cleanTitle: string): boolean {
  if (FILENAME_RE.test(rawTitle.trim()) || FILENAME_RE.test(cleanTitle)) return true;
  if (!/\s/.test(cleanTitle) && cleanTitle.length >= 16 && /[a-z]/.test(cleanTitle) && /[A-Z]/.test(cleanTitle) && /\d/.test(cleanTitle)) {
    return true;
  }
  return false;
}

export function evaluateDramaCandidate(item: DramaCandidate): { ok: true; cleanTitle: string } | { ok: false; reason: string } {
  const { rawTitle, description, tags, durationSec, isMultiEpisodePlaylist, episodeCount, source, feed, channel, firstVideoTitle } = item;

  if (FILENAME_RE.test(rawTitle.trim())) {
    return { ok: false, reason: 'raw_filename' };
  }

  if (!isMultiEpisodePlaylist) {
    if (!durationSec || durationSec < MIN_DURATION_SEC) {
      return { ok: false, reason: `duration_too_short (${durationSec}s < ${MIN_DURATION_SEC}s)` };
    }
    if (durationSec > MAX_DURATION_SEC) {
      return { ok: false, reason: `duration_too_long (${durationSec}s > ${MAX_DURATION_SEC}s)` };
    }
  } else {
    if ((episodeCount || 0) < 10 && durationSec < MIN_DURATION_SEC) {
      return { ok: false, reason: `playlist_incomplete (eps=${episodeCount}, dur=${durationSec}s)` };
    }
    if (source === 'dailymotion_playlist') {
      const combinedSignal = `${rawTitle} ${firstVideoTitle || ''} ${channel || ''}`;
      if (!PLAYLIST_SHORT_DRAMA_SIGNAL_RE.test(combinedSignal)) {
        return { ok: false, reason: 'playlist_no_short_drama_signal' };
      }
    }
  }

  if (FORMAT_BLACKLIST_RE.test(rawTitle)) {
    return { ok: false, reason: 'format_blacklist' };
  }

  if (!isMultiEpisodePlaylist && STANDALONE_EP_RE.test(rawTitle) && !FULL_MARKER_RE.test(rawTitle)) {
    return { ok: false, reason: 'standalone_episode_1' };
  }

  if (feed === 'recent') {
    const tagStr = Array.isArray(tags) ? tags.join(' ') : '';
    const recentSignal = `${rawTitle} ${description || ''} ${tagStr}`;
    if (!RECENT_DRAMA_SIGNAL_RE.test(recentSignal)) {
      return { ok: false, reason: 'recent_missing_drama_signal' };
    }
  }

  const cleanTitle = cleanDramaTitle(rawTitle);
  if (!cleanTitle || cleanTitle.length < 4) {
    return { ok: false, reason: `empty_or_short_clean_title (${cleanTitle})` };
  }
  if (isRandomHashOrFilename(rawTitle, cleanTitle)) {
    return { ok: false, reason: 'random_hash_or_filename' };
  }
  if (GENERIC_TITLE_RE.test(cleanTitle) || /^episode\b/i.test(cleanTitle)) {
    return { ok: false, reason: `generic_title (${cleanTitle})` };
  }

  return { ok: true, cleanTitle };
}

export function scoreDramaLink(link: Pick<DramaLinkInput, 'language' | 'mode'>): number {
  const langScore = link.language === 'FR' ? 4 : 2;
  const modeScore = link.mode === 'embed' ? 1 : 0;
  return langScore + modeScore; // FR embed=5, FR external=4, EN embed=3, EN external=2
}

export function toEmbedUrl(url: string): string | null {
  try {
    const u = new URL(url);
    const host = u.hostname.replace(/^www\./, '');
    if (host === 'dailymotion.com' || host === 'dai.ly') {
      const dmMatch = u.pathname.match(/\/(?:embed\/)?video\/([a-zA-Z0-9]+)/);
      if (dmMatch) return `https://www.dailymotion.com/embed/video/${dmMatch[1]}`;
      if (host === 'dai.ly') {
        const id = u.pathname.replace(/^\//, '').split('/')[0];
        if (id) return `https://www.dailymotion.com/embed/video/${id}`;
      }
    }
    if (host === 'youtube.com' || host === 'm.youtube.com' || host === 'youtu.be') {
      if (u.pathname.startsWith('/embed/')) return url;
      const listId = u.searchParams.get('list');
      if (u.pathname === '/playlist' && listId) {
        return `https://www.youtube.com/embed/videoseries?list=${encodeURIComponent(listId)}`;
      }
      const vId = host === 'youtu.be'
        ? u.pathname.replace(/^\//, '').split('/')[0]
        : u.searchParams.get('v');
      if (vId) return `https://www.youtube.com/embed/${vId}`;
    }
  } catch {
    return null;
  }
  return null;
}

export function interleaveBySource<T extends { metadataSource: 'dailymotion' | 'youtube' }>(items: T[]): T[] {
  const dm = items.filter((i) => i.metadataSource === 'dailymotion');
  const yt = items.filter((i) => i.metadataSource === 'youtube');
  const out: T[] = [];
  const max = Math.max(dm.length, yt.length);
  for (let i = 0; i < max; i++) {
    if (i < dm.length) out.push(dm[i]);
    if (i < yt.length) out.push(yt[i]);
  }
  return out;
}

async function fetchDailymotionVideos(dmCursor: number): Promise<DramaCandidate[]> {
  const totalSlots = DM_DISCOVERY_QUERIES.length * DM_MAX_PAGES;
  const slot1 = dmCursor % totalSlots;
  const slot2 = (dmCursor + 1) % totalSlots;

  const specs: Array<{ q: string; page: number; sort: 'relevance' | 'recent'; feed: 'relevance' | 'recent' }> = [
    { q: 'short drama full', page: 1, sort: 'recent', feed: 'recent' },
    { q: 'short drama vf', page: 1, sort: 'recent', feed: 'recent' },
    { q: 'vertical drama full', page: 1, sort: 'recent', feed: 'recent' },
    {
      q: DM_DISCOVERY_QUERIES[Math.floor(slot1 / DM_MAX_PAGES)],
      page: (slot1 % DM_MAX_PAGES) + 1,
      sort: 'relevance',
      feed: 'relevance',
    },
    {
      q: DM_DISCOVERY_QUERIES[Math.floor(slot2 / DM_MAX_PAGES)],
      page: (slot2 % DM_MAX_PAGES) + 1,
      sort: 'relevance',
      feed: 'relevance',
    },
  ];

  const byId = new Map<string, DramaCandidate>();

  for (const { q, page, sort, feed } of specs) {
    const params = new URLSearchParams({
      search: q,
      sort,
      page: String(page),
      limit: '40',
      fields: 'id,title,description,tags,duration,language,allow_embed,thumbnail_720_url,owner,owner.username,created_time',
    });
    try {
      const data = await fetchJson(`https://api.dailymotion.com/videos?${params}`);
      for (const v of data.list || []) {
        if (!v?.id || byId.has(v.id)) continue;
        byId.set(v.id, {
          source: 'dailymotion_video',
          feed,
          externalId: `dm:${v.id}`,
          rawTitle: v.title || '',
          description: v.description || '',
          tags: Array.isArray(v.tags) ? v.tags : [],
          createdTimeSec: typeof v.created_time === 'number' ? v.created_time : undefined,
          durationSec: v.duration || 0,
          apiLang: v.language || '',
          allowEmbed: Boolean(v.allow_embed),
          thumbnail: v.thumbnail_720_url || null,
          ownerId: v.owner || '',
          channel: v['owner.username'] || '',
          url: `https://www.dailymotion.com/video/${v.id}`,
          embedUrl: `https://www.dailymotion.com/embed/video/${v.id}`,
          isMultiEpisodePlaylist: false,
          episodeCount: 1,
          episodes: [],
        });
      }
    } catch (err: any) {
      console.warn(`Dailymotion query failed (${q}, p=${page}, ${sort}): ${err?.message || err}`);
    }
    await sleep(180);
  }
  return [...byId.values()];
}

async function fetchDailymotionPlaylists(owners: Array<{ ownerId: string; channel: string }>): Promise<DramaCandidate[]> {
  const items: DramaCandidate[] = [];
  for (const { ownerId, channel } of owners.slice(0, 6)) {
    try {
      const pls = await fetchJson(
        `https://api.dailymotion.com/user/${encodeURIComponent(ownerId)}/playlists?limit=10&fields=id,name,videos_total`
      );
      for (const p of pls.list || []) {
        if (!p?.id || !p.videos_total || p.videos_total < 1) continue;
        try {
          const vidsRes = await fetchJson(
            `https://api.dailymotion.com/playlist/${encodeURIComponent(p.id)}/videos?limit=50&fields=id,title,duration,language,allow_embed,thumbnail_720_url,created_time`
          );
          const vids: any[] = vidsRes.list || [];
          if (vids.length === 0) continue;
          const totalDur = vids.reduce((s, v) => s + (v.duration || 0), 0);
          const allEmbed = vids.every((v) => v.allow_embed);
          const first = vids[0];
          const isMulti = vids.length >= 2;
          items.push({
            source: isMulti ? 'dailymotion_playlist' : 'dailymotion_playlist_single',
            feed: 'channel_playlist',
            externalId: `dmp:${p.id}`,
            rawTitle: p.name || first.title || '',
            firstVideoTitle: first.title || '',
            createdTimeSec: typeof first.created_time === 'number' ? first.created_time : undefined,
            durationSec: totalDur,
            apiLang: first.language || '',
            allowEmbed: allEmbed,
            thumbnail: first.thumbnail_720_url || null,
            ownerId,
            channel: channel || ownerId,
            url: isMulti
              ? `https://www.dailymotion.com/playlist/${p.id}`
              : `https://www.dailymotion.com/video/${first.id}`,
            embedUrl: `https://www.dailymotion.com/embed/video/${first.id}`,
            isMultiEpisodePlaylist: isMulti,
            episodeCount: vids.length,
            episodes: vids.map((v, idx) => ({
              number: idx + 1,
              title: v.title || `Episode ${idx + 1}`,
              durationSec: v.duration || 0,
              url: `https://www.dailymotion.com/video/${v.id}`,
              allowEmbed: Boolean(v.allow_embed),
            })),
          });
        } catch {
          // Ignore individual playlist errors
        }
        await sleep(150);
      }
    } catch {
      // Ignore 404 when owner has no public playlists
    }
  }
  return items;
}

function extractYtInitialData(html: string): any {
  const m = html.match(/var ytInitialData = (\{.*?\});<\/script>/);
  if (!m) return null;
  try {
    return JSON.parse(m[1]);
  } catch {
    return null;
  }
}

async function mapConcurrent<T, R>(items: T[], limit: number, fn: (item: T) => Promise<R>): Promise<R[]> {
  const results = new Array<R>(items.length);
  let nextIdx = 0;
  async function worker() {
    while (nextIdx < items.length) {
      const idx = nextIdx++;
      results[idx] = await fn(items[idx]);
    }
  }
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, () => worker()));
  return results;
}

async function fetchYouTubeVideos(ytCursor: number): Promise<DramaCandidate[]> {
  const q1 = YT_DISCOVERY_QUERIES[ytCursor % YT_DISCOVERY_QUERIES.length];
  const q2 = YT_DISCOVERY_QUERIES[(ytCursor + 1) % YT_DISCOVERY_QUERIES.length];

  const specs: Array<{ q: string; sp: string; feed: 'relevance' | 'recent' }> = [
    { q: 'short drama full movie eng sub', sp: 'CAI%253D', feed: 'recent' },
    { q: 'short drama vf complet', sp: 'CAI%253D', feed: 'recent' },
    { q: q1, sp: '', feed: 'relevance' },
    { q: q2, sp: '', feed: 'relevance' },
  ];
  const byId = new Map<string, DramaCandidate>();

  for (const { q, sp, feed } of specs) {
    try {
      const spParam = sp ? `&sp=${sp}` : '';
      const html = await fetchTextWithRetry(
        `https://www.youtube.com/results?search_query=${encodeURIComponent(q)}${spParam}`,
        YT_HEADERS,
        1
      );
      const data = extractYtInitialData(html);
      const sections =
        data?.contents?.twoColumnSearchResultsRenderer?.primaryContents?.sectionListRenderer?.contents || [];
      for (const sec of sections) {
        for (const item of sec?.itemSectionRenderer?.contents || []) {
          const vr = item.videoRenderer;
          if (!vr?.videoId || byId.has(vr.videoId)) continue;
          const rawTitle = (vr.title?.runs || []).map((r: any) => r.text).join('');
          const durTxt = vr.lengthText?.simpleText || '';
          const durationSec = parseDurationText(durTxt);
          const owner = (vr.ownerText?.runs || []).map((r: any) => r.text).join('');
          const thumbs = vr.thumbnail?.thumbnails || [];
          const thumbnail = thumbs[thumbs.length - 1]?.url || null;
          byId.set(vr.videoId, {
            source: 'youtube_video',
            feed,
            externalId: `yt:${vr.videoId}`,
            rawTitle,
            durationSec,
            apiLang: '',
            allowEmbed: false,
            thumbnail,
            channel: owner,
            url: `https://www.youtube.com/watch?v=${vr.videoId}`,
            embedUrl: `https://www.youtube.com/embed/${vr.videoId}`,
            isMultiEpisodePlaylist: false,
            episodeCount: 1,
            episodes: [],
          });
        }
      }
    } catch (err: any) {
      console.warn(`YouTube search failed (${q}, ${feed}): ${err?.message || err}`);
    }
    await sleep(900);
  }

  const list = [...byId.values()];
  await mapConcurrent(list, 5, async (item) => {
    try {
      const oembed = await fetchJson(
        `https://www.youtube.com/oembed?url=${encodeURIComponent(item.url)}&format=json`
      );
      item.allowEmbed = Boolean(oembed?.html);
    } catch {
      item.allowEmbed = false;
    }
  });
  return list;
}

async function fetchYouTubePlaylists(): Promise<DramaCandidate[]> {
  const results: DramaCandidate[] = [];
  try {
    await sleep(900);
    const html = await fetchTextWithRetry(
      `https://www.youtube.com/results?search_query=${encodeURIComponent('short drama full episodes')}&sp=EgIQAw%3D%3D`,
      YT_HEADERS,
      1
    );
    const data = extractYtInitialData(html);
    const sections =
      data?.contents?.twoColumnSearchResultsRenderer?.primaryContents?.sectionListRenderer?.contents || [];

    const candidates: Array<{ playlistId: string; rawTitle: string; listedCount: number }> = [];
    for (const sec of sections) {
      for (const item of sec?.itemSectionRenderer?.contents || []) {
        const pr = item.playlistRenderer;
        if (pr?.playlistId) {
          const title = pr.title?.simpleText || (pr.title?.runs || []).map((r: any) => r.text).join('');
          const count = parseInt(pr.videoCount || '0', 10);
          candidates.push({ playlistId: pr.playlistId, rawTitle: title, listedCount: count });
          continue;
        }
        const lm = item.lockupViewModel;
        if (lm?.contentId && lm?.contentType === 'LOCKUP_CONTENT_TYPE_PLAYLIST') {
          const title = lm.metadata?.lockupMetadataViewModel?.title?.content || '';
          const badges = lm.contentImage?.collectionThumbnailViewModel?.primaryThumbnail?.thumbnailViewModel?.overlays || [];
          let count = 0;
          for (const ov of badges) {
            const txt = ov?.thumbnailOverlayBadgeViewModel?.thumbnailBadges?.[0]?.thumbnailBadgeViewModel?.text || '';
            const m = txt.match(/(\d+)/);
            if (m) count = parseInt(m[1], 10);
          }
          candidates.push({ playlistId: lm.contentId, rawTitle: title, listedCount: count });
        }
      }
    }

    for (const cand of candidates.filter((c) => c.listedCount >= 10).slice(0, 5)) {
      try {
        const pHtml = await fetchTextWithRetry(
          `https://www.youtube.com/playlist?list=${encodeURIComponent(cand.playlistId)}`,
          YT_HEADERS,
          1
        );
        const pData = extractYtInitialData(pHtml);
        const tabs = pData?.contents?.twoColumnBrowseResultsRenderer?.tabs || [];
        const contents =
          tabs[0]?.tabRenderer?.content?.sectionListRenderer?.contents?.[0]?.itemSectionRenderer?.contents?.[0]?.playlistVideoListRenderer?.contents || [];
        const episodesList: DramaEpisodeInput[] = [];
        for (const c of contents) {
          const pvr = c.playlistVideoRenderer;
          if (!pvr?.videoId) continue;
          episodesList.push({
            number: episodesList.length + 1,
            title: (pvr.title?.runs || []).map((r: any) => r.text).join('') || `Episode ${episodesList.length + 1}`,
            durationSec: parseInt(pvr.lengthSeconds || '0', 10),
            url: `https://www.youtube.com/watch?v=${pvr.videoId}`,
            allowEmbed: true,
          });
        }
        const totalDur = episodesList.reduce((s, e) => s + e.durationSec, 0);
        let allowEmbed = false;
        if (episodesList[0]) {
          try {
            const oe = await fetchJson(
              `https://www.youtube.com/oembed?url=${encodeURIComponent(episodesList[0].url)}&format=json`
            );
            allowEmbed = Boolean(oe?.html);
          } catch {
            allowEmbed = false;
          }
        }
        results.push({
          source: 'youtube_playlist',
          feed: 'playlist',
          externalId: `ytp:${cand.playlistId}`,
          rawTitle: cand.rawTitle,
          durationSec: totalDur,
          apiLang: '',
          allowEmbed,
          thumbnail: null,
          channel: '',
          url: `https://www.youtube.com/playlist?list=${cand.playlistId}`,
          embedUrl: `https://www.youtube.com/embed/videoseries?list=${cand.playlistId}`,
          isMultiEpisodePlaylist: true,
          episodeCount: episodesList.length,
          episodes: episodesList,
        });
      } catch (err: any) {
        console.warn(`YouTube playlist ${cand.playlistId} failed: ${err?.message || err}`);
      }
      await sleep(900);
    }
  } catch (err: any) {
    console.warn(`YouTube playlist search failed: ${err?.message || err}`);
  }
  return results;
}

export function deduplicateDramas(candidates: DramaCandidate[]): DeduplicatedDrama[] {
  const byNorm = new Map<string, DeduplicatedDrama & { bestScore: number }>();

  for (const item of candidates) {
    const evalRes = evaluateDramaCandidate(item);
    if (!evalRes.ok) continue;

    const language = detectLanguage(item.rawTitle, item.apiLang, item.tags);
    if (language === 'OTHER') continue;

    const cleanTitle = evalRes.cleanTitle;
    const normTitle = normalizeForDedup(cleanTitle);
    if (!normTitle) continue;

    const sourceSite: 'dailymotion' | 'youtube' = item.source.startsWith('youtube') ? 'youtube' : 'dailymotion';
    const playerHost = sourceSite === 'youtube' ? 'youtube.com' : 'dailymotion.com';
    const hasSubtitles = SUBTITLES_RE.test(`${item.rawTitle} ${(item.tags || []).join(' ')}`);
    const linkEntry: DramaLinkInput = {
      source: item.source,
      sourceSite,
      playerHost,
      externalId: item.externalId,
      url: item.url,
      embedUrl: item.embedUrl,
      mode: item.allowEmbed ? 'embed' : 'external',
      language,
      hasSubtitles,
      durationSec: item.durationSec,
      channel: item.channel,
      episodeCount: item.episodeCount,
      episodes: item.episodes,
    };
    const score = scoreDramaLink(linkEntry);
    const existing = byNorm.get(normTitle);

    if (!existing) {
      byNorm.set(normTitle, {
        cleanTitle,
        normTitle,
        rawTitle: item.rawTitle,
        externalId: item.externalId,
        metadataSource: sourceSite,
        synopsis: item.description?.trim()
          ? item.description.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 1500)
          : item.rawTitle,
        genres: extractDramaGenres(item.rawTitle, item.tags, item.isMultiEpisodePlaylist),
        year: extractDramaYear(item.rawTitle, item.createdTimeSec),
        durationSec: item.durationSec,
        primaryLanguage: language,
        languages: [language],
        thumbnail: item.thumbnail,
        isMultiEpisodePlaylist: item.isMultiEpisodePlaylist,
        episodeCount: item.episodeCount,
        links: [linkEntry],
        bestScore: score,
      });
    } else {
      if (!existing.links.some((l) => l.url === linkEntry.url)) {
        existing.links.push(linkEntry);
      }
      if (!existing.languages.includes(language)) {
        existing.languages.push(language);
      }
      if (score > existing.bestScore) {
        existing.bestScore = score;
        existing.cleanTitle = cleanTitle;
        existing.rawTitle = item.rawTitle;
        existing.primaryLanguage = language;
        existing.metadataSource = sourceSite;
        if (item.thumbnail) existing.thumbnail = item.thumbnail;
      } else if (!existing.thumbnail && item.thumbnail) {
        existing.thumbnail = item.thumbnail;
      }
      if (!existing.year) {
        existing.year = extractDramaYear(item.rawTitle, item.createdTimeSec);
      }
    }
  }

  return [...byNorm.values()].map(({ bestScore: _score, ...d }) => {
    d.links.sort((a, b) => scoreDramaLink(b) - scoreDramaLink(a));
    d.primaryLanguage = d.links[0]?.language || d.primaryLanguage;
    d.metadataSource = d.links[0]?.sourceSite || d.metadataSource;
    return d;
  });
}

function buildUniqueSlug(cleanTitle: string, takenSlugs: Set<string>, collidedWithOther: boolean): string {
  const base = toSlug(cleanTitle) || `drama-${Date.now()}`;
  let candidate = collidedWithOther ? `${base}-drama` : base;
  if (!takenSlugs.has(candidate)) {
    takenSlugs.add(candidate);
    return candidate;
  }
  let suffix = 2;
  while (takenSlugs.has(`${base}-drama-${suffix}`)) {
    suffix++;
  }
  candidate = `${base}-drama-${suffix}`;
  takenSlugs.add(candidate);
  return candidate;
}

async function readOffset(db: any, key: string): Promise<number> {
  try {
    const rows = await db.select({ value: importOffsets.value })
      .from(importOffsets)
      .where(eq(importOffsets.key, key));
    return Number(rows[0]?.value ?? 0) || 0;
  } catch {
    return 0;
  }
}

async function writeOffset(db: any, key: string, value: number): Promise<void> {
  await db.insert(importOffsets)
    .values({ key, value, updatedAt: new Date() })
    .onConflictDoUpdate({
      target: importOffsets.key,
      set: { value: sql`excluded.value`, updatedAt: sql`excluded.updated_at` },
    });
}

export async function importDramas(databaseUrl: string, limit: number = 40): Promise<number> {
  const log = createLog('Drama Importer', 'one-shot');
  const db = createDbClient(databaseUrl, 'neon');

  const dmCursor = await readOffset(db, DM_CURSOR_KEY);
  const ytCursor = await readOffset(db, YT_CURSOR_KEY);

  const dmVideos = await fetchDailymotionVideos(dmCursor);
  const ownerMap = new Map<string, { ownerId: string; channel: string; count: number }>();
  for (const v of dmVideos) {
    if (!v.ownerId) continue;
    const evalRes = evaluateDramaCandidate(v);
    if (evalRes.ok) {
      const prev = ownerMap.get(v.ownerId) || { ownerId: v.ownerId, channel: v.channel, count: 0 };
      prev.count++;
      ownerMap.set(v.ownerId, prev);
    }
  }
  const topOwners = [...ownerMap.values()].sort((a, b) => b.count - a.count).slice(0, 6);
  const dmPlaylists = await fetchDailymotionPlaylists(topOwners);
  const ytVideos = await fetchYouTubeVideos(ytCursor);
  const ytPlaylists = await fetchYouTubePlaylists();

  const deduped = interleaveBySource(deduplicateDramas([...dmVideos, ...dmPlaylists, ...ytVideos, ...ytPlaylists]));
  log.info(`Discovered ${deduped.length} unique FR/EN drama(s) (dmCursor=${dmCursor}, ytCursor=${ytCursor})`);
  if (deduped.length === 0) return 0;

  const existingMedias = await db.select({
    id: medias.id,
    title: medias.title,
    slug: medias.slug,
    type: medias.type,
    externalId: medias.externalId,
    activeLinksCount: medias.activeLinksCount,
  }).from(medias);

  const takenSlugs = new Set<string>();
  const takenExtIds = new Set<string>();
  const dramaByNormTitle = new Map<string, typeof existingMedias[number]>();
  const dramaByExtId = new Map<string, typeof existingMedias[number]>();

  for (const m of existingMedias) {
    if (m.slug) takenSlugs.add(m.slug);
    if (m.externalId) takenExtIds.add(m.externalId);
    if (m.type === 'drama') {
      const norm = normalizeForDedup(m.title);
      if (norm && !dramaByNormTitle.has(norm)) dramaByNormTitle.set(norm, m);
      if (m.externalId) dramaByExtId.set(m.externalId, m);
    }
  }

  const existingDramaIds = [...new Set(existingMedias.filter((m) => m.type === 'drama').map((m) => m.id))];
  const existingUrlsByMedia = new Map<string, Set<string>>();
  if (existingDramaIds.length > 0) {
    const existingLinks = await db.select({ mediaId: liens.mediaId, url: liens.url })
      .from(liens)
      .where(inArray(liens.mediaId, existingDramaIds));
    for (const l of existingLinks) {
      if (!existingUrlsByMedia.has(l.mediaId)) existingUrlsByMedia.set(l.mediaId, new Set());
      existingUrlsByMedia.get(l.mediaId)!.add(l.url);
    }
  }

  let created = 0;
  let updated = 0;
  const now = new Date();
  const brainItems: Array<{ id: string; type: 'drama'; title: string; slug: string }> = [];

  for (const item of deduped) {
    const existingDrama =
      dramaByExtId.get(item.externalId) ||
      item.links.map((l) => dramaByExtId.get(l.externalId)).find(Boolean) ||
      dramaByNormTitle.get(item.normTitle);

    if (existingDrama) {
      const knownUrls = existingUrlsByMedia.get(existingDrama.id) || new Set<string>();
      const newLinks = item.links.filter((l) => !knownUrls.has(l.url));
      if (newLinks.length > 0) {
        await db.insert(liens).values(
          newLinks.map((l) => ({
            mediaId: existingDrama.id,
            sourceSite: l.sourceSite,
            playerHost: l.playerHost,
            url: l.url,
            quality: l.mode,
            language: l.language,
            hasSubtitles: l.hasSubtitles,
            isActive: true,
          }))
        ).onConflictDoNothing();
        for (const l of newLinks) knownUrls.add(l.url);
        existingUrlsByMedia.set(existingDrama.id, knownUrls);
        await db.update(medias)
          .set({ activeLinksCount: knownUrls.size, linksLastScrapedAt: now, updatedAt: now })
          .where(eq(medias.id, existingDrama.id));
        updated++;
        log.success(`[DRAMA+] ${existingDrama.title} (+${newLinks.length} lien(s))`);
      }
      continue;
    }

    if (created >= limit) continue;

    const baseSlug = toSlug(item.cleanTitle);
    const collidedWithOther = takenSlugs.has(baseSlug);
    const slug = buildUniqueSlug(item.cleanTitle, takenSlugs, collidedWithOther);
    const extId = takenExtIds.has(item.externalId) ? `${item.externalId}-${Date.now()}` : item.externalId;
    takenExtIds.add(extId);

    const [inserted] = await db.insert(medias).values({
      externalId: extId,
      type: 'drama',
      title: item.cleanTitle,
      originalTitle: item.rawTitle.slice(0, 500),
      slug,
      synopsis: item.synopsis,
      year: item.year,
      status: 'Released',
      posterUrl: item.thumbnail || undefined,
      genres: item.genres,
      metadataSource: item.metadataSource,
      metadataFreshAt: now,
      linksLastScrapedAt: now,
      activeLinksCount: item.links.length,
    }).onConflictDoNothing().returning({
      id: medias.id,
      title: medias.title,
      slug: medias.slug,
      externalId: medias.externalId,
    });

    if (!inserted) continue;

    await db.insert(liens).values(
      item.links.map((l) => ({
        mediaId: inserted.id,
        sourceSite: l.sourceSite,
        playerHost: l.playerHost,
        url: l.url,
        quality: l.mode,
        language: l.language,
        hasSubtitles: l.hasSubtitles,
        isActive: true,
      }))
    ).onConflictDoNothing();

    const playlistLink = item.links.find((l) => l.episodes.length >= 2);
    if (playlistLink) {
      const insertedEps = await db.insert(episodes).values(
        playlistLink.episodes.map((ep) => ({
          mediaId: inserted.id,
          seasonNumber: 1,
          episodeNumber: ep.number,
          title: ep.title.slice(0, 500),
          duration: Math.max(1, Math.round(ep.durationSec / 60)),
        }))
      ).returning({ id: episodes.id, episodeNumber: episodes.episodeNumber });

      const epIdByNum = new Map(insertedEps.map((e) => [e.episodeNumber, e.id]));
      const epLiens = playlistLink.episodes
        .map((ep) => {
          const episodeId = epIdByNum.get(ep.number);
          if (!episodeId) return null;
          return {
            mediaId: inserted.id,
            episodeId,
            sourceSite: playlistLink.sourceSite,
            playerHost: playlistLink.playerHost,
            url: ep.url,
            quality: ep.allowEmbed ? 'embed' : 'external',
            language: playlistLink.language,
            hasSubtitles: playlistLink.hasSubtitles,
            isActive: true,
          };
        })
        .filter((x): x is NonNullable<typeof x> => x !== null);

      if (epLiens.length > 0) {
        await db.insert(liens).values(epLiens).onConflictDoNothing();
      }
    }

    dramaByNormTitle.set(item.normTitle, {
      id: inserted.id,
      title: inserted.title,
      slug: inserted.slug,
      type: 'drama',
      externalId: inserted.externalId,
      activeLinksCount: item.links.length,
    });
    brainItems.push({ id: inserted.id, type: 'drama', title: inserted.title, slug: inserted.slug });
    created++;
    log.success(`[DRAMA] ${inserted.title} (${item.metadataSource}, ${item.primaryLanguage}, ${item.genres})`);
  }

  const nextDmCursor = (dmCursor + 2) % (DM_DISCOVERY_QUERIES.length * DM_MAX_PAGES);
  const nextYtCursor = (ytCursor + 2) % YT_DISCOVERY_QUERIES.length;
  await writeOffset(db, DM_CURSOR_KEY, nextDmCursor);
  await writeOffset(db, YT_CURSOR_KEY, nextYtCursor);

  const internalApiUrl = process.env.INTERNAL_API_URL || '';
  const internalApiKey = process.env.INTERNAL_API_KEY || '';
  if (brainItems.length > 0 && internalApiUrl && internalApiKey) {
    await notifyBrainBatch(brainItems, internalApiUrl, internalApiKey);
  }

  log.info(`Drama cursors advanced -> dm=${nextDmCursor}, yt=${nextYtCursor}, created=${created}, updated=${updated}`);
  return created + updated;
}
