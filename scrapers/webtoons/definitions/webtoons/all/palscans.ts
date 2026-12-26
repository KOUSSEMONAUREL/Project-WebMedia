import { BaseScraper } from '../../../engine/base';
import { extractNextJsHtml, isJsonObject, type Json } from '../../../engine/nextjs';
import type { Chapter, Manga, MangaStatus, Page, SearchResult } from '../../../engine/types';

interface ChapterDto {
  number: number;
  title?: string | null;
  publishedAt?: string | null;
  canRead?: boolean;
  groups?: { name?: string | null }[];
}

interface ChapterListDto {
  language?: string;
  seriesSlug?: string;
  chapters?: ChapterDto[];
}

interface PageDto {
  url: string;
}

interface ReaderDto {
  chapter?: unknown;
  pages?: PageDto[];
}

function formatNumber(value: number): string {
  return Number.isFinite(value) ? String(value).replace(/\.0+$/, '') : '';
}

function toStatus(value: string | undefined): MangaStatus {
  switch (value) {
    case 'Ongoing': return 1;
    case 'Completed': return 0;
    case 'Hiatus': return 3;
    case 'Cancelled':
    case 'Dropped': return 2;
    default: return undefined;
  }
}

export class PalscansScraper extends BaseScraper {
  readonly name = 'PALScans';
  readonly baseUrl = 'https://palscans.org';
  readonly lang = 'en';

  private readonly pageCache = new Map<string, string>();

  private slugFromUrl(mangaUrl: string): string {
    try {
      const path = mangaUrl.startsWith('http') ? new URL(mangaUrl).pathname : mangaUrl;
      const parts = path.split('/').filter(Boolean);
      return decodeURIComponent(parts[1] ?? parts[0] ?? '');
    } catch {
      return '';
    }
  }

  private parseList(html: string, page: number): SearchResult {
    const $ = this.$(html);
    const mangas: Manga[] = [];
    $('main article').each((_, card) => {
      const $card = $(card);
      const link = $card.find('div > a[href^="/series/"]').first();
      const href = link.attr('href') ?? '';
      const title = link.text().trim();
      const img = $card.find('img[src^="http"]').first();
      const slug = this.slugFromUrl(href);
      if (!slug || !title) return;
      mangas.push({
        title,
        url: `/${slug}`,
        thumbnailUrl: img.attr('src') ?? '',
        lang: this.lang,
      });
    });
    const hasNextPage = $('main a[href*="page="]').filter((_, el) => {
      const href = $(el).attr('href') ?? '';
      return href.includes(`page=${page + 1}`);
    }).length > 0;
    return { mangas, hasNextPage };
  }

  override async getPopular(page = 1): Promise<SearchResult> {
    const res = await this.get(`/browse?sort=popular&page=${page}`);
    return this.parseList(String(res.data), page);
  }

  override async getLatest(page = 1): Promise<SearchResult> {
    const res = await this.get(`/browse?sort=latest&page=${page}`);
    return this.parseList(String(res.data), page);
  }

  override async getSearch(query: string, page = 1): Promise<SearchResult> {
    const res = await this.get(`/search?q=${encodeURIComponent(query.trim())}&page=${page}`);
    return this.parseList(String(res.data), page);
  }

  private seriesUrl(slug: string): string {
    return `/series/${encodeURIComponent(slug)}?lang=${this.lang}`;
  }

  private async fetchSeriesPage(slug: string): Promise<string> {
    const url = this.seriesUrl(slug);
    const cached = this.pageCache.get(url);
    if (cached) return cached;
    const res = await this.get(url);
    const html = String(res.data);
    this.pageCache.set(url, html);
    return html;
  }

  private parseDetails(html: string, slug: string): Partial<Manga> {
    const $ = this.$(html);
    const badges: string[] = [];
    $('h1 + div > span').each((_, el) => {
      const text = $(el).text().trim();
      if (text) badges.push(text);
    });
    const fact = (label: string): string | undefined => {
      let value = '';
      $('dt').each((_, el) => {
        if ($(el).text().trim().toLowerCase() !== label.toLowerCase()) return;
        value = $(el).next('dd').text().trim();
        return false;
      });
      return value || undefined;
    };
    let description = '';
    $('main section p').each((_, el) => {
      if ($(el).next('dialog').length === 0) return;
      description = $(el).text().trim();
      return false;
    });
    if (!description) {
      description = ($('meta[name="description"]').attr('content') ?? '').trim();
    }
    const art = $('aside img[src^="http"]').first().attr('src') ?? '';
    const type = badges[0];
    return {
      title: $('h1').first().text().trim(),
      url: `/${slug}`,
      thumbnailUrl: art,
      author: fact('Author'),
      artist: fact('Artist'),
      description: description || undefined,
      genre: type || undefined,
      status: toStatus(badges[1]),
      lang: this.lang,
    };
  }

  override async getMangaDetails(mangaUrl: string): Promise<Partial<Manga>> {
    const slug = this.slugFromUrl(mangaUrl);
    if (!slug) return { url: mangaUrl, lang: this.lang };
    const html = await this.fetchSeriesPage(slug);
    return this.parseDetails(html, slug);
  }

  override async getChapterList(mangaUrl: string): Promise<Chapter[]> {
    const slug = this.slugFromUrl(mangaUrl);
    if (!slug) return [];
    const html = await this.fetchSeriesPage(slug);
    const payload = extractNextJsHtml(html, (value: Json) =>
      isJsonObject(value) &&
      typeof value.seriesSlug === 'string' &&
      Array.isArray(value.chapters),
    );
    if (!payload || !isJsonObject(payload) || !Array.isArray(payload.chapters)) return [];
    const dto = payload as unknown as ChapterListDto;
    if (dto.language && dto.language !== this.lang) return [];
    const chapters: Chapter[] = [];
    for (const item of dto.chapters ?? []) {
      if (item.canRead === false) continue;
      const number = formatNumber(item.number);
      if (!number) continue;
      const base = `Chapter ${number}`;
      const name = item.title?.trim() ? `${base}: ${item.title.trim()}` : base;
      const published = item.publishedAt ? Date.parse(item.publishedAt) : NaN;
      const scanlator = (item.groups ?? []).map(group => group.name?.trim()).filter(Boolean).join(', ') || undefined;
      chapters.push({
        name,
        url: `/series/${encodeURIComponent(slug)}/chapter-${number}?lang=${this.lang}`,
        chapterNumber: Number.isFinite(item.number) ? item.number : undefined,
        scanlator,
        dateUpload: Number.isFinite(published) ? published : undefined,
      });
    }
    return chapters;
  }

  override async getPageList(chapterUrl: string): Promise<Page[]> {
    let url = chapterUrl.startsWith('http') ? chapterUrl : this.absUrl(chapterUrl);
    if (!url.includes('lang=')) url += `${url.includes('?') ? '&' : '?'}lang=${this.lang}`;
    const res = await this.get(url);
    const payload = extractNextJsHtml(String(res.data), (value: Json) =>
      isJsonObject(value) && isJsonObject(value.chapter) && Array.isArray(value.pages),
    );
    if (!payload || !isJsonObject(payload) || !Array.isArray(payload.pages)) return [];
    const dto = payload as unknown as ReaderDto;
    return (dto.pages ?? [])
      .filter((page): page is PageDto => typeof page?.url === 'string' && page.url.length > 0)
      .map((page, index) => ({ index, imageUrl: this.absUrl(page.url) }));
  }
}

export default PalscansScraper;
