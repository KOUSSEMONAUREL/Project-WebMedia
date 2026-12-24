import { BaseScraper } from '../../../engine/base';
import type { Chapter, Manga, Page, SearchResult } from '../../../engine/types';

const BASE_URL = 'https://capybaratranslator.com';
const PAGE_LIMIT = 36;
const COMIC_TYPES = 'manga,manhwa,manhua,comic,doujin';

interface NameDto {
  name?: string | null;
  slug?: string | null;
}

interface OrganizationDto {
  name?: string | null;
  slug?: string | null;
  title?: string | null;
}

interface MangaInfoDto {
  slug?: string | null;
  title?: string | null;
  description?: string | null;
  authors?: NameDto[] | null;
  bookType?: { name?: string | null; code?: string | null } | null;
  demography?: NameDto | null;
}

interface SeriesListItem {
  id?: number;
  title: string;
  description?: string | null;
  shortDescription?: string | null;
  imageUrl?: string | null;
  status?: string | null;
  workType?: string | null;
  isNSFW?: boolean;
  organization?: OrganizationDto | null;
  manga: MangaInfoDto;
}

interface SeriesDetail extends SeriesListItem {
  alternativeTitle?: string | null;
  genres?: NameDto[] | null;
  requireLogin?: boolean;
  chapters?: ChapterDto[] | null;
  organization?: OrganizationDto | null;
  usersAlsoReadMangaCustomIds?: string | null;
}

interface ChapterDto {
  id: number;
  number: number;
  displayNumber?: number | null;
  title?: string | null;
  isExtra?: boolean;
  isUnreleased?: boolean;
  releasedAt?: string | null;
  createdAt?: string | null;
  volumeNumber?: number | null;
  subs?: { bloqueado?: boolean } | null;
  subscription?: { bloqueado?: boolean } | null;
}

interface ApiData<T> {
  status?: boolean;
  message?: string | null;
  data?: T;
}

interface SeriesListData {
  items: SeriesListItem[];
  maxPage: number;
  total?: number;
}

function unwrapData<T>(response: ApiData<T> | T): T {
  const wrapped = response as ApiData<T>;
  if (wrapped && typeof wrapped === 'object' && 'data' in wrapped) {
    if (wrapped.status === false) throw new Error(wrapped.message || 'API request failed');
    if (wrapped.data !== undefined) return wrapped.data;
  }
  return response as T;
}

export class CapybaraTranslatorScraper extends BaseScraper {
  readonly name = 'Capybara Translator';
  readonly baseUrl = BASE_URL;
  readonly lang = 'en';

  private mapStatus(status?: string | null): Manga['status'] {
    switch (status?.toLowerCase()) {
      case 'ongoing':
        return 1;
      case 'completed':
      case 'finished':
        return 2;
      case 'cancelled':
      case 'canceled':
        return 3;
      case 'hiatus':
        return 3;
      default:
        return 0;
    }
  }

  private toManga(item: SeriesListItem): Manga {
    const slug = item.manga?.slug ?? '';
    const organization = item.organization?.slug ?? '';
    return {
      title: item.title,
      url: `${this.baseUrl}/${organization}/manga/${slug}`,
      thumbnailUrl: item.imageUrl ?? '',
      lang: this.lang,
      author: (item.manga?.authors ?? []).map(author => author.name).filter(Boolean).join(', ') || undefined,
      genre: [item.manga?.bookType?.name, item.manga?.demography?.name]
        .filter(Boolean)
        .join(', ') || undefined,
      status: this.mapStatus(item.status),
    };
  }

