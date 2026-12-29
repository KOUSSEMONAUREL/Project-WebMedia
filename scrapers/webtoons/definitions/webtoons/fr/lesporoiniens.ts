import { BaseScraper } from '../../../engine/base';
import type { Manga, Chapter, Page, SearchResult, MangaStatus } from '../../../engine/types';

interface WorkDto {
  id: string;
  slug: string;
  title: string;
  coverUrl?: string | null;
}

interface WorksResponse {
  items: WorkDto[];
  total: number;
  page: number;
  limit: number;
}

interface DetailsDto extends WorkDto {
  altTitles?: string[] | null;
  category?: string | null;
  status?: string | null;
  releaseDate?: string | null;
  author?: string | null;
  artist?: string | null;
  description?: string | null;
  tags?: string[] | null;
  defaultReadingMode?: string | null;
}

interface ChapterDto {
  id: string;
  number?: string | null;
  label?: string | null;
  title?: string | null;
  publishedAt?: string | null;
  teams?: Array<{ name: string }> | null;
}

interface ChaptersResponse {
  groups: Array<{ volume?: string | null; chapters: ChapterDto[] }>;
}

interface PagesResponse {
  pages: string[];
}

const STATUSES: Record<string, MangaStatus> = {
  en_cours: 1,
  termine: 0,
  abandonne: 2,
  en_pause: 3,
  a_venir: 3,
};

export class LesporoiniensScraper extends BaseScraper {
  readonly name = 'Les Poroiniens';
  readonly baseUrl = 'https://lesporoiniens.org';
  readonly lang = 'fr';

  private get apiUrl(): string {
    return `https://api.${new URL(this.baseUrl).host}`;
  }

  private toManga(work: WorkDto): Manga {
    return {
      title: work.title,
      url: `${this.baseUrl}/oeuvres/${work.slug}`,
      thumbnailUrl: work.coverUrl ?? '',
      lang: this.lang,
    };
  }

  private fromJson<T>(data: unknown): T {
    return (typeof data === 'string' ? JSON.parse(data) : data) as T;
  }

  async getPopular(page = 1): Promise<SearchResult> {
    return this.fetchWorks(page, 'popular');
  }

  async getLatest(page = 1): Promise<SearchResult> {
    return this.fetchWorks(page, 'latest');
  }

  async getSearch(query: string, page = 1): Promise<SearchResult> {
    return this.fetchWorks(page, undefined, query);
  }

  private async fetchWorks(page: number, sort?: string, query?: string): Promise<SearchResult> {
    const params = new URLSearchParams({
      type: 'manga',
      page: String(page),
      limit: '24',
    });
    if (sort) params.set('sort', sort);
    if (query?.trim()) params.set('q', query.trim());
    const res = await this.get(`${this.apiUrl}/works?${params.toString()}`);
    const data = this.fromJson<WorksResponse>(res.data);
    const items = Array.isArray(data.items) ? data.items : [];
    return {
      mangas: items.map(work => this.toManga(work)),
      hasNextPage: data.page * data.limit < data.total,
    };
  }

  private slugFrom(mangaUrl: string): string {
    try {
      const segments = new URL(mangaUrl, this.baseUrl).pathname.split('/').filter(Boolean);
      const index = segments[0] === 'oeuvres' ? 1 : 0;
      return segments[index] ?? '';
    } catch {
      return '';
    }
  }

  async getMangaDetails(mangaUrl: string): Promise<Partial<Manga>> {
    const slug = this.slugFrom(mangaUrl);
    if (!slug) return {};
    const res = await this.get(`${this.apiUrl}/works/${encodeURIComponent(slug)}`);
    const data = this.fromJson<DetailsDto>(res.data);
    const category = data.category
      ? data.category.charAt(0).toUpperCase() + data.category.slice(1)
      : '';
    const genres = [category, ...(data.tags ?? [])].filter(Boolean);
    const altTitles = (data.altTitles ?? []).filter(Boolean);
    const altBlock = altTitles.length > 0 ? `Titres alternatifs :\n${altTitles.join('\n')}` : '';
    const description = data.description && !/pas de synopsis/i.test(data.description)
      ? data.description
      : '';
    const year = data.releaseDate?.slice(0, 4);
    const yearBlock = year ? `Parution : ${year}` : '';

    return {
      title: data.title,
      url: `${this.baseUrl}/oeuvres/${data.slug}`,
      thumbnailUrl: data.coverUrl ?? '',
      lang: this.lang,
      author: data.author?.trim() || undefined,
      artist: data.artist?.trim() || undefined,
      status: data.status ? STATUSES[data.status] ?? 3 : 3,
      genre: [...new Set(genres)].join(', ') || undefined,
      description: [description, altBlock, yearBlock].filter(Boolean).join('\n\n') || undefined,
    };
  }

  async getChapterList(mangaUrl: string): Promise<Chapter[]> {
    const slug = this.slugFrom(mangaUrl);
    if (!slug) return [];
    const res = await this.get(`${this.apiUrl}/works/${encodeURIComponent(slug)}/chapters?order=desc`);
    const data = this.fromJson<ChaptersResponse>(res.data);
    const chapters: Chapter[] = [];

    for (const group of data.groups ?? []) {
      for (const item of group.chapters ?? []) {
        const label = item.label || (item.number ? `Ch. ${item.number}` : 'Chapitre spécial');
        const name = [
          group.volume ? `Vol. ${group.volume}` : '',
          label,
          item.title ? `- ${item.title}` : '',
        ].filter(Boolean).join(' ');
        const number = item.number ? Number.parseFloat(item.number) : Number.NaN;
        const date = item.publishedAt ? Date.parse(item.publishedAt) : Number.NaN;
        const scanlator = (item.teams ?? []).map(team => team.name).filter(Boolean).join(', ');
        chapters.push({
          name,
          url: `${this.baseUrl}/oeuvres/${encodeURIComponent(slug)}/chapitre/id/${item.id}`,
          chapterNumber: Number.isFinite(number) ? number : undefined,
          dateUpload: Number.isNaN(date) ? undefined : date,
          scanlator: scanlator || undefined,
        });
      }
    }

    return chapters;
  }

  async getPageList(chapterUrl: string): Promise<Page[]> {
    const match = /\/chapitre\/id\/([^/?#]+)/.exec(chapterUrl);
    const id = match?.[1] ?? chapterUrl.replace(/\/$/, '').split('/').pop() ?? '';
    if (!id) throw new Error('Les Poroiniens: chapter id missing');
    const res = await this.get(`${this.apiUrl}/chapters/${encodeURIComponent(id)}`);
    const data = this.fromJson<PagesResponse>(res.data);
    return (data.pages ?? []).map((url, index) => ({
      index,
      imageUrl: this.absUrl(url),
    }));
  }
}
