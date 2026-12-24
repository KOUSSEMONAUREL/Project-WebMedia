import { createHash } from 'node:crypto';
import { BaseScraper } from './base';
import type { Chapter, Manga, Page, SearchResult } from './types';

interface BrowseManga {
  id: string | number;
  url: string;
  title: string;
  cover: string;
  type: string;
  description?: string;
  status: string;
}

interface SearchManga {
  id: number;
  slug: string;
  title: string;
  thumbnail: string;
  type: string;
  description?: string;
  status: string;
}

interface SearchResponse {
  results: SearchManga[];
}

interface ChapterList {
  chapters: MtChapter[];
  has_more?: boolean;
}

interface MtChapter {
  url?: string | boolean;
  chapter: string;
  title?: string;
  date?: string;
  chapter_type: string;
  group_name?: string | null;
  language: string;
}

interface PageList {
  images: string[];
}

const PAGE_SIZE = 24;
const MAX_SEARCH_RESULTS = 50;
const RELATIVE_DATE = /^(\d+) (second|minute|hour|day|week|month|year)s? ago$/;
const NAMED_ENTITIES: Record<string, string> = {
  amp: '&',
  apos: "'",
  gt: '>',
  hellip: '…',
  ldquo: '“',
  lsquo: '‘',
  lt: '<',
  mdash: '—',
  nbsp: ' ',
  ndash: '–',
  quot: '"',
  rdquo: '”',
  rsquo: '’',
};