  private async fetchList(page: number, order: 'popular' | 'latest', search?: string): Promise<SearchResult> {
    const params = new URLSearchParams({
      page: String(page),
      limit: String(PAGE_LIMIT),
      type: COMIC_TYPES,
      order,
    });
    if (search?.trim()) params.set('search', search.trim());
    const res = await this.get(`${this.baseUrl}/api/manga-custom?${params.toString()}`, {
      headers: { Accept: 'application/json' },
    });
    const data = unwrapData<SeriesListData>(res.data as ApiData<SeriesListData>);
    return {
      mangas: (data?.items ?? []).map(item => this.toManga(item)),
      hasNextPage: page < (data?.maxPage ?? 0),
    };
  }

  private parseSeriesUrl(mangaUrl: string): { organization: string; slug: string } {
    const segments = new URL(mangaUrl).pathname.split('/').filter(Boolean);
    const index = segments.indexOf('manga');
    if (index < 1 || !segments[index + 1]) throw new Error(`${this.name}: invalid series URL`);
    return { organization: segments[index - 1], slug: segments[index + 1] };
  }

  private async fetchDetails(slug: string, organization: string): Promise<SeriesDetail | undefined> {
    const res = await this.get(`${this.baseUrl}/api/manga-custom/${encodeURIComponent(slug)}`, {
      headers: {
        Accept: 'application/json',
        'x-organization': organization,
      },
    });
    const data = unwrapData<SeriesDetail>(res.data as ApiData<SeriesDetail>);
    return data;
  }

  async getPopular(page = 1): Promise<SearchResult> {
    return this.fetchList(page, 'popular');
  }

  async getLatest(page = 1): Promise<SearchResult> {
    return this.fetchList(page, 'latest');
  }

  async getSearch(query: string, page = 1): Promise<SearchResult> {
    return this.fetchList(page, 'popular', query);
  }

  async getMangaDetails(mangaUrl: string): Promise<Partial<Manga>> {
    const { organization, slug } = this.parseSeriesUrl(mangaUrl);
    const series = await this.fetchDetails(slug, organization);
    if (!series) return {};
    const description = series.description?.trim() || series.shortDescription?.trim() || undefined;
    const genres = [
      series.manga?.bookType?.name,
      series.manga?.demography?.name,
      ...(series.genres ?? []).map(genre => genre.name),
    ].filter(Boolean).join(', ') || undefined;
    return {
      title: series.title,
      url: mangaUrl,
      thumbnailUrl: series.imageUrl ?? '',
      author: (series.manga?.authors ?? []).map(author => author.name).filter(Boolean).join(', ') || undefined,
      description,
      genre: genres,
      status: this.mapStatus(series.status),
      lang: this.lang,
    };
  }

  async getChapterList(mangaUrl: string): Promise<Chapter[]> {
    const { organization, slug } = this.parseSeriesUrl(mangaUrl);
    const series = await this.fetchDetails(slug, organization);
    const chapters = [...(series?.chapters ?? [])];
    chapters.sort((a, b) => b.number - a.number);
    return chapters.filter(chapter => !chapter.isUnreleased).map(chapter => {
      const shown = chapter.isExtra
        ? Math.round((chapter.number - 100000) * 1000) / 1000
        : (chapter.displayNumber ?? chapter.number);
      const number = String(shown).replace(/\.0$/, '');
      const label = chapter.isExtra ? `Extra ${number}` : `Chapter ${number}`;
      const title = chapter.title?.trim() ?? '';
      const locked = Boolean(chapter.subs?.bloqueado ?? chapter.subscription?.bloqueado);
      return {
        name: `${locked ? '🔒 ' : ''}${!title || title === label ? label : `${label} - ${title}`}`,
        url: `${this.baseUrl}/${organization}/manga/${slug}/chapters/${chapter.number}`,
        chapterNumber: shown,
        scanlator: chapter.volumeNumber != null ? `Volume ${chapter.volumeNumber}` : undefined,
        dateUpload: chapter.releasedAt ? Date.parse(chapter.releasedAt) : undefined,
      };
    });
  }

  async getPageList(_chapterUrl: string): Promise<Page[]> {
    throw new Error(`${this.name}: getPageList() not implemented (reader requires WebView decoding)`);
  }
}
