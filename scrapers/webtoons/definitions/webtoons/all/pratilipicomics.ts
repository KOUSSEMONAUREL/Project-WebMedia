import { BaseScraper } from '../../../engine/base';
import type { Chapter, Manga, MangaStatus, Page, SearchResult } from '../../../engine/types';

type LangCode = 'hi' | 'en' | 'mr' | 'ta' | 'te' | 'gu' | 'bn' | 'kn' | 'ml';

const LANGUAGES: Record<LangCode, string> = {
  hi: 'HINDI',
  en: 'ENGLISH',
  mr: 'MARATHI',
  ta: 'TAMIL',
  te: 'TELUGU',
  gu: 'GUJARATI',
  bn: 'BENGALI',
  kn: 'KANNADA',
  ml: 'MALAYALAM',
};

const ALL_LANGS: LangCode[] = ['hi', 'en', 'mr', 'ta', 'te', 'gu', 'bn', 'kn', 'ml'];
const LATEST_LANGS: LangCode[] = ['hi', 'en', 'te'];
const CODE_BY_API_LANG: Record<string, LangCode> = Object.fromEntries(
  Object.entries(LANGUAGES).map(([code, api]) => [api, code as LangCode]),
) as Record<string, LangCode>;

const COMICS_API = 'https://prod.pratilipicomics.com';
const ACCESS_TOKEN_URL = 'https://prod.pratilipi.com/api/user/accesstoken';
const APP_USER_AGENT = 'PratilipiComics/android/4.35.1 449';
const DEFAULT_IMAGE_BASE_URL = 'https://static-assets.pratilipicomics.com/pratilipi/content/image';
const PAGE_SIZE = 24;
const SEARCH_PAGE_SIZE = 20;
const CHAPTER_PAGE_SIZE = 100;
const WEB_FREE_EPISODE_COUNT = 3;

interface CardAttributes {
  seriesId?: number;
  title?: string;
  displayTitle?: string;
  coverImageUrl?: string;
}

interface CardWrapper {
  attributes?: CardAttributes;
}

interface ListBody {
  data?: CardWrapper[];
  nextSegment?: string | null;
}

interface ListResponse {
  pratilipi?: ListBody | null;
}

interface SearchResponse {
  hits?: { data?: CardWrapper[] } | null;
}

interface SeriesDetail {
  seriesId: number;
  title: string;
  titleEn?: string | null;
  summary?: string | null;
  coverImageUrl?: string | null;
  state?: string | null;
  language?: string | null;
  author?: { fullName?: string; displayName?: string; name?: string } | null;
  category?: { system?: Array<{ attributes?: { name?: string } }> } | null;
}

interface SeriesResponse {
  data?: SeriesDetail;
}

interface EpisodeAttributes {
  pratilipiId?: number;
  title?: string;
  displayTitle?: string;
  part?: number;
  publishedAt?: number;
  dailyPassLock?: boolean;
  dailyPassAccessible?: boolean;
  gullak?: { canAccess?: boolean } | null;
  release?: { premierCost?: number } | null;
}

interface EpisodeWrapper {
  attributes?: EpisodeAttributes;
}

interface EpisodeListResponse {
  data?: EpisodeWrapper[];
  nextSegment?: string | null;
}

interface Pagelet {
  type?: string;
  data?: { name?: string } | null;
}

interface EpisodePage {
  pagelets?: Pagelet[];
}

interface EpisodeChapter {
  pages?: EpisodePage[];
}

interface EpisodeData {
  pratilipiId: number;
  content?: {
    imageBaseUrl?: string | null;
    content?: { chapters?: EpisodeChapter[] } | null;
  } | null;
}

interface EpisodeResponse {
  data?: EpisodeData;
}

function parseJson<T>(data: unknown): T {
  return (typeof data === 'string' ? JSON.parse(data) : data) as T;
}

function mapStatus(state?: string | null): MangaStatus {
  switch (state?.toLowerCase()) {
    case 'inprogress':
    case 'ongoing':
      return 1;
    case 'completed':
    case 'finished':
      return 0;
    default:
      return 3;
  }
}

export class PratilipiComicsScraper extends BaseScraper {
  readonly name = 'Pratilipi Comics';
  readonly baseUrl = 'https://pratilipicomics.com';
  readonly lang = 'all';

  private token?: string;
  private tokenPromise?: Promise<string>;

  private async getJson<T>(url: string, token: string): Promise<T> {
    const res = await this.get(url, {
      headers: {
        Accept: 'application/json',
        'access-token': token,
      },
    });
    return parseJson<T>(res.data);
  }

