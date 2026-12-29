import { BaseScraper } from '../../../engine/base';
import type { Chapter, Manga, MangaStatus, Page, SearchResult } from '../../../engine/types';

export class UnderDogsScansScraper extends BaseScraper {
  readonly name = 'UnderDogs Scans';
  readonly baseUrl = 'https://underdogsscan.com';
  readonly lang = 'en';

  private async getMangaList(page: number, query: string, sort?: string): Promise<SearchResult> {
    const params: Record<string, string> = { page: String(page) };
    if (query.trim()) params.q = query.trim();
    if (sort) params.sort = sort;
    const res = await this.get('/search', { params });
    const $ = this.$(res.data);
    const mangas: Manga[] = [];
    $('.card-series:not(:has(.type-badge--novel))').each((_index, element) => {
      const $card = $(element);
      const href = $card.attr('href');
      const title = $card.find('.card-title').first().text().trim();
      if (!href || !title) return;
      mangas.push({
        title,
        url: this.absUrl(href),
        thumbnailUrl: this.absUrl(($card.find('img').first().attr('src') ?? '').split('?')[0]),
        lang: this.lang,
      });
    });
    return {
      mangas,
      hasNextPage: $('a.search-page-btn[aria-label="Next page"]').length > 0,
    };
  }

  async getPopular(page = 1): Promise<SearchResult> {
    return this.getMangaList(page, '', 'rating_desc');
  }

  async getLatest(page = 1): Promise<SearchResult> {
    return this.getMangaList(page, '');
  }

  async getSearch(query: string, page = 1): Promise<SearchResult> {
    return this.getMangaList(page, query);
  }

  private mapStatus(value: string): MangaStatus {
    switch (value.trim()) {
      case 'Ongoing': return 1;
      case 'Completed': return 0;
      case 'Hiatus': return 3;
      case 'Dropped': return 2;
      default: return undefined;
    }
  }

  private parseDate(facts: string): number | undefined {
    const match = /(\d+)(mo|[mhdwy]) ago/.exec(facts);
    if (!match) return undefined;
    const count = Number.parseInt(match[1], 10);
    const unit = match[2];
    const now = new Date();
    if (unit === 'mo') now.setMonth(now.getMonth() - count);
    else if (unit === 'm') now.setMinutes(now.getMinutes() - count);
    else if (unit === 'h') now.setHours(now.getHours() - count);
    else if (unit === 'd') now.setDate(now.getDate() - count);
    else if (unit === 'w') now.setDate(now.getDate() - count * 7);
    else now.setFullYear(now.getFullYear() - count);
    return now.getTime();
  }

  async getMangaDetails(mangaUrl: string): Promise<Partial<Manga>> {
    const url = this.absUrl(mangaUrl);
    const res = await this.get(url);
    const $ = this.$(res.data);
    const type = $('.shero-type').first().text().trim();
    const genres = $('.shero-genre').map((_index, element) => $(element).text().trim()).get().filter(Boolean);
    if (type) genres.unshift(type);
    const statusText = $('.shero-status').first().text().trim();
    return {
      title: $('.shero-title').first().text().trim(),
      url,
      thumbnailUrl: this.absUrl(($('.shero-cover img').first().attr('src') ?? '').split('?')[0]),
      author: ($('.shero-author > span').first().text().trim().replace(/ ,/g, ',') || undefined),
      status: this.mapStatus(statusText),
      description: $('#synopsis').first().text().replace(/\s+/g, ' ').trim() || undefined,
      genre: genres.length > 0 ? Array.from(new Set(genres)).join(', ') : undefined,
      lang: this.lang,
    };
  }

  async getChapterList(mangaUrl: string): Promise<Chapter[]> {
    const url = this.absUrl(mangaUrl);
    const res = await this.get(url);
    const $ = this.$(res.data);
    const chapters: Chapter[] = [];
    $('.sch-row').each((_index, element) => {
      const $row = $(element);
      const href = $row.attr('href');
      const name = $row.find('.sch-title').first().text().trim();
      if (!href || !name) return;
      const numberText = href.split('/').filter(Boolean).pop() ?? '';
      const number = Number.parseFloat(numberText);
      const facts = $row.find('.sch-meta').first().text().replace(/\s+/g, ' ').trim();
      chapters.push({
        name,
        url: this.absUrl(href),
        chapterNumber: Number.isFinite(number) ? number : undefined,
        dateUpload: this.parseDate(facts),
      });
    });
    return chapters;
  }

  async getPageList(chapterUrl: string): Promise<Page[]> {
    const res = await this.get(this.absUrl(chapterUrl));
    const $ = this.$(res.data);
    return $('.reader-page > img').map((index, element) => ({
      index,
      imageUrl: this.absUrl($(element).attr('data-src') ?? $(element).attr('src') ?? ''),
    })).get();
  }
}
