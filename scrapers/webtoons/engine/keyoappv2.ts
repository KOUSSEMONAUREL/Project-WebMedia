import type { CheerioAPI } from 'cheerio';
import { BaseScraper } from './base';
import type { Manga, Chapter, Page, SearchResult } from './types';

export abstract class KeyoappV2Scraper extends BaseScraper {
  override readonly name: string;
  override readonly baseUrl: string;
  override readonly lang: string;

  protected showPaidChapters = false;

  constructor(name: string, baseUrl: string, lang: string) {
    super();
    this.name = name;
    this.baseUrl = baseUrl.replace(/\/$/, '');
    this.lang = lang;
  }

  // ============================== Popular ==============================

  async getPopular(page = 1): Promise<SearchResult> {
    return this.fetchMangaListPage(page, { sort: 'popular' });
  }

  // =============================== Search ==============================

  async getSearch(query: string, page = 1): Promise<SearchResult> {
    return this.fetchMangaListPage(page, { query });
  }

  private async fetchMangaListPage(
    page: number,
    options: { query?: string; sort?: string },
  ): Promise<SearchResult> {
    const url = new URL(`${this.baseUrl}/`);
    url.searchParams.set('_ajax', 'search');
    if (options.query) url.searchParams.set('q', options.query);
    if (options.sort) url.searchParams.set('sort', options.sort);
    url.searchParams.set('offset', String((page - 1) * 20));

    const res = await this.get(url.toString());
    const body = res.data as { html?: string; has_more?: boolean };
    const $ = this.$(body.html ?? '');
    const mangas = $('a.group[href]').toArray()
      .filter(el => !this.isNovel($, $(el)))
      .map(el => this.mangaFromElement($(el)));
    return { mangas, hasNextPage: body.has_more === true };
  }

  // =============================== Latest ==============================

  async getLatest(page = 1): Promise<SearchResult> {
    const url = `${this.baseUrl}/?_ajax=recent-chapters&page=${page}`;
    const res = await this.get(url);
    const $ = this.$(res.data as string);
    const mangas: Manga[] = [];
    $('article.ru-card').each((_i, el) => {
      const $el = $(el);
      const link = $el.find('h2.ru-title > a').first();
      const href = link.attr('href');
      if (!href) return;
      const thumbnailUrl = $el.find('img.ru-cover-img').first().attr('data-src') || '';
      mangas.push({
        title: link.text().trim(),
        url: this.absUrl(href),
        thumbnailUrl: this.absUrl(thumbnailUrl),
        lang: this.lang,
      });
    });
    const hasNextPage = $('button[aria-label="Next recently updated page"]:not([disabled])').length > 0;
    return { mangas, hasNextPage };
  }

  // ============================== Details ==============================

  async getMangaDetails(mangaUrl: string): Promise<Partial<Manga>> {
    const res = await this.get(mangaUrl);
    const $ = this.$(res.data as string);

    const title = $('h1').first().text().trim();
    const description = $('#series-desc').text().trim() || undefined;
    const thumbnailUrl = $('meta[property="og:image"]').attr('content') || '';
    const genre = $('a[href*="?browse&tag"]').toArray()
      .map(el => $(el).text().trim())
      .filter(Boolean)
      .join(', ') || undefined;

    const meta = (label: string): string | undefined => {
      const el = $('span.text-xs').filter((_i, e) => $(e).text().trim() === label).first();
      if (!el.length) return undefined;
      const value = el.parent().next().text().trim();
      return value || undefined;
    };

    let statusText = '';
    $('div.text-xs').each((_i, el) => {
      const $el = $(el);
      if ($el.text().trim() === 'Status') {
        statusText = $el.next('div').find('span.text-sm').first().text().trim().toLowerCase();
      }
    });

    return {
      title: title || undefined,
      url: mangaUrl,
      thumbnailUrl: thumbnailUrl || undefined,
      description,
      genre,
      author: meta('Author'),
      artist: meta('Artist'),
      status: this.parseStatus(statusText),
      lang: this.lang,
    };
  }