  private async getAccessToken(): Promise<string> {
    if (this.token) return this.token;
    if (!this.tokenPromise) {
      this.tokenPromise = (async () => {
        const res = await this.get(ACCESS_TOKEN_URL, {
          headers: {
            Accept: 'application/json',
            'User-Agent': APP_USER_AGENT,
          },
        });
        const body = parseJson<{ accessToken?: string }>(res.data);
        if (!body.accessToken) throw new Error(`${this.name}: no guest access token`);
        this.token = body.accessToken;
        return body.accessToken;
      })().finally(() => {
        this.tokenPromise = undefined;
      });
    }
    return this.tokenPromise;
  }

  private toManga(attrs: CardAttributes | undefined, code: LangCode): Manga | undefined {
    if (!attrs?.seriesId) return undefined;
    const apiLang = LANGUAGES[code];
    const title = attrs.title || attrs.displayTitle;
    if (!title) return undefined;
    return {
      title,
      url: `${this.baseUrl}/comic-series/${attrs.seriesId}?language=${apiLang}`,
      thumbnailUrl: attrs.coverImageUrl ?? '',
      lang: code,
    };
  }

  private async fetchList(listName: string, page: number, code: LangCode): Promise<{ mangas: Manga[]; hasNext: boolean }> {
    const token = await this.getAccessToken();
    const offset = (page - 1) * PAGE_SIZE;
    const params = new URLSearchParams({
      listName,
      content: 'list',
      type: 'TOP',
      language: LANGUAGES[code],
      offset: String(offset),
      limit: String(PAGE_SIZE),
    });
    const body = await this.getJson<ListResponse>(`${COMICS_API}/list/v2.0?${params.toString()}`, token);
    const data = body.pratilipi?.data ?? [];
    return {
      mangas: data.map(card => this.toManga(card.attributes, code)).filter((item): item is Manga => Boolean(item)),
      hasNext: Boolean(body.pratilipi?.nextSegment),
    };
  }

  private async fetchAggregate(listName: string, langs: LangCode[], page: number): Promise<SearchResult> {
    const results = await Promise.all(langs.map(code => this.fetchList(listName, page, code)));
    return {
      mangas: results.flatMap(result => result.mangas),
      hasNextPage: results.some(result => result.hasNext),
    };
  }

  override async getPopular(page = 1): Promise<SearchResult> {
    return this.fetchAggregate('comic-for-you', ALL_LANGS, page);
  }

  override async getLatest(page = 1): Promise<SearchResult> {
    return this.fetchAggregate('comic-recently-updated', LATEST_LANGS, page);
  }

  override async getSearch(query: string, page = 1): Promise<SearchResult> {
    const trimmed = query.trim();
    if (!trimmed) return this.getPopular(page);
    const token = await this.getAccessToken();
    const offset = (page - 1) * SEARCH_PAGE_SIZE;
    const results = await Promise.all(ALL_LANGS.map(async code => {
      const params = new URLSearchParams({
        query: trimmed,
        language: LANGUAGES[code],
        offset: String(offset),
        limit: String(SEARCH_PAGE_SIZE),
      });
      const body = await this.getJson<SearchResponse>(
        `${COMICS_API}/comic-backend/v1.0/web/search?${params.toString()}`,
        token,
      );
      return {
        mangas: (body.hits?.data ?? [])
          .map(card => this.toManga(card.attributes, code))
          .filter((item): item is Manga => Boolean(item)),
        hasNext: (body.hits?.data ?? []).length === SEARCH_PAGE_SIZE,
      };
    }));
    return {
      mangas: results.flatMap(result => result.mangas),
      hasNextPage: results.some(result => result.hasNext),
    };
  }

  private infoFromUrl(mangaUrl: string): { id: string; code: LangCode } | undefined {
    try {
      const url = new URL(mangaUrl, this.baseUrl);
      const marker = '/comic-series/';
      const index = url.pathname.indexOf(marker);
      if (index < 0) return undefined;
      const segment = url.pathname.slice(index + marker.length).split('/')[0] ?? '';
      const id = segment.includes('-') ? segment.slice(segment.lastIndexOf('-') + 1) : segment;
      if (!/^\d+$/.test(id)) return undefined;
      const apiLang = url.searchParams.get('language')?.toUpperCase();
      const code = (apiLang && CODE_BY_API_LANG[apiLang]) || 'en';
      return { id, code };
    } catch {
      return undefined;
    }
  }

