import { BaseScraper } from '../../../engine/base';
import type { Chapter, Manga, MangaStatus, Page, SearchResult } from '../../../engine/types';

const PAGE_SIZE = 100;

interface CategoryDto {
  name: string;
  nameEn: string;
}

interface MangaDto {
  id: string;
  title: string;
  publicSlug: string;
  contentLocale?: string | null;
  description?: string | null;
  coverImage?: string | null;
  releaseStatus?: string | null;
  categories?: CategoryDto[];
}

interface LatestChapterDto {
  mangaId: string;
  mangaTitle: string;
  mangaCover?: string | null;
  mangaPublicSlug: string;
  mangaContentLocale: string;
}

interface ListDto<T> {
  data?: T[];
  pagination?: { hasNext?: boolean };
}

interface DataDto<T> {
  data: T;
}

interface ChapterDto {
  id: string;
  title?: string | null;
  chapterNumber?: number | string | null;
  views?: number | null;
  createdAt?: string | null;
}

interface PageDto {
  imageUrl: string;
}

function parseStatus(value: string | null | undefined): MangaStatus {
  switch (value) {
    case 'ongoing': return 1;
    case 'completed': return 0;
    case 'hiatus': return 3;
    case 'cancelled': return 2;
    default: return undefined;
  }
}

function formatNumber(value: number | string | null | undefined): string {
  if (typeof value === 'number') return Number.isFinite(value) ? String(value) : '';
  if (typeof value === 'string') return value.replace(/\.0+$/, '');
  return '';
}

export class KarhScansScraper extends BaseScraper {
  readonly name = 'Karh Scans';
  readonly baseUrl = 'https://karh.org';
  readonly lang = 'all';

  private readonly idCache = new Map<string, string>();

  private get apiHeaders(): Record<string, string> {
    return {
      Accept: 'application/json',
      'X-Requested-With': 'XMLHttpRequest',
    };
  }

  private toManga(item: MangaDto): Manga {
    const locale = item.contentLocale || 'en';
    const categories = item.categories ?? [];
    const genres = categories.map(category => locale === 'ar' ? category.name : (category.nameEn || category.name));
    const url = `/${locale}/${encodeURIComponent(item.publicSlug)}`;
    this.idCache.set(url, item.id);
    return {
      title: item.title,
      url,
      thumbnailUrl: item.coverImage ? this.absUrl(item.coverImage) : '',
      description: item.description?.trim() || undefined,
      genre: genres.filter(Boolean).join(', ') || undefined,
      status: parseStatus(item.releaseStatus),
      lang: locale,
    };
  }

  private latestToManga(item: LatestChapterDto): Manga {
    const locale = item.mangaContentLocale || 'en';
    const url = `/${locale}/${encodeURIComponent(item.mangaPublicSlug)}`;
    this.idCache.set(url, item.mangaId);
    return {
      title: item.mangaTitle,
      url,
      thumbnailUrl: item.mangaCover ? this.absUrl(item.mangaCover) : '',
      lang: locale,
    };
  }

  private async fetchMangas(page: number, search: string): Promise<SearchResult> {
    const params = new URLSearchParams({
      limit: String(PAGE_SIZE),
      page: String(page),
      search,
    });
    const res = await this.get(`/api/manga?${params.toString()}`, { headers: this.apiHeaders });
    const data = res.data as ListDto<MangaDto>;
    const items = data.data ?? [];
    return {
      mangas: items.map(item => this.toManga(item)),
      hasNextPage: Boolean(data.pagination?.hasNext),
    };
  }

  override async getPopular(page = 1): Promise<SearchResult> {
    return this.fetchMangas(page, '');
  }

  override async getLatest(page = 1): Promise<SearchResult> {
    const params = new URLSearchParams({
      limit: String(PAGE_SIZE),
      page: String(page),
    });
    const res = await this.get(`/api/chapters?${params.toString()}`, { headers: this.apiHeaders });
    const data = res.data as ListDto<LatestChapterDto>;
    const seen = new Set<string>();
    const mangas: Manga[] = [];
    for (const item of data.data ?? []) {
      if (!item?.mangaId || seen.has(item.mangaId)) continue;
      seen.add(item.mangaId);
      mangas.push(this.latestToManga(item));
    }
    return {
      mangas,
      hasNextPage: Boolean(data.pagination?.hasNext),
    };
  }

