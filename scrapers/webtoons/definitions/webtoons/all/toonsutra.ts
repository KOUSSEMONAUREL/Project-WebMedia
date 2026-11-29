import { randomUUID } from 'node:crypto';
import { BaseScraper } from '../../../engine/base';
import type { Chapter, Manga, Page, SearchResult } from '../../../engine/types';

/**
 * Transcompilation of keiyoushi `all/toonsutra` (Toonsutra.kt + Dto.kt).
 *
 * Catalogue, search, details and chapters come from the site's mobile API.
 * The API requires a guest session: `POST /v4.0/user/sign-up-guest-user`
 * returns the `authorization`/`auth` token pair used on every call. The reader
 * splits images through the same API; the webtoon pipeline only ingests the
 * series URL, but `getPageList` is implemented for completeness.
 */

const API_URL = 'https://api.toonsutra.com/api';
const LANGUAGE_ID = 1;
const PAGE_SIZE = 30;
const CHAPTER_PAGE_SIZE = 100;

type JsonRecord = Record<string, unknown>;

interface DataDto<T> {
  data?: T;
  statusCode?: number;
}

interface ListResultDto<T> {
  result?: {
    count?: number;
    page_count?: number;
    list?: T[];
  };
  statusCode?: number;
}

interface EditorSection {
  comic_list?: ToonComic[];
}

interface ToonComic {
  comic_id?: number;
  name?: string;
  comic_name?: string;
  comic_english_alias?: string | null;
  comic_thumbnail?: string | null;
  language_id?: number;
  author_name?: string | null;
  comic_genre_name_list?: string | null;
  is_comic_completed?: number;
}

interface ToonChapter {
  chapter_id?: number;
  name?: string;
  sequence_number?: number;
  chapter_num?: number;
  publish_date?: string | null;
  price?: number;
  is_chapter_purchased?: number;
}

interface SplitImage {
  split_img_url?: string;
}

interface SplitImageList {
  count?: number;
  list?: SplitImage[];
}

interface UserComic {
  description?: string | null;
}

interface Session {
  accessToken: string;
  oldApiToken: string;
  refreshToken: string;
}

const SITE_LANGUAGES: Record<number, string | null> = {
  1: 'en',
  2: 'hi',
  3: 'ta',
  4: 'te',
  5: 'id',
  7: 'kn',
  8: 'gu',
  9: 'mr',
  10: 'ml',
  11: 'be',
  12: null,
  13: null,
};

