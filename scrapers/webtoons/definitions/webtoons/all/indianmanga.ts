import { BaseScraper } from '../../../engine/base';
import { extractNextJsHtml, isJsonObject, type Json } from '../../../engine/nextjs';
import type { Chapter, Manga, MangaStatus, Page, SearchResult } from '../../../engine/types';

const PAGE_SIZE = 24;

interface CreatorDto {
  name?: string | null;
  username?: string | null;
}

interface MangaDto {
  slug: string;
  title: string;
  synopsis?: string | null;
  cover_image_url?: string | null;
  genres?: string[];
  genre?: string | null;
  status?: string | null;
  language?: string | null;
  creator?: CreatorDto | null;
}

interface MangaListDto {
  items?: MangaDto[];
  total?: number;
}

interface ChapterDto {
  chapter_number: number;
  title?: string | null;
  is_free?: boolean;
  is_premium?: boolean;
  is_hidden?: boolean;
  published_at?: string | null;
  early_access_until?: string | null;
}

interface ChapterListDto {
  items?: ChapterDto[];
}

interface PanelDto {
  panel_order?: number;
  image_url: string;
}

function toStatus(value: string | null | undefined): MangaStatus {
  switch (value?.toLowerCase()) {
    case 'ongoing': return 1;
    case 'completed': return 0;
    case 'hiatus': return 3;
    case 'cancelled':
    case 'canceled': return 2;
    default: return undefined;
  }
}

function toLang(value: string | null | undefined): string {
  switch (value?.toLowerCase()) {
    case 'en': return 'en';
    case 'hi': return 'hi';
    case 'hinglish': return 'hi-Latn';
    default: return 'all';
  }
}

function formatNumber(value: number): string {
  return Number.isFinite(value) ? String(value) : '';
}

export class IndianMangaScraper extends BaseScraper {
  readonly name = 'IndianManga';
  readonly baseUrl = 'https://indianmanga.com';
  readonly lang = 'all';

  private get apiHeaders(): Record<string, string> {
    return {
      Accept: 'application/json',
      'X-Requested-With': 'XMLHttpRequest',
    };
  }

  private toManga(item: MangaDto): Manga {
    const genres = (item.genres && item.genres.length > 0 ? item.genres : item.genre ? [item.genre] : []).filter(Boolean);
    const author = item.creator?.name?.trim() || item.creator?.username?.trim() || undefined;
    return {
      title: item.title,
      url: `/manga/${item.slug}`,
      thumbnailUrl: item.cover_image_url || '',
      author,
      description: item.synopsis?.trim() || undefined,
      genre: genres.join(', ') || undefined,
      status: toStatus(item.status),
      lang: toLang(item.language),
    };
  }

  private async fetchList(page: number, sort: string, query?: string): Promise<SearchResult> {
    const offset = (page - 1) * PAGE_SIZE;
    const params = new URLSearchParams({
      limit: String(PAGE_SIZE),
      offset: String(offset),
      sort,
    });
    const term = query?.trim();
    if (term) params.set('q', term);
    const res = await this.get(`/api/manga?${params.toString()}`, { headers: this.apiHeaders });
    const data = res.data as MangaListDto;
    const items = data.items ?? [];
    return {
      mangas: items.map(item => this.toManga(item)),
      hasNextPage: offset + items.length < (data.total ?? 0) && items.length > 0,
    };
  }

  override async getPopular(page = 1): Promise<SearchResult> {
    return this.fetchList(page, 'popular');
  }

  override async getLatest(page = 1): Promise<SearchResult> {
    return this.fetchList(page, 'newest');
  }

  override async getSearch(query: string, page = 1): Promise<SearchResult> {
    return this.fetchList(page, 'popular', query);
  }

  private slugFromUrl(mangaUrl: string): string {
    try {
      const path = mangaUrl.startsWith('http') ? new URL(mangaUrl).pathname : mangaUrl;
      return path.replace(/^\/+/, '').split('/')[1] ?? path.split('/').filter(Boolean).pop() ?? '';
    } catch {
      return mangaUrl.split('/').filter(Boolean).pop() ?? '';
    }
  }

  override async getMangaDetails(mangaUrl: string): Promise<Partial<Manga>> {
    const slug = this.slugFromUrl(mangaUrl);
    if (!slug) return { url: mangaUrl, lang: this.lang };
    const res = await this.get(`/api/manga/${encodeURIComponent(slug)}`, { headers: this.apiHeaders });
    return {
      ...this.toManga(res.data as MangaDto),
      url: `/manga/${slug}`,
    };
  }

  override async getChapterList(mangaUrl: string): Promise<Chapter[]> {
    const slug = this.slugFromUrl(mangaUrl);
    if (!slug) return [];
    const res = await this.get(`/api/manga/${encodeURIComponent(slug)}/chapters?limit=500`, {
      headers: this.apiHeaders,
    });
    const data = res.data as ChapterListDto;
    return (data.items ?? [])
      .filter(item => !item.is_hidden)
      .sort((a, b) => b.chapter_number - a.chapter_number)
      .map(item => {
        const number = formatNumber(item.chapter_number);
        const title = item.title?.trim();
        const baseName = title || `Chapter ${number}`;
        const earlyAccess = item.early_access_until ? Date.parse(item.early_access_until) : NaN;
        const scheduled = Number.isFinite(earlyAccess) && earlyAccess > Date.now();
        const locked = scheduled || (Boolean(item.is_premium) && !item.is_free);
        const published = item.published_at ? Date.parse(item.published_at) : NaN;
        return {
          name: `${locked ? '🔒 ' : ''}${baseName}`,
          url: `/manga/${slug}/chapter/${number}`,
          chapterNumber: Number.isFinite(item.chapter_number) ? item.chapter_number : undefined,
          dateUpload: Number.isFinite(published) ? published : undefined,
        };
      });
  }

  override async getPageList(chapterUrl: string): Promise<Page[]> {
    const url = chapterUrl.startsWith('http') ? chapterUrl : this.absUrl(chapterUrl);
    const res = await this.get(url);
    const panels = extractNextJsHtml(String(res.data), (value: Json) =>
      isJsonObject(value) && Array.isArray(value.panels),
    );
    if (!panels || !isJsonObject(panels) || !Array.isArray(panels.panels)) return [];
    const list = (panels.panels as unknown[]).filter((item): item is PanelDto =>
      typeof item === 'object' && item !== null && typeof (item as PanelDto).image_url === 'string',
    );
    return list
      .slice()
      .sort((a, b) => (a.panel_order ?? 0) - (b.panel_order ?? 0))
      .map((panel, index) => ({
        index,
        imageUrl: panel.image_url.startsWith('/') ? this.absUrl(panel.image_url) : panel.image_url,
      }));
  }
}

export default IndianMangaScraper;