  override async getSearch(query: string, page = 1): Promise<SearchResult> {
    return this.fetchMangas(page, query.trim());
  }

  private async resolveManga(mangaUrl: string): Promise<{ id: string; slug: string; locale: string } | null> {
    const raw = mangaUrl.startsWith('http') ? new URL(mangaUrl).pathname : mangaUrl;
    const parts = raw.split('/').filter(Boolean);
    let slug = '';
    let locale = 'en';
    if (parts.length >= 2 && (parts[0] === 'en' || parts[0] === 'ar')) {
      locale = parts[0];
      slug = decodeURIComponent(parts[1]);
    } else {
      slug = decodeURIComponent(parts[0] ?? '');
    }
    const canonical = `/${locale}/${encodeURIComponent(slug)}`;
    const cached = this.idCache.get(canonical) ?? this.idCache.get(mangaUrl);
    if (cached) return { id: cached, slug, locale };
    const res = await this.get(canonical);
    const $ = this.$(String(res.data));
    const id = $('#mangaChaptersSection').attr('data-manga-id')?.trim();
    if (!id) return null;
    this.idCache.set(canonical, id);
    return { id, slug, locale };
  }

  override async getMangaDetails(mangaUrl: string): Promise<Partial<Manga>> {
    const resolved = await this.resolveManga(mangaUrl);
    if (!resolved) return { url: mangaUrl, lang: this.lang };
    const res = await this.get(`/api/manga/${encodeURIComponent(resolved.id)}`, { headers: this.apiHeaders });
    const dto = (res.data as DataDto<MangaDto>).data;
    if (!dto) return { url: mangaUrl, lang: this.lang };
    return {
      ...this.toManga(dto),
      url: `/${dto.contentLocale || resolved.locale}/${encodeURIComponent(dto.publicSlug || resolved.slug)}`,
    };
  }

  override async getChapterList(mangaUrl: string): Promise<Chapter[]> {
    const resolved = await this.resolveManga(mangaUrl);
    if (!resolved) return [];
    const chapters: Chapter[] = [];
    let page = 1;
    while (true) {
      const params = new URLSearchParams({
        limit: String(PAGE_SIZE),
        page: String(page),
        sort: 'newest',
      });
      const res = await this.get(
        `/api/manga/${encodeURIComponent(resolved.id)}/chapters?${params.toString()}`,
        { headers: this.apiHeaders },
      );
      const data = res.data as ListDto<ChapterDto>;
      const items = data.data ?? [];
      for (const item of items) {
        const number = formatNumber(item.chapterNumber);
        const title = item.title?.trim();
        const label = resolved.locale === 'ar' ? 'الفصل' : 'Chapter';
        const created = item.createdAt ? Date.parse(item.createdAt) : NaN;
        chapters.push({
          name: title ? `${label} ${number}: ${title}` : `${label} ${number}`,
          url: `/${resolved.locale}/${encodeURIComponent(resolved.slug)}/${number}#${item.id}`,
          chapterNumber: typeof item.chapterNumber === 'number'
            ? item.chapterNumber
            : Number(item.chapterNumber ?? NaN),
          dateUpload: Number.isFinite(created) ? created : undefined,
        });
      }
      if (!data.pagination?.hasNext || items.length === 0) break;
      page += 1;
    }
    return chapters;
  }

  override async getPageList(chapterUrl: string): Promise<Page[]> {
    let id = '';
    const hashIndex = chapterUrl.indexOf('#');
    if (hashIndex >= 0) id = chapterUrl.slice(hashIndex + 1).trim();
    if (!id) {
      const url = chapterUrl.startsWith('http') ? chapterUrl : this.absUrl(chapterUrl.split('#')[0]);
      const res = await this.get(url);
      const $ = this.$(String(res.data));
      id = $('[data-chapter-id]').first().attr('data-chapter-id')?.trim() ?? '';
    }
    if (!id) return [];
    const res = await this.get(`/api/chapters/${encodeURIComponent(id)}/pages`, { headers: this.apiHeaders });
    const data = (res.data as DataDto<PageDto[]>).data ?? [];
    return data.map((page, index) => ({
      index,
      imageUrl: page.imageUrl ? this.absUrl(page.imageUrl) : '',
    })).filter(page => Boolean(page.imageUrl));
  }
}

export default KarhScansScraper;