  override async getMangaDetails(mangaUrl: string): Promise<Partial<Manga>> {
    const info = this.infoFromUrl(mangaUrl);
    if (!info) return {};
    const token = await this.getAccessToken();
    const body = await this.getJson<SeriesResponse>(`${COMICS_API}/series/v1.2?id=${info.id}`, token);
    const series = body.data;
    if (!series) return {};
    const genres = series.category?.system
      ?.map(entry => entry.attributes?.name?.trim() ?? '')
      .filter(Boolean)
      .join(', ');
    const apiLanguage = series.language?.toUpperCase();
    const code = (apiLanguage && CODE_BY_API_LANG[apiLanguage]) || info.code;
    return {
      title: series.title,
      url: `${this.baseUrl}/comic-series/${series.seriesId}?language=${LANGUAGES[code]}`,
      thumbnailUrl: series.coverImageUrl ?? '',
      lang: code,
      author: series.author?.fullName || series.author?.displayName || series.author?.name || undefined,
      artist: series.author?.fullName || series.author?.displayName || series.author?.name || undefined,
      description: series.summary || undefined,
      genre: genres || undefined,
      status: mapStatus(series.state),
    };
  }

  private isLocked(attrs: EpisodeAttributes, publishedIndex: number): boolean {
    const dailyPassLocked = attrs.dailyPassLock === true && attrs.dailyPassAccessible !== true;
    const premiumRestricted = (attrs.release?.premierCost ?? 0) > 0 || attrs.gullak?.canAccess === false;
    const appOnlyOnWeb = publishedIndex >= WEB_FREE_EPISODE_COUNT;
    return dailyPassLocked || premiumRestricted || appOnlyOnWeb;
  }

  override async getChapterList(mangaUrl: string): Promise<Chapter[]> {
    const info = this.infoFromUrl(mangaUrl);
    if (!info) return [];
    const token = await this.getAccessToken();
    const all: EpisodeWrapper[] = [];
    let offset = 0;
    while (true) {
      const params = new URLSearchParams({
        seriesId: info.id,
        state: 'PUBLISHED',
        offset: String(offset),
        limit: String(CHAPTER_PAGE_SIZE),
      });
      const body = await this.getJson<EpisodeListResponse>(
        `${COMICS_API}/pratilipis/v2.4?${params.toString()}`,
        token,
      );
      const data = body.data ?? [];
      if (data.length === 0) break;
      all.push(...data);
      if (!body.nextSegment || data.length < CHAPTER_PAGE_SIZE) break;
      offset += data.length;
    }

    const published = all
      .map(wrapper => {
        const attrs = wrapper.attributes;
        if (!attrs?.pratilipiId || !attrs.publishedAt) return undefined;
        const title = attrs.title || attrs.displayTitle;
        if (!title) return undefined;
        return { id: attrs.pratilipiId, publishedAt: attrs.publishedAt, title, attrs };
      })
      .filter((item): item is NonNullable<typeof item> => Boolean(item))
      .sort((a, b) => (a.attrs.part ?? Number.MAX_SAFE_INTEGER) - (b.attrs.part ?? Number.MAX_SAFE_INTEGER) || a.id - b.id);

    return published
      .map((item, publishedIndex) => {
        const locked = this.isLocked(item.attrs, publishedIndex);
        const chapter: Chapter = {
          name: locked ? `🔒 ${item.title}` : item.title,
          url: `${this.baseUrl}/comic-episode/${item.id}?language=${LANGUAGES[info.code]}`,
          chapterNumber: item.attrs.part,
          dateUpload: item.publishedAt,
        };
        return chapter;
      })
      .reverse();
  }

  private episodeIdFromUrl(chapterUrl: string): string | undefined {
    try {
      const url = new URL(chapterUrl, this.baseUrl);
      const marker = '/comic-episode/';
      const index = url.pathname.indexOf(marker);
      if (index >= 0) {
        const segment = url.pathname.slice(index + marker.length).split('/')[0] ?? '';
        if (/^\d+$/.test(segment)) return segment;
      }
      if (/^\d+$/.test(chapterUrl.trim())) return chapterUrl.trim();
      return undefined;
    } catch {
      return undefined;
    }
  }

  override async getPageList(chapterUrl: string): Promise<Page[]> {
    const episodeId = this.episodeIdFromUrl(chapterUrl);
    if (!episodeId) return [];
    const token = await this.getAccessToken();
    const body = await this.getJson<EpisodeResponse>(
      `${COMICS_API}/comic-backend/v1.0/episode-for-web?id=${episodeId}`,
      token,
    );
    const data = body.data;
    const content = data?.content;
    if (!data || !content) return [];
    const imageBaseUrl = content.imageBaseUrl || DEFAULT_IMAGE_BASE_URL;
    const pages: Page[] = [];
    const chapters = content.content?.chapters ?? [];
    for (const chapter of chapters) {
      for (const page of chapter.pages ?? []) {
        for (const pagelet of page.pagelets ?? []) {
          if (pagelet.type !== 'IMAGE') continue;
          const name = pagelet.data?.name;
          if (!name) continue;
          const url = new URL(imageBaseUrl);
          url.searchParams.set('pratilipiId', String(data.pratilipiId));
          url.searchParams.set('name', name);
          pages.push({ index: pages.length, imageUrl: url.toString() });
        }
      }
    }
    return pages;
  }
}
