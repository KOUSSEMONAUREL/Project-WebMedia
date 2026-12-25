import { BaseScraper } from '../../../engine/base';
import type { Manga, Chapter, Page, SearchResult } from '../../../engine/types';

/**
 * Transcompilation of keiyoushi `en/novatoon` (Novatoon.kt).
 * WordPress manga theme: catalogue at `/manga/?order=popular|update`, series
 * pages at `/manga/<slug>/`, chapters at `/<slug>-chapter-N/`. All readable
 * over plain HTTP — no Cloudflare challenge on the catalogue/series contract.
 */
export class NovatoonScraper extends BaseScraper {
  readonly name = 'Novatoon';
  readonly baseUrl = 'https://novatoon.com';
  readonly lang = 'en';

  private listUrl(page: number, order: string, query?: string): string {
    const url = new URL(`${this.baseUrl}/manga/`);
    url.searchParams.set('order', order);
    if (query?.trim()) url.searchParams.set('s', query.trim());
    if (page > 1) url.searchParams.set('page', String(page));
    return url.toString();
  }

  async getPopular(page = 1): Promise<SearchResult> {
    return this.fetchList(this.listUrl(page, 'popular'));
  }

  async getLatest(page = 1): Promise<SearchResult> {
    return this.fetchList(this.listUrl(page, 'update'));
  }

  async getSearch(query: string, page = 1): Promise<SearchResult> {
    return this.fetchList(this.listUrl(page, 'popular', query));
  }

  private async fetchList(url: string): Promise<SearchResult> {
    const res = await this.get(url);
    const $ = this.$(res.data);
    const mangas: Manga[] = [];
    $('div.bsx').each((_i, el) => {
      const $el = $(el);
      const $a = $el.children('a').first();
      const href = $a.attr('href');
      const title = $a.attr('title') ?? $el.find('.tt').first().text().trim();
      if (!href || !title) return;
      const $img = $el.find('img.ts-post-image').first();
      const cover = $img.attr('src') ?? '';
      mangas.push({
        title,
        url: this.stripDomain(href),
        thumbnailUrl: cover,
        lang: this.lang,
      });
    });
    return { mangas, hasNextPage: mangas.length > 0 };
  }

  async getMangaDetails(mangaUrl: string): Promise<Partial<Manga>> {
    const res = await this.get(mangaUrl);
    const $ = this.$(res.data);
    const title = $('h1.entry-title[itemprop="name"]').first().text().trim();
    let thumbnailUrl = '';
    $('img').each((_i, el) => {
      const $img = $(el);
      const src = $img.attr('src') ?? '';
      const w = Number($img.attr('width') ?? '0');
      const h = Number($img.attr('height') ?? '0');
      if (src.includes('/wp-content/uploads/') && w >= 300 && h >= 300 && !thumbnailUrl) {
        thumbnailUrl = src;
      }
    });
    const description = $('div.entry-content.entry-content-single[itemprop="description"]')
      .first()
      .text()
      .trim();
    return {
      title,
      url: this.stripDomain(mangaUrl),
      thumbnailUrl,
      description: description || undefined,
    };
  }

  async getChapterList(mangaUrl: string): Promise<Chapter[]> {
    const res = await this.get(mangaUrl);
    const $ = this.$(res.data);
    const chapters: Chapter[] = [];
    const seen = new Set<string>();
    $('a[href]').each((_i, el) => {
      const href = $(el).attr('href');
      if (!href || seen.has(href)) return;
      const match = href.match(/-chapter-([\d.]+)\/?$/);
      if (!match) return;
      seen.add(href);
      const number = Number.parseFloat(match[1]);
      const text = $(el).text().trim().replace(/\s+/g, ' ');
      const name = /Chapter/i.test(text) ? text : `Chapter ${match[1]}`;
      chapters.push({
        name,
        url: this.stripDomain(href),
        chapterNumber: Number.isFinite(number) ? number : undefined,
      });
    });
    chapters.sort((a, b) => (a.chapterNumber ?? 0) - (b.chapterNumber ?? 0));
    return chapters;
  }

  async getPageList(chapterUrl: string): Promise<Page[]> {
    const res = await this.get(chapterUrl);
    const $ = this.$(res.data);
    const pages: Page[] = [];
    $('img[src*="/wp-content/uploads/manga/"]').each((i, el) => {
      const src = $(el).attr('src');
      if (src) pages.push({ index: i, imageUrl: src });
    });
    return pages;
  }

  private stripDomain(href: string): string {
    try {
      const url = new URL(href, this.baseUrl);
      return url.pathname + url.search;
    } catch {
      return href;
    }
  }
}

export default NovatoonScraper;
