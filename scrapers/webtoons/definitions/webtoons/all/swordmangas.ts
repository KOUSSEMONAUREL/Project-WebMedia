import { BaseScraper } from '../../../engine/base';
import { extractNextJsRsc, isJsonObject, type Json } from '../../../engine/nextjs';
import type { Chapter, Manga, MangaStatus, Page, SearchResult } from '../../../engine/types';

interface SeriesDto {
  slug: string;
  title: string;
  title_en?: string;
  cover?: string;
  type?: string;
  status?: string;
  synopsis?: string;
  synopsis_en?: string;
  genres?: string[];
}

interface ChapterDto {
  number: number;
  title: string;
  date?: string;
  is_paid_chapter?: boolean;
  can_read?: boolean;
}

export class SwordMangasScraper extends BaseScraper {
  readonly name = 'SwordMangas';
  readonly baseUrl = 'https://swordmangas.com';
  readonly lang = 'es';

  private readonly langPath = 'esp';

  private extractStream(html: string): string {
    const $ = this.$(html);
    const chunks: string[] = [];
    $('script:not([src])').each((_, element) => {
      const data = $(element).text();
      if (!data.includes('self.__next_f.push')) return;
      const match = /self\.__next_f\.push\(\s*(\[.*])\s*\)\s*;?\s*$/s.exec(data);
      if (!match?.[1]) return;
      try {
        const parsed = JSON.parse(match[1]) as Json;
        if (Array.isArray(parsed) && parsed[0] === 1 && typeof parsed[1] === 'string') {
          chunks.push(parsed[1]);
        }
      } catch {
        // Ignore malformed chunks.
      }
    });
    return chunks.join('');
  }

  private parseSeries(series: SeriesDto, slugFallback?: string): Manga {
    const genres = [series.type, ...(series.genres ?? [])].filter((value): value is string => Boolean(value));
    const rawStatus = (series.status ?? '').toLowerCase();
    let status: MangaStatus;
    if (rawStatus.includes('emisi')) status = 1;
    else if (rawStatus.includes('final') || rawStatus.includes('complet')) status = 0;
    else if (rawStatus.includes('paus')) status = 3;
    else if (rawStatus.includes('cancel')) status = 2;
    const slug = series.slug || slugFallback || '';
    return {
      title: series.title,
      url: this.mangaUrl(slug),
      thumbnailUrl: series.cover ?? '',
      lang: this.lang,
      genre: genres.join(', ') || undefined,
      description: series.synopsis,
      status,
    };
  }

  private mangaUrl(slug: string): string {
    return `${this.baseUrl}/${this.langPath}/series/${slug}`;
  }

  private slugFromUrl(mangaUrl: string): string {
    const segments = new URL(mangaUrl, `${this.baseUrl}/`).pathname.split('/').filter(Boolean);
    const section = segments.findIndex(segment => segment === 'series' || segment === 'read');
    if (section >= 0 && segments[section + 1]) return segments[section + 1];
    return segments.pop() ?? '';
  }

  private async getLibraryPage(page: number): Promise<SearchResult> {
    const url = new URL(`${this.baseUrl}/${this.langPath}/library`);
    url.searchParams.set('sort', 'popular');
    url.searchParams.set('page', String(page));
    const response = await this.get(url.toString());
    const $ = this.$(String(response.data));
    const mangas: Manga[] = [];
    $("a[href*='/series/']:has(img[alt])").each((_, element) => {
      const card = $(element);
      const image = card.find('img').first();
      const title = image.attr('alt')?.trim();
      const href = card.attr('href');
      if (!title || !href) return;
      const slug = this.slugFromUrl(href);
      if (!slug) return;
      let thumbnailUrl = '';
      const rawSrc = image.attr('src');
      if (rawSrc) {
        const resolved = new URL(this.absUrl(rawSrc));
        thumbnailUrl = resolved.searchParams.get('url') ?? resolved.toString();
      }
      mangas.push({
        title,
        url: this.mangaUrl(slug),
        thumbnailUrl,
        lang: this.lang,
      });
    });
    return {
      mangas,
      hasNextPage: $(`a[href*='page=${page + 1}']`).length > 0,
    };
  }

  async getPopular(page = 1): Promise<SearchResult> {
    return this.getLibraryPage(page);
  }

