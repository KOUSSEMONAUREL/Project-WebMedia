import { BaseScraper } from '../../../engine/base';
import type { Manga, Chapter, Page, SearchResult } from '../../../engine/types';

interface GenreDto {
  name: string;
  slug: string;
}

interface SeriesDto {
  id: number;
  slug: string;
  title: string;
  cover: string | null;
  type: string;
  status: string;
}

interface SeriesPageDto {
  data: SeriesDto[];
  next: number | null;
}

interface SeriesDetailsDto {
  slug: string;
  title: string;
  alternativeTitles: string | null;
  description: string | null;
  author: string | null;
  artist: string | null;
  cover: string | null;
  type: string;
  status: string;
  genres: GenreDto[];
  stats: { averageRating: number | null; reviewCount: number };
}

interface ChapterDto {
  id: number;
  slug: string;
  number: number;
  title: string | null;
  createdAt: string;
  requiresPurchase: boolean;
}

interface ChapterPageDto {
  data: ChapterDto[];
  nextCursor: string | null;
}

interface ChapterImagesDto {
  images: { url: string; order: number }[];
}

const PAGE_NUMBER_REGEX = /^(?:page-)?(\d{1,6})(?=[._])/;

export class MagusmangaScraper extends BaseScraper {
  readonly name = 'Magus Manga';
  readonly baseUrl = 'https://magustoon.org';
  readonly lang = 'en';

  private readonly apiUrl = 'https://api.magustoon.org/api';
  private readonly statusByUpstream: Record<string, Manga['status']> = {
    UNKNOWN: 0,
    ONGOING: 1,
    MASS_RELEASED: 1,
    COMING_SOON: 1,
    COMPLETED: 2,
    CANCELLED: 0,
    DROPPED: 0,
    HIATUS: 0,
  };

  async getPopular(page = 1): Promise<SearchResult> {
    return this.searchSeries(page, '', 'popular');
  }

  async getLatest(page = 1): Promise<SearchResult> {
    return this.searchSeries(page, '', 'latest');
  }

  async getSearch(query: string, page = 1): Promise<SearchResult> {
    return this.searchSeries(page, query);
  }

  async getMangaDetails(mangaUrl: string): Promise<Partial<Manga>> {
    const slug = this.slugOf(mangaUrl);
    const res = await this.get(`${this.apiUrl}/v1/series/${slug}`, {
      headers: this.apiHeaders(`/series/${slug}`),
    });
    const data = res.data as SeriesDetailsDto;
    return {
      title: data.title,
      url: this.seriesUrl(data.slug),
      thumbnailUrl: data.cover || '',
      author: data.author || undefined,
      artist: data.artist || undefined,
      description: this.description(data),
      genre: this.genres(data).join(', ') || undefined,
      status: this.statusByUpstream[data.status] ?? 0,
      lang: this.lang,
    };
  }

  async getChapterList(mangaUrl: string): Promise<Chapter[]> {
    const slug = this.slugOf(mangaUrl);
    const chapters: ChapterDto[] = [];
    let cursor: string | null = null;
    do {
      const res = await this.get(`${this.apiUrl}/v2/series/${slug}/chapters`, {
        params: { limit: '100', ...(cursor ? { cursor } : {}) },
        headers: this.apiHeaders(`/series/${slug}`),
      });
      const page = res.data as ChapterPageDto;
      chapters.push(...page.data);
      cursor = page.nextCursor;
    } while (cursor);

    return chapters
      .filter(chapter => !chapter.requiresPurchase)
      .map(chapter => {
        const number = chapter.number.toString().replace(/\.0$/, '');
        const title = chapter.title ? ` - ${chapter.title}` : '';
        const timestamp = Date.parse(chapter.createdAt);
        return {
          name: `Chapter ${number}${title}`,
          url: `${this.seriesUrl(slug)}/${chapter.slug}`,
          chapterNumber: chapter.number,
          dateUpload: Number.isNaN(timestamp) ? undefined : timestamp,
        };
      });
  }

  async getPageList(chapterUrl: string): Promise<Page[]> {
    const segments = chapterUrl.split('#')[0].split('/').filter(Boolean);
    const seriesSlug = segments[segments.length - 2] || '';
    const chapterSlug = segments[segments.length - 1] || '';
    const res = await this.get(`${this.apiUrl}/v1/series/${seriesSlug}/chapters/${chapterSlug}`, {
      headers: this.apiHeaders(`/series/${seriesSlug}/${chapterSlug}`),
    });
    const data = res.data as ChapterImagesDto;
    const images = [...data.images].sort((a, b) => a.order - b.order);
    const numbers = images.map(image => {
      const match = PAGE_NUMBER_REGEX.exec(image.url.split('/').pop() || '');
      return match ? Number.parseInt(match[1], 10) : null;
    });
    const ordered = numbers.every(number => number !== null)
      ? images.map((image, index) => ({ image, number: numbers[index] })).sort((a, b) => (a.number || 0) - (b.number || 0)).map(item => item.image)
      : images;
    return ordered.map((image, index) => ({ index, imageUrl: encodeURI(image.url) }));
  }

  private async searchSeries(page: number, query: string, sort?: string): Promise<SearchResult> {
    const term = query.trim();
    const params: Record<string, string> = { page: String(page) };
    let path = '/v1/series';
    if (term) {
      if (term.length < 2) return { mangas: [], hasNextPage: false };
      path = '/v1/series/search';
      params.q = term;
      params.perPage = '100';
    } else if (sort) {
      params.sort = sort;
      params.order = 'desc';
    }
    const res = await this.get(`${this.apiUrl}${path}`, {
      params,
      headers: this.apiHeaders('/browse'),
    });
    const data = res.data as SeriesPageDto;
    const mangas: Manga[] = data.data
      .filter(series => series.type !== 'NOVEL')
      .map(series => ({
        title: series.title,
        url: this.seriesUrl(series.slug),
        thumbnailUrl: series.cover || '',
        status: this.statusByUpstream[series.status] ?? 0,
        lang: this.lang,
      }));
    return { mangas, hasNextPage: data.next != null };
  }

  private apiHeaders(refererPath: string): Record<string, string> {
    return {
      Accept: 'application/json',
      Referer: `${this.baseUrl}${refererPath}`,
    };
  }

  private seriesUrl(slug: string): string {
    return `${this.baseUrl}/series/${slug}`;
  }

  private slugOf(mangaUrl: string): string {
    return mangaUrl.split('#')[0].split('/').filter(Boolean).pop() || '';
  }

  private genres(data: SeriesDetailsDto): string[] {
    const type = data.type ? data.type.charAt(0) + data.type.slice(1).toLowerCase() : '';
    return [...new Set([type, ...(data.genres || []).map(genre => genre.name)])].filter(Boolean);
  }

  private description(data: SeriesDetailsDto): string | undefined {
    const parts: string[] = [];
    if (data.description) {
      const description = data.description.replace(/<br\s*\/?>/gi, '\n').replace(/<[^>]*>/g, '').trim();
      if (description) parts.push(description);
    }
    if (data.alternativeTitles) parts.push(`Alternative Names: ${data.alternativeTitles}`);
    return parts.join('\n\n') || undefined;
  }
}