function isRecord(value: unknown): value is JsonRecord {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function asRecord(value: unknown): JsonRecord | null {
  return isRecord(value) ? value : null;
}

function asNumber(value: unknown): number | undefined {
  return typeof value === 'number' ? value : undefined;
}

function comicPath(languageId: number, title: string, id: number): string {
  const code = SITE_LANGUAGES[languageId];
  if (code === null || code === undefined) return `/comic/${id}`;
  const slug = title.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
  return `/${code}/${slug}/${id}`;
}

function stripExpiry(value: string | null | undefined): string {
  if (!value) return '';
  try {
    const url = new URL(value);
    url.searchParams.delete('expires');
    return url.toString();
  } catch {
    return value;
  }
}

export class ToonsutraScraper extends BaseScraper {
  readonly name = 'Toonsutra';
  readonly baseUrl = 'https://www.toonsutra.com';
  readonly lang = 'all';

  private session?: Session;
  private deviceId?: string;

  private async ensureSession(): Promise<Session> {
    if (this.session) return this.session;
    this.deviceId ??= randomUUID();
    const res = await this.post(
      `${API_URL}/v4.0/user/sign-up-guest-user`,
      { device_id: this.deviceId },
      {
        headers: {
          Accept: 'application/json',
          'Content-Type': 'application/json',
          Origin: this.baseUrl,
          Referer: `${this.baseUrl}/`,
        },
      },
    );
    const body = asRecord(res.data);
    const tokens = asRecord(asRecord(body?.data)?.tokens);
    const accessToken = typeof tokens?.accessToken === 'string' ? tokens.accessToken : '';
    const oldApiToken = typeof tokens?.oldApiAccessToken === 'string' ? tokens.oldApiAccessToken : '';
    const refreshToken = typeof tokens?.refreshToken === 'string' ? tokens.refreshToken : '';
    if (!accessToken || !oldApiToken) throw new Error('Toonsutra: guest session failed');
    this.session = { accessToken, oldApiToken, refreshToken };
    return this.session;
  }

  private async api<T>(path: string): Promise<T> {
    for (let attempt = 0; attempt < 2; attempt++) {
      const session = await this.ensureSession();
      try {
        const res = await this.get(`${API_URL}${path}`, {
          headers: {
            Accept: 'application/json',
            authorization: session.accessToken,
            auth: session.oldApiToken,
            os: 'web',
            'Accept-Language': 'en-US,en;q=0.9',
          },
        });
        const body = asRecord(res.data);
        const status = asNumber(body?.statusCode);
        if (status === 401 && attempt === 0) {
          this.session = undefined;
          continue;
        }
        if (status !== undefined && status !== 200) {
          throw new Error(`Toonsutra: API status ${status}`);
        }
        return res.data as T;
      } catch (err) {
        const response = asRecord(err) ? asRecord((err as JsonRecord).response) : null;
        const responseStatus = asNumber(response?.status);
        if (attempt === 0 && (responseStatus === 401 || responseStatus === 403)) {
          this.session = undefined;
          continue;
        }
        throw err;
      }
    }
    throw new Error('Toonsutra: API request failed');
  }

  private toManga(comic: ToonComic): Manga {
    const id = comic.comic_id ?? 0;
    const title = (comic.comic_name ?? comic.name ?? '').trim();
    const alias = comic.comic_english_alias?.trim() || title;
    const genres = (comic.comic_genre_name_list ?? '')
      .split(',')
      .map(genre => genre.trim())
      .filter(Boolean);
    return {
      title,
      url: comicPath(comic.language_id ?? LANGUAGE_ID, alias, id),
      thumbnailUrl: stripExpiry(comic.comic_thumbnail),
      lang: this.lang,
      author: comic.author_name?.trim() || undefined,
      genre: [...new Set(genres)].join(', ') || undefined,
      status: comic.is_comic_completed === 1 ? 0 : undefined,
    };
  }

  private comicId(mangaUrl: string): string {
    const clean = mangaUrl.split(/[?#]/)[0].replace(/\/+$/, '');
    const id = clean.split('/').filter(Boolean).pop() ?? '';
    if (!/^\d+$/.test(id)) throw new Error(`Toonsutra: invalid manga URL ${mangaUrl}`);
    return id;
  }

  async getPopular(page = 1): Promise<SearchResult> {
    if (page > 1) return this.getLatest(page);
    const body = await this.api<DataDto<{ list?: EditorSection[] }>>(
      `/v4.0/comic/get-editor-setting-list?filter%5Blanguage_id%5D=${LANGUAGE_ID}`,
    );
    const sections = body.data?.list ?? [];
    const seen = new Set<number>();
    const mangas: Manga[] = [];
    for (const section of sections) {
      for (const comic of section.comic_list ?? []) {
        const id = comic.comic_id;
        if (id === undefined || seen.has(id)) continue;
        seen.add(id);
        mangas.push(this.toManga(comic));
      }
    }
    if (mangas.length === 0) return this.getLatest(page);
    return { mangas, hasNextPage: false };
  }

  async getLatest(page = 1): Promise<SearchResult> {
    return this.getSearch('', page);
  }

  async getSearch(query: string, page = 1): Promise<SearchResult> {
    const params = new URLSearchParams({
      'filter[language_id]': String(LANGUAGE_ID),
      offset: String((page - 1) * PAGE_SIZE),
      limit: String(PAGE_SIZE),
    });
    if (query.trim()) params.set('search[text]', query.trim());
    const body = await this.api<ListResultDto<ToonComic>>(
      `/v3.0/mobile-app/comic?${params.toString()}`,
    );
    const result = body.result;
    return {
      mangas: (result?.list ?? []).map(comic => this.toManga(comic)),
      hasNextPage: page * PAGE_SIZE < (result?.count ?? 0),
    };
  }

  async getMangaDetails(mangaUrl: string): Promise<Partial<Manga>> {
    const id = this.comicId(mangaUrl);
    const body = await this.api<ListResultDto<ToonComic>>(
      `/v3.0/mobile-app/comic?filter%5Bcomic_id%5D=${id}`,
    );
    const comic = body.result?.list?.[0];
    if (!comic) throw new Error(`Toonsutra: comic ${id} not found`);
    let description: string | undefined;
    try {
      const detail = await this.api<DataDto<UserComic>>(
        `/v4.0/comic/user-comic/${id}?comic_id=${id}`,
      );
      description = detail.data?.description?.trim() || undefined;
    } catch {
      // The richer detail endpoint is optional for the catalogue contract.
    }
    return { ...this.toManga(comic), url: this.absUrl(mangaUrl), description };
  }

  async getChapterList(mangaUrl: string): Promise<Chapter[]> {
    const id = this.comicId(mangaUrl);
    const first = await this.api<ListResultDto<ToonChapter>>(
      `/v3.0/mobile-app/chapter?filter%5Bcomic_id%5D=${id}&offset=1&limit=${CHAPTER_PAGE_SIZE}&order_by=asc&sort_by=sequence_number`,
    );
    const pageCount = first.result?.page_count ?? 1;
    const chapters = [...(first.result?.list ?? [])];
    for (let page = 2; page <= pageCount; page++) {
      const next = await this.api<ListResultDto<ToonChapter>>(
        `/v3.0/mobile-app/chapter?filter%5Bcomic_id%5D=${id}&offset=${page}&limit=${CHAPTER_PAGE_SIZE}&order_by=asc&sort_by=sequence_number`,
      );
      chapters.push(...(next.result?.list ?? []));
    }
    const mangaBase = this.absUrl(mangaUrl).replace(/\/+$/, '');
    return chapters.map(chapter => {
      const chapterId = chapter.chapter_id ?? 0;
      const locked = (chapter.price ?? 0) > 0 && (chapter.is_chapter_purchased ?? 0) === 0;
      const name = chapter.name?.trim() || `Episode ${chapter.sequence_number ?? chapter.chapter_num ?? ''}`;
      return {
        name: `${locked ? '🔒 ' : ''}${name}`,
        url: `${mangaBase}/episode/${chapterId}`,
        chapterNumber: chapter.sequence_number ?? chapter.chapter_num,
        dateUpload: chapter.publish_date ? Date.parse(chapter.publish_date) || undefined : undefined,
      };
    }).reverse();
  }

  async getPageList(chapterUrl: string): Promise<Page[]> {
    const clean = chapterUrl.split(/[?#]/)[0].replace(/\/+$/, '');
    const chapterId = clean.split('/').filter(Boolean).pop() ?? '';
    if (!/^\d+$/.test(chapterId)) return [];
    const pages: Page[] = [];
    for (let offset = 0; ; ) {
      const body = await this.api<DataDto<SplitImageList>>(
        `/v4.0/chapter/get-split-images/${chapterId}?offset=${offset}&limit=200&first_offset_started_from=0`,
      );
      const data = body.data;
      const list = data?.list ?? [];
      for (const image of list) {
        const url = image.split_img_url?.trim();
        if (url) pages.push({ index: pages.length, imageUrl: url });
      }
      if (list.length === 0 || pages.length >= (data?.count ?? 0)) break;
      offset = pages.length;
    }
    return pages;
  }
}

export default ToonsutraScraper;
