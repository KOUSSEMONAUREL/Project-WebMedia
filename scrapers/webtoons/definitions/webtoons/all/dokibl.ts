import { BaseScraper } from '../../../engine/base';
import type { Manga, Chapter, Page, SearchResult } from '../../../engine/types';

export class DokiblScraper extends BaseScraper {
  readonly name = 'DokiBL';
  readonly baseUrl = 'https://dokibl.com';
  readonly lang = 'en';

  private async getMangaList(page: number, params: Record<string, string>): Promise<SearchResult> {
    const search = new URLSearchParams();
    const merged = { ...params };
    if (page > 1) merged.page = String(page);
    Object.keys(merged).sort().forEach(key => {
      if (merged[key]) search.set(key, merged[key]);
    });
    const res = await this.get(`${this.baseUrl}/search?${search.toString().replace(/%2C/g, ',')}`);
    const $ = this.$(res.data);
    const mangas: Manga[] = [];
    $('.card').each((_: number, el: any) => {
      const card = $(el);
      const link = card.find('.card-title a').first();
      const href = link.attr('href') || '';
      const title = link.text().trim();
      const thumb = card.find('.card-cover img').first().attr('src') || '';
      if (!href || !title) return;
      mangas.push({ title, url: this.absUrl(href), thumbnailUrl: this.absUrl(thumb), lang: this.lang });
    });
    return { mangas, hasNextPage: $('.pager a[rel=next]').length > 0 };
  }

  async getPopular(page = 1): Promise<SearchResult> {
    return this.getMangaList(page, { sort: 'views_day' });
  }

  async getLatest(page = 1): Promise<SearchResult> {
    return this.getMangaList(page, { sort: 'latest' });
  }

  async getSearch(query: string, page = 1): Promise<SearchResult> {
    return this.getMangaList(page, { q: query });
  }

  async getMangaDetails(mangaUrl: string): Promise<Partial<Manga>> {
    const res = await this.get(mangaUrl);
    const $ = this.$(res.data);
    const table = new Map<string, string>();
    $('.meta-tbl tr').each((_: number, el: any) => {
      const th = $(el).find('th').text().trim();
      const td = $(el).find('td').text().trim();
      if (th) table.set(th, td);
    });
    const rawStatus = table.get('Status') || table.get('Status ') || '';
    const statusMap: Record<string, number> = { Ongoing: 1, Completed: 2, Tamat: 2, Hiatus: 3 };
    return {
      title: $('.info-top h1, .info-main h1').first().text().trim(),
      url: mangaUrl,
      thumbnailUrl: this.absUrl($('.info-cover img, .info-main img').first().attr('src') || ''),
      description: $('.desc').first().text().trim() || undefined,
      status: (statusMap[rawStatus] || 0) as Manga['status'],
      lang: this.lang,
    };
  }

  async getChapterList(mangaUrl: string): Promise<Chapter[]> {
    const res = await this.get(mangaUrl);
    const $ = this.$(res.data);
    const chapters: Chapter[] = [];
    $('.ch-list > li > a').each((_: number, el: any) => {
      const a = $(el);
      const name = a.find('.ch-name').text().trim() || a.attr('title') || '';
      const href = a.attr('href') || '';
      if (name && href) chapters.push({ name, url: this.absUrl(href) });
    });
    return chapters;
  }

  async getPageList(chapterUrl: string): Promise<Page[]> {
    const res = await this.get(chapterUrl);
    const $ = this.$(res.data);
    return $('.page-chapter img').toArray().map((el, index) => ({
      index,
      imageUrl: this.absUrl($(el).attr('src') || ''),
    }));
  }
}
