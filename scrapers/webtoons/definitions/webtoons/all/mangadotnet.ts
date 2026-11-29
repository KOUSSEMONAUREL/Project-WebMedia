import { BaseScraper } from '../../../engine/base';
import type { Chapter, Manga, MangaStatus, Page, SearchResult } from '../../../engine/types';

/**
 * Transcompilation of keiyoushi `all/mangadotnet` (MangaDot.kt + Dto.kt),
 * catalogue and series page only.
 *
 * The catalogue and the series page are React Server Components payloads:
 * `/view-all/<section>.data?_routes=pages/ViewAllPage` and
 * `/manga/<id>.data?_routes=pages/MangaDetailPage`. Their flight table uses
 * numeric references for object keys and values, which `decodeRsc` resolves.
 * Search is the plain JSON `/api/search` endpoint. The chapter list and image
 * list are JSON APIs; the webtoon pipeline only ingests the series URL.
 */

type JsonRecord = Record<string, unknown>;

const RSC_HEADERS = {
  Accept: 'text/x-component',
  'X-Requested-With': 'XMLHttpRequest',
};

const XHR_HEADERS = {
  Accept: 'application/json, text/plain, */*',
  'X-Requested-With': 'XMLHttpRequest',
};

const PAGE_SIZE = 56;

