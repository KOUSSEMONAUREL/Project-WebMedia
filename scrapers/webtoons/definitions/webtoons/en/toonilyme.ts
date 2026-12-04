import { BaseScraper } from '../../../engine/base';
import type { Manga, Chapter, Page, SearchResult, MangaStatus } from '../../../engine/types';
import { extractNextJsHtml, isJsonObject } from '../../../engine/nextjs';

const API_URL = 'https://api.toontop.io';
const PAGE_LIMIT = 24;

interface EntityDto {
  name?: string;
}

interface TrackerDto {
  slug?: string;
  url?: string;
}

interface InitialMangaDto {
  id: string;
  url: string;
  name: string;
  cover?: string | null;
  summary?: string | null;
  status?: string | null;
  rating?: number | null;
  ratingsCount?: number | null;
  releaseDate?: string | null;
  contentRating?: string | null;
  type?: EntityDto | null;
  authors?: EntityDto[] | null;
  artists?: EntityDto[] | null;
  demographics?: EntityDto[] | null;
  formats?: EntityDto[] | null;
  genres?: EntityDto[] | null;
  tags?: EntityDto[] | null;
  altNames?: EntityDto[] | null;
  trackers?: TrackerDto[] | null;
}

interface SearchItemDto {
  id: string;
  name: string;
  cover?: string | null;
  url: string;
}

interface PaginationDto {
  has_next?: boolean;
  hasNext?: boolean;
}

interface SearchDataDto {
  items: SearchItemDto[];
  pagination: PaginationDto;
}

interface ChapterItemDto {
  url: string;
  name: string;
  number?: number | null;
  updated_at?: string | null;
  updatedAt?: string | null;
}

interface ChapterDataDto {
  chapters: ChapterItemDto[];
}

interface InitialChapterDto {
  images?: string[] | null;
}

interface DataDto<T> {
  data?: T;
}

function parseStatus(value: string | null | undefined): MangaStatus {
  switch (value?.toLowerCase()) {
    case 'ongoing': return 1;
    case 'completed': return 0;
    case 'cancelled': return 2;
    case 'hiatus': return 3;
    default: return undefined;
  }
}

function entityNames(values: EntityDto[] | null | undefined): string[] {
  return (values ?? [])
    .map(value => value.name?.trim())
    .filter((name): name is string => Boolean(name));
}

export class ToonilymeScraper extends BaseScraper {
  readonly name = 'ToonTop';
  readonly baseUrl = 'https://toontop.io';
  readonly lang = 'en';

  private readonly mangaIds = new Map<string, string>();

  private async searchTitles(page: number, sort?: string, query?: string): Promise<SearchResult> {
    const url = new URL(`${API_URL}/titles/search`);
    url.searchParams.set('page', String(page));
    url.searchParams.set('limit', String(PAGE_LIMIT));
    if (sort) url.searchParams.set('sort', sort);

    if (query !== undefined) {
      const filtered = query.replace(/[^\p{L}\p{N} ]/gu, '').trim().slice(0, 50);
      if (filtered) url.searchParams.set('q', filtered);
    }

    const response = await this.get(url.toString());
    const payload = response.data as DataDto<SearchDataDto> | undefined;
    const data = payload?.data;
    if (!data || !Array.isArray(data.items)) return { mangas: [], hasNextPage: false };

    return {
      mangas: data.items.map(item => this.toManga(item)),
      hasNextPage: Boolean(data.pagination?.has_next ?? data.pagination?.hasNext),
    };
  }

  private toManga(item: SearchItemDto): Manga {
    return {
      title: item.name,
      url: this.absUrl(item.url),
      thumbnailUrl: item.cover ?? '',
      lang: this.lang,
    };
  }

  async getPopular(page = 1): Promise<SearchResult> {
    return this.searchTitles(page, 'views_today');
  }

  async getLatest(page = 1): Promise<SearchResult> {
    return this.searchTitles(page, 'latest');
  }