function decodeHtml(value: string): string {
  let decoded = value;
  for (let pass = 0; pass < 4; pass += 1) {
    const next = decoded
      .replace(/&#x([0-9a-f]+);/gi, (_match, hex: string) => String.fromCodePoint(Number.parseInt(hex, 16)))
      .replace(/&#(\d+);/g, (_match, digits: string) => String.fromCodePoint(Number.parseInt(digits, 10)))
      .replace(/&([a-z]+);/gi, (match, name: string) => NAMED_ENTITIES[name.toLowerCase()] ?? match);
    if (next === decoded) break;
    decoded = next;
  }
  return decoded;
}

function parseJson<T>(data: unknown): T {
  return (typeof data === 'string' ? JSON.parse(data) : data) as T;
}

function mapStatus(status: string | undefined): Manga['status'] {
  switch (status) {
    case 'Completed':
      return 0;
    case 'Ongoing':
    case 'Hiatus':
      return 1;
    case 'Cancelled':
      return 2;
    default:
      return 3;
  }
}

function parseRelativeDate(value: string | undefined): number | undefined {
  if (!value) return undefined;
  const match = RELATIVE_DATE.exec(value.trim());
  if (!match) {
    const parsed = Date.parse(value);
    return Number.isFinite(parsed) ? parsed : undefined;
  }
  const amount = Number.parseInt(match[1], 10);
  const units: Record<string, number> = {
    second: 1,
    minute: 60,
    hour: 3600,
    day: 86400,
    week: 604800,
    month: 2592000,
    year: 31536000,
  };
  return Date.now() - amount * (units[match[2]] ?? 0) * 1000;
}

function utcHour(epochSeconds: number): string {
  const date = new Date(epochSeconds * 1000);
  const pad = (value: number) => String(value).padStart(2, '0');
  return `${date.getUTCFullYear()}${pad(date.getUTCMonth() + 1)}${pad(date.getUTCDate())}${pad(date.getUTCHours())}`;
}

export abstract class MangaTaroEngine extends BaseScraper {
  private serverTimeOffset = 0;

  private async browse(page: number, query: string, sort: string): Promise<SearchResult> {
    const body = {
      page,
      search: query.trim(),
      years: '[]',
      genres: '[]',
      types: '[]',
      statuses: '[]',
      sort,
      genreMatchMode: 'any',
    };
    const res = await this.post(`${this.baseUrl}/wp-json/manga/v1/load`, body, {
      headers: { Accept: 'application/json', Referer: `${this.baseUrl}/browse` },
    });
    const entries = parseJson<BrowseManga[]>(res.data);
    const mangas: Manga[] = entries
      .filter(entry => entry.type !== 'Novel')
      .map(entry => {
        const url = entry.url?.trim() ?? '';
        return {
          title: decodeHtml(entry.title),
          url: this.absUrl(url),
          thumbnailUrl: entry.cover ?? '',
          lang: this.lang,
          status: mapStatus(entry.status),
          description: entry.description ? decodeHtml(entry.description) : undefined,
        };
      })
      .filter(entry => {
        if (!entry.url) return false;
        try {
          const segment = new URL(entry.url).pathname.split('/').filter(Boolean);
          return segment[0] === 'manga' || segment[0] === 'read';
        } catch {
          return false;
        }
      });
    return { mangas, hasNextPage: entries.length === PAGE_SIZE };
  }

  override async getPopular(page = 1): Promise<SearchResult> {
    return this.browse(page, '', 'popular_desc');
  }

  override async getLatest(page = 1): Promise<SearchResult> {
    return this.browse(page, '', 'post_desc');
  }

  private async searchTitles(query: string): Promise<SearchResult> {
    const res = await this.post(
      `${this.baseUrl}/auth/search`,
      { limit: MAX_SEARCH_RESULTS, query: query.trim() },
      { headers: { Accept: 'application/json', Referer: `${this.baseUrl}/browse` } },
    );
    const data = parseJson<SearchResponse>(res.data);
    const mangas: Manga[] = (data.results ?? [])
      .filter(entry => entry.type !== 'Novel')
      .map(entry => ({
        title: decodeHtml(entry.title),
        url: `${this.baseUrl}/manga/${entry.slug}`,
        thumbnailUrl: entry.thumbnail ?? '',
        lang: this.lang,
        status: mapStatus(entry.status),
        description: entry.description ? decodeHtml(entry.description) : undefined,
      }));
    return { mangas, hasNextPage: false };
  }

  override async getSearch(query: string, page = 1): Promise<SearchResult> {
    if (!query.trim()) return this.browse(page, '', 'post_desc');
    return this.searchTitles(query);
  }

  override async getMangaDetails(mangaUrl: string): Promise<Partial<Manga>> {
    const res = await this.get(mangaUrl);
    const $ = this.$(res.data);
    const heading = $('h1').first();
    const info = heading.parent();
    let type = '';
    info.find('span').each((_index, element) => {
      const span = $(element);
      if (!type && span.next().hasClass('capitalize')) type = span.text().trim();
    });
    if (type === 'Novel') throw new Error(`${this.name}: novels are not supported`);

    let author: string | undefined;
    let artist: string | undefined;
    $('div').each((_index, element) => {
      const label = $(element).text().trim();
      if (label !== 'Author & Artist' && label !== 'Author' && label !== 'Artist') return;
      const value = $(element).prev().text().trim();
      if (!value) return;
      if (label === 'Author & Artist') {
        author ||= value;
        artist ||= value;
      } else if (label === 'Author') {
        author ||= value;
      } else {
        artist ||= value;
      }
    });

    const descriptionMain = $('#description-content-tab').first().text().trim();
    const descriptionExtra = $('#description-content-tab').first().next('div').text().trim();
    const description = [descriptionMain, descriptionExtra].filter(Boolean).join('\n\n') || undefined;
    const tags = $('a[href*="/tag/"]').toArray().map(element => $(element).text().trim()).filter(Boolean);
    const genres = [...new Set([type, ...tags].filter(Boolean))];
    const rawStatus = info.find('span.capitalize').first().text().trim();
    const cover = $('img[alt^="Cover for"]').first().attr('src') ?? '';

    return {
      title: heading.text().trim(),
      url: mangaUrl,
      thumbnailUrl: this.absUrl(cover),
      lang: this.lang,
      author,
      artist,
      description,
      genre: genres.length ? genres.join(', ') : undefined,
      status: mapStatus(rawStatus),
    };
  }

  private chapterListUrl(mangaId: string, offset: number): string {
    const now = Date.now() + this.serverTimeOffset;
    const seconds = Math.floor(now / 1000);
    const token = createHash('md5')
      .update(`${seconds}mng_ch_${utcHour(seconds)}`)
      .digest('hex')
      .slice(0, 16);
    const params = new URLSearchParams({
      manga_id: mangaId,
      offset: String(offset),
      limit: '500',
      order: 'DESC',
      _t: token,
      _ts: String(seconds),
    });
    return `${this.baseUrl}/auth/manga-chapters?${params.toString()}`;
  }

  private async fetchChapterPage(mangaId: string, offset: number): Promise<ChapterList> {
    const request = () =>
      this.get(this.chapterListUrl(mangaId, offset), {
        headers: { Accept: 'application/json', Referer: `${this.baseUrl}/` },
        validateStatus: () => true,
      });
    const first = await request();
    if (first.status === 403) {
      const header = first.headers?.date;
      const serverTime = typeof header === 'string' ? Date.parse(header) : Number.NaN;
      if (!Number.isFinite(serverTime)) throw new Error(`${this.name}: HTTP 403 on chapter list`);
      this.serverTimeOffset = serverTime - Date.now();
      const retry = await request();
      if (retry.status < 200 || retry.status >= 300) {
        throw new Error(`${this.name}: HTTP ${retry.status} on chapter list`);
      }
      return parseJson<ChapterList>(retry.data);
    }
    if (first.status < 200 || first.status >= 300) {
      throw new Error(`${this.name}: HTTP ${first.status} on chapter list`);
    }
    return parseJson<ChapterList>(first.data);
  }

  private async fetchMangaId(mangaUrl: string): Promise<string> {
    const res = await this.get(mangaUrl);
    const $ = this.$(res.data);
    const id = $('body').attr('data-manga-id');
    if (!id) throw new Error(`${this.name}: missing manga id on ${mangaUrl}`);
    return id;
  }

  override async getChapterList(mangaUrl: string): Promise<Chapter[]> {
    const mangaId = await this.fetchMangaId(mangaUrl);
    const rawChapters: MtChapter[] = [];
    let offset = 0;
    let hasMore = true;
    while (hasMore) {
      const page = await this.fetchChapterPage(mangaId, offset);
      const chapters = page.chapters ?? [];
      rawChapters.push(...chapters);
      offset += chapters.length;
      hasMore = Boolean(page.has_more) && chapters.length > 0;
    }

    return rawChapters
      .filter(chapter => typeof chapter.url === 'string' && chapter.chapter_type === 'media')
      .filter(chapter => chapter.language?.toLowerCase() === this.lang.toLowerCase())
      .map(chapter => {
        const title = decodeHtml(chapter.title ?? '').trim();
        const hasTitle = title && title !== 'N/A' && title !== '—';
        const name = `Chapter ${chapter.chapter}${hasTitle ? `: ${title}` : ''}`;
        const number = Number.parseFloat(String(chapter.chapter));
        return {
          name,
          url: this.absUrl(String(chapter.url).replace(/\/+$/, '')),
          chapterNumber: Number.isFinite(number) ? number : undefined,
          scanlator: chapter.group_name?.trim() || undefined,
          dateUpload: parseRelativeDate(chapter.date),
        };
      });
  }

  override async getPageList(chapterUrl: string): Promise<Page[]> {
    const segment = new URL(chapterUrl).pathname.replace(/\/+$/, '').split('/').pop() ?? '';
    const chapterId = segment.substring(segment.lastIndexOf('-') + 1);
    if (!chapterId) throw new Error(`${this.name}: missing chapter id in ${chapterUrl}`);
    const res = await this.get(`${this.baseUrl}/auth/chapter-content?chapter_id=${encodeURIComponent(chapterId)}`, {
      headers: { Accept: 'application/json', Referer: `${this.baseUrl}/` },
    });
    const data = parseJson<PageList>(res.data);
    return (data.images ?? []).map((imageUrl, index) => ({ index, imageUrl }));
  }
}
