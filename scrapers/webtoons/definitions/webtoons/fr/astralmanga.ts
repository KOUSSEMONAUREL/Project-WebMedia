import { BaseScraper } from '../../../engine/base';
import { extractNextJsHtml, isJsonObject, type Json } from '../../../engine/nextjs';
import type { Chapter, Manga, MangaStatus, Page, SearchResult } from '../../../engine/types';

const PAGE_SIZE = 12;
const CDN_HOST = 'https://cdn.astral-manga.fr';

interface ImageLink {
  link?: string | null;
}

interface CoverDto {
  image?: ImageLink | null;
}

interface NameDto {
  name?: string | null;
}

interface MangaListDto {
  urlId: string;
  title: string;
  cover?: CoverDto | null;
}

interface CatalogDto {
  mangas?: MangaListDto[];
  total?: number;
}

interface ChapterDto {
  id: string;
  name?: string | null;
  orderId: number;
  publishDate?: string | null;
}

interface TeamDto {
  name?: string | null;
}

interface DetailsDto extends MangaListDto {
  artists?: NameDto[];
  authors?: NameDto[];
  status?: string | null;
  type?: string | null;
  description?: string | null;
  genres?: NameDto[];
  teams?: TeamDto[];
  chapters?: ChapterDto[];
}

interface PageDto {
  link: string;
  orderId?: number;
}

interface ChapterPageDto {
  images?: PageDto[];
}

function toCdnUrl(link: string | null | undefined): string {
  if (!link) return '';
  if (link.startsWith('s3:')) return `${CDN_HOST}/${link.slice(3).replace(/^\/+/, '')}`;
  if (link.startsWith('/')) return `${CDN_HOST}${link}`;
  return link;
}

function toStatus(status: string | null | undefined): MangaStatus {
  switch (status) {
    case 'ON_GOING': return 1;
    case 'COMPLETED': return 0;
    case 'PAUSED': return 3;
    case 'ABORTED': return 2;
    default: return undefined;
  }
}

function joinNames(items: NameDto[] | undefined): string | undefined {
  const value = (items ?? []).map(item => item.name?.trim()).filter(Boolean).join(', ');
  return value || undefined;
}

export class AstralMangaScraper extends BaseScraper {
  readonly name = 'Astral-Manga';
  readonly baseUrl = 'https://astral-manga.fr';
  readonly lang = 'fr';

  private readonly detailCache = new Map<string, DetailsDto>();

  private toManga(item: MangaListDto): Manga {
    return {
      title: item.title,
      url: `/manga/${item.urlId}`,
      thumbnailUrl: toCdnUrl(item.cover?.image?.link),
      lang: this.lang,
    };
  }

  private async fetchCatalog(params: URLSearchParams): Promise<SearchResult> {
    const res = await this.get(`/api/mangas?${params.toString()}`, {
      headers: { Accept: 'application/json', 'X-Requested-With': 'XMLHttpRequest' },
    });
    const data = res.data as CatalogDto;
    const items = data.mangas ?? [];
    const page = Number(params.get('page') ?? '1');
    const total = data.total ?? 0;
    return {
      mangas: items.map(item => this.toManga(item)),
      hasNextPage: items.length > 0 && page * PAGE_SIZE < total,
    };
  }

  override async getPopular(page = 1): Promise<SearchResult> {
    return this.fetchCatalog(new URLSearchParams({
      page: String(page),
      pageSize: String(PAGE_SIZE),
      sortBy: 'note',
      sortOrder: 'desc',
    }));
  }

  override async getLatest(): Promise<SearchResult> {
    const res = await this.get('/');
    const $ = this.$(String(res.data));
    const mangas: Manga[] = [];
    const seen = new Set<string>();
    $('h2:contains("Dernières sorties") + div > div').each((_, card) => {
      const $card = $(card);
      const link = $card.find('a[href^="/manga/"]:not(:has(img))').first();
      const href = link.attr('href') ?? '';
      const title = link.text().trim();
      const img = $card.find('img').first();
      const thumb = img.attr('src') ?? img.attr('data-src') ?? '';
      if (!href || !title || seen.has(href)) return;
      seen.add(href);
      mangas.push({
        title,
        url: href,
        thumbnailUrl: this.absUrl(thumb),
        lang: this.lang,
      });
    });
    return { mangas, hasNextPage: false };
  }