  async getSearch(query: string, page = 1): Promise<SearchResult> {
    return this.searchTitles(page, undefined, query);
  }

  private async fetchInitialManga(mangaUrl: string): Promise<{ manga: InitialMangaDto; html: string } | null> {
    const url = this.absUrl(mangaUrl);
    const response = await this.get(url);
    const html = String(response.data);
    const value = extractNextJsHtml(html, candidate =>
      isJsonObject(candidate) && isJsonObject(candidate.initialManga));
    if (!isJsonObject(value)) return null;

    const manga = value.initialManga;
    if (!isJsonObject(manga) || typeof manga.id !== 'string' || typeof manga.url !== 'string' || typeof manga.name !== 'string') {
      return null;
    }

    this.mangaIds.set(url, manga.id);
    return { manga: manga as unknown as InitialMangaDto, html };
  }

  async getMangaDetails(mangaUrl: string): Promise<Partial<Manga>> {
    const result = await this.fetchInitialManga(mangaUrl);
    if (!result) return {};

    const { manga, html } = result;
    const genres = [
      ...(manga.type?.name && manga.type.name !== 'other' ? [manga.type.name] : []),
      ...entityNames(manga.demographics),
      ...entityNames(manga.formats),
      ...entityNames(manga.genres),
    ];

    if (genres.length === 0) {
      const $ = this.$(html);
      $('a[href^="/genres/"]').each((_, element) => {
        const name = $(element).text().trim();
        if (name) genres.push(name);
      });
    }

    const genre = [...new Set(genres.map(value => value.toLowerCase()))]
      .map(value => genres.find(original => original.toLowerCase() === value) ?? value)
      .join(', ');

    return {
      title: manga.name,
      url: this.absUrl(manga.url),
      thumbnailUrl: manga.cover ?? '',
      author: entityNames(manga.authors).join(', ') || undefined,
      artist: entityNames(manga.artists).join(', ') || undefined,
      genre: genre || undefined,
      status: parseStatus(manga.status),
      description: manga.summary ?? undefined,
      lang: this.lang,
    };
  }

  async getChapterList(mangaUrl: string): Promise<Chapter[]> {
    const url = this.absUrl(mangaUrl);
    let mangaId = this.mangaIds.get(url);

    if (!mangaId) {
      const result = await this.fetchInitialManga(url);
      mangaId = result?.manga.id;
    }
    if (!mangaId) return [];

    const apiUrl = new URL(`${API_URL}/titles/${mangaId}/chapters`);
    apiUrl.searchParams.set('cv', String(Date.now()));
    const response = await this.get(apiUrl.toString());
    const payload = response.data as DataDto<ChapterDataDto> | undefined;
    const chapters = payload?.data?.chapters;
    if (!Array.isArray(chapters)) return [];

    return chapters.map(chapter => this.toChapter(chapter));
  }

  private toChapter(chapter: ChapterItemDto): Chapter {
    const dateUpload = Date.parse(chapter.updated_at ?? chapter.updatedAt ?? '');
    return {
      name: chapter.name,
      url: this.absUrl(chapter.url),
      chapterNumber: typeof chapter.number === 'number' ? chapter.number : undefined,
      dateUpload: Number.isFinite(dateUpload) ? dateUpload : undefined,
    };
  }

  async getPageList(chapterUrl: string): Promise<Page[]> {
    const response = await this.get(this.absUrl(chapterUrl));
    const value = extractNextJsHtml(String(response.data), candidate =>
      isJsonObject(candidate) && isJsonObject(candidate.initialChapter));
    if (!isJsonObject(value)) return [];

    const chapter = value.initialChapter as unknown as InitialChapterDto;
    const images = chapter.images ?? [];
    return images
      .filter((imageUrl): imageUrl is string => typeof imageUrl === 'string' && imageUrl.length > 0)
      .map((imageUrl, index) => ({ index, imageUrl }));
  }
}
