import { BaseScraper } from '../../../engine/base';
import type { Chapter, Manga, MangaStatus, Page, SearchResult } from '../../../engine/types';

const PAGE_LIMIT = 24;

interface Meta {
  totalPages?: number;
}

interface TagDto {
  name: string;
  category: string;
}

interface ChapterDto {
  id: string;
  number: number;
  title?: string | null;
  createdAt?: string | null;
  pages?: Array<{ imageUrl: string }>;
}

interface MangaDto {
  slug: string;
  title: string;
  description?: string | null;
  coverUrl?: string | null;
  language?: string | null;
  mediaType?: string | null;
  pageCount?: number;
  status?: string | null;
  tags?: TagDto[];
  chapters?: ChapterDto[];
  sourceName?: string | null;
}

interface ListResponse {
  data?: MangaDto[];
  meta?: Meta | null;
  ok?: boolean;
}

interface DetailResponse {
  data?: MangaDto | null;
  ok?: boolean;
}

interface ChapterPagesResponse {
  data?: Array<{ imageUrl: string }>;
  ok?: boolean;
}

function parseStatus(value: string | null | undefined): MangaStatus {
  switch (value?.toUpperCase()) {
    case 'COMPLETED':
      return 0;
    case 'ONGOING':
      return 1;
    case 'HIATUS':
    case 'ON_HIATUS':
      return 3;
    default:
      return undefined;
  }
}

function tagNames(tags: TagDto[], categories: string[]): string[] {
  const names = tags
    .filter((tag) => categories.includes(tag.category))
    .map((tag) => tag.name.trim())
    .filter((name) => name.length > 0);
  return [...new Set(names)];
}

function parseDate(value: string | null | undefined): number | undefined {
  if (!value) return undefined;
  const timestamp = Date.parse(value);
  return Number.isNaN(timestamp) ? undefined : timestamp;
}

function chapterName(chapter: ChapterDto): string {
  const number = String(chapter.number).replace(/\.0$/, '');
  const base = `Chapter ${number}`;
  return chapter.title && chapter.title.trim().length > 0 ? `${base} - ${chapter.title.trim()}` : base;
}

export class DoujivaScraper extends BaseScraper {
  readonly name = 'Doujiva';
  readonly baseUrl = 'https://doujiva.com';
  readonly lang = 'all';

  private get apiUrl(): string {
    return `${this.baseUrl}/api/v1`;
  }

  private toManga(dto: MangaDto): Manga | null {
    if (!dto.slug?.trim() || !dto.title?.trim()) return null;
    const tags = dto.tags ?? [];
    const parts: string[] = [];
    if (dto.description?.trim()) parts.push(dto.description.trim());
    if ((dto.pageCount ?? 0) > 0) parts.push(`Pages: ${dto.pageCount}`);
    if (dto.language?.trim()) parts.push(`Language: ${dto.language.trim()}`);
    if (dto.mediaType?.trim()) parts.push(`Type: ${dto.mediaType.trim()}`);
    if (dto.sourceName?.trim()) parts.push(`Source: ${dto.sourceName.trim()}`);
    return {
      title: dto.title,
      url: dto.slug,
      thumbnailUrl: dto.coverUrl?.trim() || '',
      lang: dto.language?.trim() || this.lang,
      author: tagNames(tags, ['ARTIST', 'GROUP']).join(', ') || undefined,
      genre: tagNames(tags, ['TAG', 'PARODY']).join(', ') || undefined,
      description: parts.join('\n') || undefined,
      status: parseStatus(dto.status),
    };
  }

  private async fetchList(path: string, params: Record<string, string | number>): Promise<SearchResult> {
    const query = new URLSearchParams();
    for (const [key, value] of Object.entries(params)) query.set(key, String(value));
    const response = await this.get(`${path}?${query.toString()}`, { headers: { Accept: 'application/json' } });
    const body = response.data as ListResponse;
    if (!body.ok || !body.data || body.data.length === 0) return { mangas: [], hasNextPage: false };
    const page = Number(params.page ?? 1);
    const mangas = body.data.map((item) => this.toManga(item)).filter((item): item is Manga => item !== null);
    return { mangas, hasNextPage: page < (body.meta?.totalPages ?? 1) };
  }

  async getPopular(page = 1): Promise<SearchResult> {
    return this.fetchList(`${this.apiUrl}/manga`, { sort: 'popular-today', page, limit: PAGE_LIMIT });
  }

  async getLatest(page = 1): Promise<SearchResult> {
    return this.fetchList(`${this.apiUrl}/manga`, { sort: 'newest', page, limit: PAGE_LIMIT });
  }

  async getSearch(query: string, page = 1): Promise<SearchResult> {
    const trimmed = query.trim();
    if (!trimmed) return { mangas: [], hasNextPage: false };
    return this.fetchList(`${this.apiUrl}/search`, { q: trimmed, page, limit: PAGE_LIMIT });
  }

  private normalizeSlug(mangaUrl: string): string {
    const stripped = mangaUrl.replace(/^https?:\/\/[^/]+/, '');
    return stripped.replace(/^\/manga\//, '').replace(/\/+$/, '');
  }

  private async fetchDetail(slug: string): Promise<MangaDto | null> {
    const response = await this.get(`${this.apiUrl}/manga/${slug}`, { headers: { Accept: 'application/json' } });
    const body = response.data as DetailResponse;
    return body.ok ? body.data ?? null : null;
  }

  async getMangaDetails(mangaUrl: string): Promise<Partial<Manga>> {
    const slug = this.normalizeSlug(mangaUrl);
    const dto = await this.fetchDetail(slug);
    const manga = dto ? this.toManga(dto) : null;
    if (!manga) return {};
    return { ...manga, url: mangaUrl };
  }

  async getChapterList(mangaUrl: string): Promise<Chapter[]> {
    const slug = this.normalizeSlug(mangaUrl);
    const dto = await this.fetchDetail(slug);
    if (!dto) throw new Error(`Doujiva: manga not found: ${slug}`);
    return (dto.chapters ?? []).map((chapter) => ({
      name: chapterName(chapter),
      url: `/api/v1/manga/${slug}/chapters/${chapter.id}`,
      chapterNumber: chapter.number,
      dateUpload: parseDate(chapter.createdAt),
    }));
  }

  async getPageList(chapterUrl: string): Promise<Page[]> {
    const response = await this.get(chapterUrl, { headers: { Accept: 'application/json' } });
    const body = response.data as ChapterPagesResponse;
    return (body.data ?? []).map((page, index) => ({ imageUrl: page.imageUrl, index }));
  }
}

export default DoujivaScraper;