  override async getSearch(query: string, page = 1): Promise<SearchResult> {
    const params = new URLSearchParams({
      page: String(page),
      pageSize: String(PAGE_SIZE),
    });
    if (query.trim()) params.set('query', query.trim());
    return this.fetchCatalog(params);
  }

  private urlIdFromUrl(mangaUrl: string): string {
    try {
      const path = mangaUrl.startsWith('http') ? new URL(mangaUrl).pathname : mangaUrl;
      const parts = path.split('/').filter(Boolean);
      return parts[parts.length - 1] ?? '';
    } catch {
      return mangaUrl.split('/').filter(Boolean).pop() ?? '';
    }
  }

  private async fetchDetails(mangaUrl: string): Promise<DetailsDto | null> {
    const id = this.urlIdFromUrl(mangaUrl);
    if (!id) return null;
    const key = `/manga/${id}`;
    const cached = this.detailCache.get(key);
    if (cached) return cached;
    const res = await this.get(key);
    const payload = extractNextJsHtml(String(res.data), (value: Json) =>
      isJsonObject(value) &&
      typeof value.urlId === 'string' &&
      typeof value.title === 'string' &&
      Array.isArray(value.chapters),
    );
    if (!payload || !isJsonObject(payload) || !Array.isArray(payload.chapters)) return null;
    const details = payload as unknown as DetailsDto;
    this.detailCache.set(key, details);
    return details;
  }

  override async getMangaDetails(mangaUrl: string): Promise<Partial<Manga>> {
    const details = await this.fetchDetails(mangaUrl);
    if (!details) return { url: mangaUrl, lang: this.lang };
    const type = details.type ? details.type.charAt(0) + details.type.slice(1).toLowerCase() : '';
    const genres = (details.genres ?? []).map(item => item.name).filter(Boolean) as string[];
    const description = details.description?.trim() || undefined;
    return {
      title: details.title,
      url: `/manga/${details.urlId}`,
      thumbnailUrl: toCdnUrl(details.cover?.image?.link),
      author: joinNames(details.authors),
      artist: joinNames(details.artists),
      description,
      genre: [type, ...genres].filter(Boolean).join(', ') || undefined,
      status: toStatus(details.status),
      lang: this.lang,
    };
  }

  override async getChapterList(mangaUrl: string): Promise<Chapter[]> {
    const details = await this.fetchDetails(mangaUrl);
    if (!details) return [];
    const teams = (details.teams ?? []).map(team => team.name?.trim()).filter(Boolean).join(', ') || undefined;
    return (details.chapters ?? []).map(item => {
      const number = Number.isFinite(item.orderId) ? String(item.orderId) : '';
      const base = `Chapitre ${number}`;
      const name = item.name?.trim() ? `${base} - ${item.name.trim()}` : base;
      const dateUpload = item.publishDate ? Date.parse(item.publishDate) : NaN;
      return {
        name,
        url: `/manga/${details.urlId}/chapter/${item.id}`,
        chapterNumber: Number.isFinite(item.orderId) ? item.orderId : undefined,
        scanlator: teams,
        dateUpload: Number.isFinite(dateUpload) ? dateUpload : undefined,
      };
    });
  }

  override async getPageList(chapterUrl: string): Promise<Page[]> {
    const url = chapterUrl.startsWith('http') ? chapterUrl : this.absUrl(chapterUrl);
    const res = await this.get(url);
    const payload = extractNextJsHtml(String(res.data), (value: Json) => {
      if (!isJsonObject(value) || !Array.isArray(value.images)) return false;
      const first = value.images[0];
      return isJsonObject(first) && typeof first.link === 'string' && typeof first.orderId === 'number';
    });
    if (!payload || !isJsonObject(payload) || !Array.isArray(payload.images)) return [];
    const list = (payload.images as unknown[]).filter((item): item is PageDto =>
      typeof item === 'object' && item !== null && typeof (item as PageDto).link === 'string',
    );
    return list
      .slice()
      .sort((a, b) => (a.orderId ?? 0) - (b.orderId ?? 0))
      .map((item, index) => ({ index, imageUrl: toCdnUrl(item.link) }))
      .filter(page => Boolean(page.imageUrl));
  }
}

export default AstralMangaScraper;
