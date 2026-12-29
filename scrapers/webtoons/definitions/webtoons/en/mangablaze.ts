import { BaseScraper } from '../../../engine/base';
import type { Chapter, Manga, MangaStatus, Page, SearchResult } from '../../../engine/types';

export class MangaBlazeScraper extends BaseScraper {
  readonly name = 'MangaBlaze';
  readonly baseUrl = 'https://mangablaze.com';
  readonly lang = 'en';

  private async getMangaList(page: number, query = '', orderBy?: string): Promise<SearchResult> {
    const params: Record<string, string> = {};
    if (query.trim()) params.q = query.trim();
    if (orderBy) params.orderby = orderBy;
    const path = page > 1 ? `/manga/page/${page}/` : '/manga/';
    const res = await this.get(path, { params });
    const $ = this.$(res.data);
    const mangas: Manga[] = [];
    $('a.acard').each((_index, element) => {
      const $card = $(element);
      const href = $card.attr('href');
      const title = $card.find('.ac-t').first().text().trim();
      if (!href || !title) return;
      mangas.push({
        title,
        url: this.absUrl(href),
        thumbnailUrl: this.absUrl(($card.find('.ac-img img').first().attr('src') ?? '').split('?')[0]),
        lang: this.lang,
      });
    });
    return {
      mangas,
      hasNextPage: $('nav.pager a.next.page-numbers').length > 0,
    };
  }

  async getPopular(page = 1): Promise<SearchResult> {
    return this.getMangaList(page, '', 'popular');
  }

  async getLatest(page = 1): Promise<SearchResult> {
    return this.getMangaList(page);
  }

  async getSearch(query: string, page = 1): Promise<SearchResult> {
    return this.getMangaList(page, query);
  }

  private mapStatus(value: string): MangaStatus {
    switch (value.trim()) {
      case 'Ongoing': return 1;
      case 'Completed': return 0;
      case 'Hiatus':
      case 'On Hold': return 3;
      case 'Dropped':
      case 'Cancelled': return 2;
      default: return undefined;
    }
  }

  private parseRelativeDate(value: string): number | undefined {
    const match = /(\d+)\s*(mo|months?|years?|y|weeks?|w|days?|d|hours?|h|minutes?|m|seconds?|s)\s+ago/i.exec(value);
    if (!match) return undefined;
    const count = Number.parseInt(match[1], 10);
    const unit = match[2].toLowerCase();
    const date = new Date();
    if (unit === 'mo' || unit.startsWith('month')) date.setMonth(date.getMonth() - count);
    else if (unit === 'y' || unit.startsWith('year')) date.setFullYear(date.getFullYear() - count);
    else if (unit === 'w' || unit.startsWith('week')) date.setDate(date.getDate() - count * 7);
    else if (unit === 'd' || unit.startsWith('day')) date.setDate(date.getDate() - count);
    else if (unit === 'h' || unit.startsWith('hour')) date.setHours(date.getHours() - count);
    else if (unit === 'm' || unit.startsWith('minute')) date.setMinutes(date.getMinutes() - count);
    else date.setSeconds(date.getSeconds() - count);
    return date.getTime();
  }

  async getMangaDetails(mangaUrl: string): Promise<Partial<Manga>> {
    const url = this.absUrl(mangaUrl);
    const res = await this.get(url);
    const $ = this.$(res.data);
    const genres = $('.genres .genre').map((_index, element) => $(element).text().trim()).get().filter(Boolean);
    let statusText = '';
    $('.sir').each((_index, element) => {
      if ($(element).find('.l').first().text().trim().toLowerCase() === 'status') {
        statusText = $(element).find('.v').first().text().trim();
      }
    });
    const cover = $('.poster img').first().attr('src') ?? $('.poster').first().attr('data-zoom') ?? '';
    return {
      title: $('.htitle').first().text().trim(),
      url,
      thumbnailUrl: this.absUrl(cover.split('?')[0]),
      status: this.mapStatus(statusText),
      description: $('#syn').first().text().replace(/\s+/g, ' ').trim() || undefined,
      genre: genres.length > 0 ? Array.from(new Set(genres)).join(', ') : undefined,
      lang: this.lang,
    };
  }

  async getChapterList(mangaUrl: string): Promise<Chapter[]> {
    const url = this.absUrl(mangaUrl);
    const res = await this.get(url);
    const $ = this.$(res.data);
    const chapters: Chapter[] = [];
    $('a.crow').each((_index, element) => {
      const $row = $(element);
      const href = $row.attr('href');
      const name = $row.find('.ctitle').first().text().trim();
      if (!href || !name) return;
      const numberText = $row.find('.cnum').first().text().trim();
      const number = Number.parseFloat(numberText || name.replace(/^chapter\s*/i, ''));
      chapters.push({
        name,
        url: this.absUrl(href),
        chapterNumber: Number.isFinite(number) ? number : undefined,
        dateUpload: this.parseRelativeDate($row.find('.cdate').first().text()),
      });
    });
    return chapters;
  }

  async getPageList(chapterUrl: string): Promise<Page[]> {
    const url = this.absUrl(chapterUrl);
    const res = await this.get(url);
    const $ = this.$(res.data);
    const pages: Page[] = [];
    $('#pages .pg img').each((_index, element) => {
      const imageUrl = this.absUrl($(element).attr('data-src') ?? $(element).attr('src') ?? '');
      if (!imageUrl) return;
      pages.push({ index: pages.length, imageUrl });
    });
    return pages;
  }
}