  async getLatest(page = 1): Promise<SearchResult> {
    const response = await this.get(`${this.baseUrl}/${this.langPath}?page=${page}`);
    const latest = extractNextJsRsc(this.extractStream(String(response.data)), value =>
      isJsonObject(value) &&
      Array.isArray(value.items) &&
      typeof value.currentPage === 'number' &&
      typeof value.totalPages === 'number',
    );
    if (!isJsonObject(latest) || !Array.isArray(latest.items)) {
      return { mangas: [], hasNextPage: false };
    }
    const mangas: Manga[] = [];
    for (const item of latest.items) {
      if (!isJsonObject(item) || typeof item.slug !== 'string' || typeof item.title !== 'string') continue;
      mangas.push(this.parseSeries(item as unknown as SeriesDto));
    }
    const currentPage = typeof latest.currentPage === 'number' ? latest.currentPage : page;
    const totalPages = typeof latest.totalPages === 'number' ? latest.totalPages : page;
    return { mangas, hasNextPage: currentPage < totalPages };
  }

  async getSearch(query: string, page = 1): Promise<SearchResult> {
    const needle = query.trim().toLowerCase();
    if (!needle) return this.getPopular(page);
    const mangas: Manga[] = [];
    let libraryPage = 1;
    do {
      const result = await this.getLibraryPage(libraryPage++);
      mangas.push(...result.mangas);
      if (!result.hasNextPage) break;
    } while (true);
    return {
      mangas: mangas.filter(manga => manga.title.toLowerCase().includes(needle)),
      hasNextPage: false,
    };
  }

  private async getSeriesPage(slug: string): Promise<{ serie: SeriesDto; sortedChapters: ChapterDto[] } | null> {
    const response = await this.get(this.mangaUrl(slug));
    const seriesPage = extractNextJsRsc(this.extractStream(String(response.data)), value =>
      isJsonObject(value) && isJsonObject(value.serie) && Array.isArray(value.sortedChapters),
    );
    if (!isJsonObject(seriesPage) || !isJsonObject(seriesPage.serie) || !Array.isArray(seriesPage.sortedChapters)) {
      return null;
    }
    return {
      serie: seriesPage.serie as unknown as SeriesDto,
      sortedChapters: seriesPage.sortedChapters as unknown as ChapterDto[],
    };
  }

  async getMangaDetails(mangaUrl: string): Promise<Partial<Manga>> {
    const slug = this.slugFromUrl(mangaUrl);
    if (!slug) return {};
    const seriesPage = await this.getSeriesPage(slug);
    if (!seriesPage) return {};
    return this.parseSeries(seriesPage.serie, slug);
  }

  async getChapterList(mangaUrl: string): Promise<Chapter[]> {
    const slug = this.slugFromUrl(mangaUrl);
    if (!slug) return [];
    const seriesPage = await this.getSeriesPage(slug);
    if (!seriesPage) return [];
    return seriesPage.sortedChapters.map(chapter => {
      const number = Number(chapter.number);
      const numberString = String(chapter.number).replace(/\.0$/, '');
      const result: Chapter = {
        name: chapter.is_paid_chapter && !chapter.can_read ? `🔒 ${chapter.title}` : chapter.title,
        url: `${this.baseUrl}/${this.langPath}/read/${slug}/${numberString}`,
        chapterNumber: Number.isFinite(number) ? number : undefined,
      };
      const date = chapter.date ? Date.parse(chapter.date) : NaN;
      if (Number.isFinite(date)) result.dateUpload = date;
      return result;
    });
  }

  async getPageList(chapterUrl: string): Promise<Page[]> {
    const response = await this.get(chapterUrl);
    const reader = extractNextJsRsc(this.extractStream(String(response.data)), value =>
      isJsonObject(value) && isJsonObject(value.initialChapterData),
    );
    if (!isJsonObject(reader) || !isJsonObject(reader.initialChapterData)) return [];
    const urls = reader.initialChapterData[this.langPath.toUpperCase()];
    if (!Array.isArray(urls)) return [];
    const pages: Page[] = [];
    for (const url of urls) {
      if (typeof url !== 'string' || !url) continue;
      pages.push({ imageUrl: url, index: pages.length });
    }
    return pages;
  }
}

export default SwordMangasScraper;
