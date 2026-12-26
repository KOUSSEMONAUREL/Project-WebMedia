import { BaseScraper } from '../../../engine/base';
import type { Chapter, Manga, MangaStatus, Page, SearchResult } from '../../../engine/types';

const PAGE_SIZE = 24;

interface PersonDto {
  role: string;
  name: string;
}

interface SeriesDto {
  slug: string;
  title: string;
  cover: string;
  status?: string;
  synopsis?: string | null;
  description?: string | null;
  altTitles?: string | null;
  genres?: string[];
  people?: PersonDto[];
  type?: string | null;
  year?: number | null;
}

interface BrowseDto {
  items?: SeriesDto[];
  total?: number;
}

interface ChapterDto {
  id: number;
  number?: string | null;
  title?: string | null;
}

interface PageDto {
  url: string;
}

export class ToonkrScraper extends BaseScraper {
  readonly name = 'Toonkr';
  readonly baseUrl = 'https://toonkr.org';
  readonly lang = 'fr';

  private get apiHeaders(): Record<string, string> {
    return {
      Accept: 'application/json',
      'X-Requested-With': 'XMLHttpRequest',
    };
  }

  private toStatus(status: string | undefined): MangaStatus {
    switch (status) {
      case 'OnGoing':
        return 1;
      case 'Completed':
        return 0;
      default:
        return 3;
    }
  }

  private absolute(path: string): string {
    try {
      return new URL(path, this.baseUrl).toString();
    } catch {
      return path;
    }
  }

  private description(dto: SeriesDto): string | undefined {
    const raw = dto.synopsis || dto.description;
    if (!raw) return undefined;
    return this.$(raw).text().trim() || undefined;
  }

  private toManga(dto: SeriesDto): Manga {
    const people = dto.people ?? [];
    const authors = people.filter(person => person.role.toLowerCase() === 'auteur').map(person => person.name);
    const artists = people.filter(person => person.role.toLowerCase() === 'artiste').map(person => person.name);
    return {
      title: dto.title,
      url: dto.slug,
      thumbnailUrl: dto.cover ? this.absolute(dto.cover) : '',
      lang: this.lang,
      author: authors.join(', ') || undefined,
      artist: artists.join(', ') || undefined,
      description: this.description(dto),
      genre: (dto.genres ?? []).join(', ') || undefined,
      status: this.toStatus(dto.status),
    };
  }

  private parseSlug(mangaUrl: string): string {
    try {
      const segments = new URL(mangaUrl, this.baseUrl).pathname.split('/').filter(Boolean);
      return segments[0] === 'manhwa' ? segments[1] ?? '' : segments[0] ?? '';
    } catch {
      return mangaUrl.split('/').filter(Boolean).pop() ?? '';
    }
  }

  private async browse(page: number, sort: string): Promise<SearchResult> {
    const params = new URLSearchParams({ page: String(page), sort });
    const res = await this.get(`/api/public/browse?${params.toString()}`, {
      headers: this.apiHeaders,
    });
    const data = res.data as BrowseDto;
    return {
      mangas: (data.items ?? []).map(item => this.toManga(item)),
      hasNextPage: page * PAGE_SIZE < (data.total ?? 0),
    };
  }

  override async getPopular(page = 1): Promise<SearchResult> {
    return this.browse(page, 'popular');
  }

  override async getLatest(page = 1): Promise<SearchResult> {
    return this.browse(page, 'recent');
  }

  override async getSearch(query: string, page = 1): Promise<SearchResult> {
    const q = query.trim();
    if (!q) return this.getPopular(page);
    const params = new URLSearchParams({ q });
    const res = await this.get(`/api/public/search?${params.toString()}`, {
      headers: this.apiHeaders,
    });
    const data = res.data as BrowseDto;
    return {
      mangas: (data.items ?? []).map(item => this.toManga(item)),
      hasNextPage: false,
    };
  }

  override async getMangaDetails(mangaUrl: string): Promise<Partial<Manga>> {
    const slug = this.parseSlug(mangaUrl);
    const res = await this.get(`/api/public/series/${encodeURIComponent(slug)}`, {
      headers: this.apiHeaders,
    });
    return this.toManga(res.data as SeriesDto);
  }

  override async getChapterList(mangaUrl: string): Promise<Chapter[]> {
    const slug = this.parseSlug(mangaUrl);
    const res = await this.get(`/api/public/series/${encodeURIComponent(slug)}/chapters`, {
      headers: this.apiHeaders,
    });
    const chapters = (res.data as ChapterDto[]).slice().reverse();
    return chapters.map(chapter => ({
      name: chapter.title || `Chapitre ${chapter.number ?? ''}`,
      url: String(chapter.id),
      chapterNumber: chapter.number != null && Number.isFinite(Number(chapter.number))
        ? Number(chapter.number)
        : undefined,
    }));
  }

  override async getPageList(chapterUrl: string): Promise<Page[]> {
    const id = chapterUrl.split('/').filter(Boolean).pop() ?? chapterUrl;
    const res = await this.get(`/api/public/chapters/${encodeURIComponent(id)}/pages`, {
      headers: this.apiHeaders,
    });
    return (res.data as PageDto[]).map((page, index) => ({
      index,
      imageUrl: this.absolute(page.url),
    }));
  }
}