  // ============================= Chapters ==============================

  async getChapterList(mangaUrl: string): Promise<Chapter[]> {
    const slug = mangaUrl.trim().replace(/\/+$/, '').split('/').pop() || '';
    const url = `${this.baseUrl}/?_chapters_html=1&series_slug=${encodeURIComponent(slug)}`;
    const res = await this.get(url);
    const body = res.data as { rows_html?: string };
    const $ = this.$(body.rows_html ?? '');
    const chapters: Chapter[] = [];
    $('a.chapter-row[href]').each((_i, el) => {
      const $el = $(el);
      const locked = $el.attr('data-ch-locked') === '1';
      if (locked && !this.showPaidChapters) return;
      const href = $el.attr('href');
      if (!href) return;
      const label = $el.attr('data-ch-label') || $el.text().trim();
      const dateText = $el.find('.ch-date-row span:last-child').text().trim();
      chapters.push({
        name: locked ? `🔒 ${label}` : label,
        url: this.absUrl(href),
        dateUpload: this.parseDate(dateText),
      });
    });
    return chapters;
  }

  // =============================== Pages ===============================

  async getPageList(chapterUrl: string): Promise<Page[]> {
    const res = await this.get(chapterUrl);
    const $ = this.$(res.data as string);
    const pages: Page[] = [];
    $('#strip-reader img.reader-page').each((i, el) => {
      const src = $(el).attr('src') || $(el).attr('data-src') || '';
      if (src) pages.push({ index: i, imageUrl: this.absUrl(src) });
    });
    return pages;
  }

  // ============================= Utilities =============================

  protected mangaFromElement($el: ReturnType<CheerioAPI>): Manga {
    const thumbnailUrl = $el.find('img').first().attr('data-src') || $el.find('img').first().attr('src') || '';
    return {
      title: $el.find('h2').first().text().trim(),
      url: this.absUrl($el.attr('href') || ''),
      thumbnailUrl: this.absUrl(thumbnailUrl),
      lang: this.lang,
    };
  }

  protected isNovel($: CheerioAPI, $el: ReturnType<CheerioAPI>): boolean {
    const dataType = $el.find('[data-type]').first().attr('data-type');
    if (dataType && dataType.toLowerCase() === 'novel') return true;
    return $el.find('span').toArray().some(span => $(span).text().trim().toLowerCase() === 'novel');
  }

  protected parseStatus(text: string): Manga['status'] {
    switch (text.trim().toLowerCase()) {
      case 'ongoing':
        return 1;
      case 'completed':
        return 0;
      case 'dropped':
        return 2;
      case 'paused':
      case 'hiatus':
        return 3;
      default:
        return undefined;
    }
  }

  protected parseDate(text: string): number | undefined {
    const value = text.trim();
    if (!value) return undefined;

    if (/ago/i.test(value)) {
      const match = value.match(/(a|one|\d+)\s*(\w+)\s+ago/i);
      if (!match) return undefined;
      const amount = /^\d+$/.test(match[1]) ? parseInt(match[1], 10) : 1;
      const unit = match[2].toLowerCase();
      const date = new Date();
      if (unit.startsWith('sec')) date.setSeconds(date.getSeconds() - amount);
      else if (unit.startsWith('mo')) date.setMonth(date.getMonth() - amount);
      else if (unit.startsWith('min') || unit === 'm') date.setMinutes(date.getMinutes() - amount);
      else if (unit.startsWith('h')) date.setHours(date.getHours() - amount);
      else if (unit.startsWith('d')) date.setDate(date.getDate() - amount);
      else if (unit.startsWith('w')) date.setDate(date.getDate() - amount * 7);
      else if (unit.startsWith('y')) date.setFullYear(date.getFullYear() - amount);
      else return undefined;
      date.setSeconds(0, 0);
      return date.getTime();
    }

    const timestamp = Date.parse(value);
    return Number.isNaN(timestamp) ? undefined : timestamp;
  }
}
