import { randomUUID } from 'node:crypto';
import { BaseScraper } from '../../../engine/base';
import type { Chapter, Manga, MangaStatus, Page, SearchResult } from '../../../engine/types';

interface Card {
  slug: string;
  title: string;
  cover?: string | null;
}

interface ListResponse {
  items?: Card[];
  hasNext?: boolean;
}

interface ChapterItem {
  number: string;
  name: string;
  publishedAt?: number;
}

interface Rating {
  avg?: number;
  count?: number;
}

interface Series {
  slug: string;
  title: string;
  cover?: string | null;
  status?: string;
  lastChapter?: string | null;
  altTitles?: string[];
  description?: string;
  type?: string | null;
  genres?: string[];
  authors?: string[];
  releaseYear?: number | null;
  completedYear?: number | null;
  rating?: Rating;
  chapterCount?: number;
  chapters?: ChapterItem[];
  similar?: Card[];
}

interface PagesResponse {
  pages?: string[];
}

function parseJson<T>(data: unknown): T {
  return (typeof data === 'string' ? JSON.parse(data) : data) as T;
}

function toGenreName(value: string): string {
  return value
    .split('-')
    .filter(Boolean)
    .map(part => part.charAt(0).toUpperCase() + part.slice(1))
    .join(' ');
}

function mapStatus(value?: string): MangaStatus {
  switch (value?.toLowerCase()) {
    case 'ongoing':
      return 1;
    case 'completed':
      return 0;
    case 'hiatus':
      return 3;
    case 'cancelled':
    case 'canceled':
      return 2;
    default:
      return 3;
  }
}

export class TopmangaScraper extends BaseScraper {
  readonly name = 'Topmanga';
  readonly baseUrl = 'https://topmanga.world';
  readonly lang = 'en';

  private readonly installId = randomUUID();
  private readonly apiUrl = 'https://topmanga.world/api/app/v1';

  private headers(): Record<string, string> {
    return {
      Accept: 'application/json',
      'X-App-Install': this.installId,
      Referer: `${this.baseUrl}/`,
    };
  }

  private async getJson<T>(url: string): Promise<T> {
    const res = await this.get(url, { headers: this.headers() });
    return parseJson<T>(res.data);
  }

  private toManga(card: Card): Manga {
    return {
      title: card.title,
      url: `${this.baseUrl}/manga/${card.slug}`,
      thumbnailUrl: card.cover ?? '',
      lang: this.lang,
    };
  }

  private slugFromUrl(mangaUrl: string): string {
    try {
      const url = new URL(mangaUrl, this.baseUrl);
      const index = url.pathname.indexOf('/manga/');
      if (index >= 0) {
        return url.pathname.slice(index + '/manga/'.length).replace(/\/+$/, '').split('/')[0] ?? '';
      }
      return url.pathname.replace(/^\/+/, '').split('/')[0] ?? '';
    } catch {
      return mangaUrl.replace(/^\/+/, '').split('/')[0] ?? '';
    }
  }

  private async getSeries(slug: string): Promise<Series> {
    return this.getJson<Series>(`${this.apiUrl}/series/${encodeURIComponent(slug)}`);
  }

  private async getList(sort: string, page: number): Promise<SearchResult> {
    const data = await this.getJson<ListResponse>(
      `${this.apiUrl}/list?sort=${encodeURIComponent(sort)}&page=${page}`,
    );
    return {
      mangas: (data.items ?? []).map(card => this.toManga(card)),
      hasNextPage: Boolean(data.hasNext),
    };
  }

  override async getPopular(page = 1): Promise<SearchResult> {
    return this.getList('popular', page);
  }

  override async getLatest(page = 1): Promise<SearchResult> {
    return this.getList('latest', page);
  }

  override async getSearch(query: string, page = 1): Promise<SearchResult> {
    const trimmed = query.trim();
    if (!trimmed) return this.getPopular(page);
    const params = new URLSearchParams({ q: trimmed, page: String(page) });
    const data = await this.getJson<ListResponse>(`${this.apiUrl}/search?${params.toString()}`);
    return {
      mangas: (data.items ?? []).map(card => this.toManga(card)),
      hasNextPage: Boolean(data.hasNext),
    };
  }

  override async getMangaDetails(mangaUrl: string): Promise<Partial<Manga>> {
    const slug = this.slugFromUrl(mangaUrl);
    if (!slug) return {};
    const series = await this.getSeries(slug);
    const genres = [
      ...(series.type ? [series.type.charAt(0).toUpperCase() + series.type.slice(1)] : []),
      ...(series.genres ?? []).map(toGenreName),
    ];
    return {
      title: series.title,
      url: `${this.baseUrl}/manga/${series.slug}`,
      thumbnailUrl: series.cover ?? '',
      lang: this.lang,
      author: (series.authors ?? []).join(', ') || undefined,
      artist: (series.authors ?? []).join(', ') || undefined,
      description: series.description || undefined,
      genre: genres.join(', ') || undefined,
      status: mapStatus(series.status),
    };
  }

  override async getChapterList(mangaUrl: string): Promise<Chapter[]> {
    const slug = this.slugFromUrl(mangaUrl);
    if (!slug) return [];
    const series = await this.getSeries(slug);
    return (series.chapters ?? []).map(chapter => {
      const number = chapter.number;
      return {
        name: chapter.name || `Chapter ${number}`,
        url: `${this.baseUrl}/manga/${slug}/chapter-${number.replace(/\./g, '-')}`,
        chapterNumber: Number.parseFloat(number),
        dateUpload: chapter.publishedAt,
      };
    });
  }

  override async getPageList(chapterUrl: string): Promise<Page[]> {
    const raw = chapterUrl.trim();
    let slug = '';
    let number = '';
    if (/^https?:\/\//i.test(raw)) {
      const url = new URL(raw);
      const segments = url.pathname.split('/').filter(Boolean);
      const mangaIndex = segments.indexOf('manga');
      if (mangaIndex >= 0) {
        slug = segments[mangaIndex + 1] ?? '';
        const chapterSegment = segments[mangaIndex + 2] ?? '';
        number = chapterSegment.replace(/^chapter-/, '').replace(/-/g, '.');
      }
    } else {
      const segments = raw.split('/').filter(Boolean);
      slug = segments[0] ?? '';
      number = (segments.slice(1).join('/') || '').replace(/^chapter-/, '');
      if (number.includes('-')) number = number.replace(/-/g, '.');
    }
    if (!slug || !number) return [];
    const data = await this.getJson<PagesResponse>(
      `${this.apiUrl}/series/${encodeURIComponent(slug)}/${encodeURIComponent(number)}`,
    );
    return (data.pages ?? []).map((imageUrl, index) => ({ index, imageUrl }));
  }
}