function isRecord(value: unknown): value is JsonRecord {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function asRecord(value: unknown): JsonRecord | null {
  return isRecord(value) ? value : null;
}

function asArray(value: unknown): unknown[] {
  return Array.isArray(value) ? value : [];
}

function asString(value: unknown): string | undefined {
  return typeof value === 'string' ? value : undefined;
}

function asNumber(value: unknown): number | undefined {
  return typeof value === 'number' ? value : undefined;
}

function parseStringList(value: unknown): string[] {
  if (Array.isArray(value)) return value.filter((item): item is string => typeof item === 'string');
  if (typeof value !== 'string') return [];
  const trimmed = value.trim();
  if (!trimmed) return [];
  try {
    const parsed: unknown = JSON.parse(trimmed);
    if (Array.isArray(parsed)) return parsed.filter((item): item is string => typeof item === 'string');
  } catch {
    // Plain string, not a JSON array.
  }
  return [trimmed];
}

function parseStatus(value: string | undefined): MangaStatus {
  switch (value?.toLowerCase()) {
    case 'ongoing':
      return 1;
    case 'completed':
      return 0;
    case 'hiatus':
      return 3;
    case 'cancelled':
    case 'canceled':
    case 'dropped':
      return 2;
    default:
      return undefined;
  }
}

function originLabel(origin: string | undefined): string {
  switch (origin) {
    case 'JP':
      return 'Manga';
    case 'KR':
      return 'Manhwa';
    case 'CN':
      return 'Manhua';
    case 'EN':
      return 'OEL';
    default:
      return '';
  }
}

function chapterName(number: number | undefined, title: string): string {
  const num = number === undefined ? '' : String(number).replace(/\.0+$/, '');
  const clean = title.trim();
  if (!clean) return num ? `Chapter ${num}` : 'Chapter';
  if (!num || clean.toLowerCase().includes(num.toLowerCase())) return clean;
  return `Chapter ${num}: ${clean}`;
}

function parseDate(value: string): number | undefined {
  const normalized = value.replace(' ', 'T').replace(/(\.\d{3})\d+/, '$1');
  const time = Date.parse(normalized);
  return Number.isNaN(time) ? undefined : time;
}

/**
 * Resolves the flight table used by MangaDot: an object's keys and values are
 * indices into a shared array, while numbers inside arrays are literal values
 * (genre ids, for instance). Negative indices are null placeholders.
 */
function decodeRsc(body: unknown): unknown {
  let table: unknown[] | null = Array.isArray(body) ? body : null;
  if (!table && typeof body === 'string') {
    const rows = body.split('\n').map(row => row.trim()).filter(Boolean);
    for (const row of rows) {
      try {
        const parsed: unknown = JSON.parse(row);
        if (Array.isArray(parsed)) {
          table = parsed;
          break;
        }
      } catch {
        // Not a complete row; try the next one.
      }
    }
  }
  if (!table) throw new Error('MangaDot: invalid RSC payload');

  const values = table;
  const cache = new Map<number, unknown>();
  const resolving = new Set<number>();

  function resolveIndex(index: number): unknown {
    if (index < 0) return null;
    if (cache.has(index)) return cache.get(index);
    if (resolving.has(index)) return null;
    resolving.add(index);
    const raw = values[index];
    const value = isRecord(raw) || Array.isArray(raw) ? resolveValue(raw) : raw;
    resolving.delete(index);
    cache.set(index, value);
    return value;
  }

  function resolveValue(value: unknown): unknown {
    if (typeof value === 'number') return resolveIndex(value);
    if (Array.isArray(value)) return value.map(item => resolveValue(item));
    if (isRecord(value)) {
      const out: JsonRecord = {};
      for (const [key, child] of Object.entries(value)) {
        const resolvedKey = resolveIndex(Number(key.slice(1)));
        out[String(resolvedKey)] = resolveValue(child);
      }
      return out;
    }
    return value;
  }

  return resolveIndex(0);
}

export class MangadotnetScraper extends BaseScraper {
  readonly name = 'MangaDot';
  readonly baseUrl = 'https://mangadot.net';
  readonly lang = 'all';

  private toManga(record: JsonRecord): Manga {
    const genres = [
      originLabel(asString(record.country_of_origin)),
      ...parseStringList(record.genres),
    ].filter(Boolean);
    const id = asNumber(record.id);
    return {
      title: asString(record.title) ?? '',
      url: `/manga/${id ?? ''}`,
      thumbnailUrl: asString(record.photo) ? this.absUrl(asString(record.photo) ?? '') : '',
      lang: this.lang,
      author: parseStringList(record.authors).join(', ') || undefined,
      artist: parseStringList(record.artists).join(', ') || undefined,
      genre: [...new Set(genres)].join(', ') || undefined,
      status: parseStatus(asString(record.status)),
      description: asString(record.description),
    };
  }

  private mangaId(mangaUrl: string): string {
    const match = /\/manga\/(\d+)/.exec(mangaUrl);
    if (!match) throw new Error(`MangaDot: invalid manga URL ${mangaUrl}`);
    return match[1];
  }

  private records(value: unknown): JsonRecord[] {
    return asArray(value).map(item => asRecord(item)).filter((item): item is JsonRecord => item !== null);
  }

  private async fetchViewAll(mode: string, page: number): Promise<SearchResult> {
    const params = new URLSearchParams({ adult: 'both', _routes: 'pages/ViewAllPage' });
    if (page > 1) params.set('page', String(page));
    const res = await this.get(`/view-all/${mode}.data?${params.toString()}`, { headers: RSC_HEADERS });
    const root = asRecord(decodeRsc(res.data));
    const route = asRecord(root?.['pages/ViewAllPage']);
    const wrapper = asRecord(route?.data);
    const data = asRecord(wrapper?.data);
    const pagination = asRecord(data?.pagination);
    const current = asNumber(pagination?.current_page) ?? page;
    const total = asNumber(pagination?.total_pages) ?? current;
    return {
      mangas: this.records(data?.manga_list).map(record => this.toManga(record)),
      hasNextPage: current < total,
    };
  }

  async getPopular(page = 1): Promise<SearchResult> {
    return this.fetchViewAll('most-tracked', page);
  }

  async getLatest(page = 1): Promise<SearchResult> {
    return this.fetchViewAll('latest-updates', page);
  }

  async getSearch(query: string, page = 1): Promise<SearchResult> {
    const params = new URLSearchParams({ page: String(page), limit: String(PAGE_SIZE) });
    if (query.trim()) params.set('search', query.trim());
    const res = await this.get(`/api/search?${params.toString()}`, { headers: XHR_HEADERS });
    const body = asRecord(res.data);
    const mangas = this.records(body?.manga_list ?? body?.results).map(record => this.toManga(record));
    const pagination = asRecord(body?.pagination);
    const current = asNumber(pagination?.current_page) ?? page;
    const total = asNumber(pagination?.total_pages);
    return {
      mangas,
      hasNextPage: total !== undefined ? current < total : mangas.length >= PAGE_SIZE,
    };
  }

  async getMangaDetails(mangaUrl: string): Promise<Partial<Manga>> {
    const id = this.mangaId(mangaUrl);
    const res = await this.get(`/manga/${id}.data?_routes=pages/MangaDetailPage`, { headers: RSC_HEADERS });
    const root = asRecord(decodeRsc(res.data));
    const route = asRecord(root?.['pages/MangaDetailPage']);
    const wrapper = asRecord(route?.data);
    const mangaData = asRecord(wrapper?.mangaData);
    const manga = asRecord(mangaData?.manga);
    if (!manga) throw new Error(`MangaDot: manga ${id} not found`);
    return { ...this.toManga(manga), url: this.absUrl(mangaUrl) };
  }

  async getChapterList(mangaUrl: string): Promise<Chapter[]> {
    const id = this.mangaId(mangaUrl);
    const res = await this.get(`/api/manga/${id}/chapters/list`, { headers: XHR_HEADERS });
    const chapters = this.records(res.data).map(record => {
      const chapterId = asNumber(record.id);
      const number = asNumber(record.chapter_number);
      const source = asString(record.source) ?? 'user';
      const groups = this.records(record.groups)
        .map(group => asString(group.name))
        .filter((name): name is string => Boolean(name));
      const scanlator = groups.length > 0
        ? groups.join(' • ')
        : asString(record.group_name) ?? asString(record.scanlator_name);
      const date = asString(record.date_added);
      return {
        name: chapterName(number, asString(record.chapter_title) ?? ''),
        url: `/chapter/${chapterId ?? ''}${source === 'user' ? '?source=user' : ''}`,
        chapterNumber: number,
        scanlator,
        dateUpload: date ? parseDate(date) : undefined,
      };
    });
    return chapters.reverse();
  }

  async getPageList(chapterUrl: string): Promise<Page[]> {
    const match = /\/chapter\/(\d+)/.exec(chapterUrl);
    if (!match) return [];
    const chapterId = match[1];
    const segment = /[?&]source=user(?:&|$)/.test(chapterUrl) ? 'uploads' : 'chapters';
    const res = await this.get(`/api/${segment}/${chapterId}/images`, { headers: XHR_HEADERS });
    const body = asRecord(res.data);
    return this.records(body?.images)
      .map((image, index) => ({
        index,
        imageUrl: asString(image.url) ? this.absUrl(asString(image.url) ?? '') : '',
      }))
      .filter(page => page.imageUrl !== '');
  }
}

export default MangadotnetScraper;
