import type { CheerioAPI } from 'cheerio';
import { BaseScraper } from '../../../engine/base';
import type { Chapter, Manga, Page, SearchResult } from '../../../engine/types';

const POST_SELECTOR = 'div.article-container article';
const NEXT_PAGE_SELECTOR = 'div.wp-pagenavi a.page.larger';
const PAGE_SELECTOR = 'a.msacwl-img-link';
const NON_POST_PATH_PREFIXES = new Set(['category', 'tag', 'search', 'page']);

export class MitakuScraper extends BaseScraper {
  readonly name = 'Mitaku';
  readonly baseUrl = 'https://mitaku.net';
  readonly lang = 'all';

  private isMangaOrChapterPath(pathname: string): boolean {
    const segments = pathname.split('/').filter(Boolean);
    if (segments.length === 0) return false;
    if (NON_POST_PATH_PREFIXES.has(segments[0])) return false;
    return segments.length >= 2;
  }

  private parseMangasPage($: CheerioAPI): SearchResult {
    const mangas: Manga[] = [];
    $(POST_SELECTOR).each((_, node) => {
      const article = $(node);
      const anchor = article.find('a').first();
      const href = anchor.attr('href');
      if (!href) return;
      const absolute = this.absUrl(href);
      const title = anchor.attr('title')?.trim() || article.find('h1, h2, h3').first().text().trim();
      if (!title) return;
      const thumbnail = article.find('img').first().attr('src');
      mangas.push({
        title,
        url: absolute,
        thumbnailUrl: thumbnail ? this.absUrl(thumbnail) : '',
        lang: this.lang,
      });
    });
    return {
      mangas,
      hasNextPage: $(NEXT_PAGE_SELECTOR).length > 0,
    };
  }

  private parseDetails($: CheerioAPI, mangaUrl: string): Partial<Manga> {
    const article = $('article').first();
    if (article.length === 0) return {};
    const title = article.find('h1').first().text().trim();
    if (!title) return {};
    const genres = article
      .find('span.cat-links a, span.tag-links a')
      .map((_, link) => $(link).text().trim())
      .get()
      .filter(Boolean);
    return {
      title,
      url: mangaUrl,
      genre: genres.join(', ') || undefined,
      status: 0,
    };
  }

  private parseDate(value: string | undefined): number {
    if (!value) return 0;
    const parsed = new Date(value).getTime();
    return Number.isFinite(parsed) ? parsed : 0;
  }

  async getPopular(page = 1): Promise<SearchResult> {
    const response = await this.get(`${this.baseUrl}/category/ero-cosplay/page/${page}`);
    return this.parseMangasPage(this.$(String(response.data)));
  }

  async getSearch(query: string, page = 1): Promise<SearchResult> {
    const trimmed = query.trim();
    if (!trimmed) return this.getPopular(page);
    const url = new URL(`${this.baseUrl}/page/${page}`);
    url.searchParams.set('s', trimmed);
    const response = await this.get(url.toString());
    const finalUrl = response.request?.res?.responseUrl
      ? String(response.request.res.responseUrl)
      : url.toString();
    const $ = this.$(String(response.data));
    if (this.isMangaOrChapterPath(new URL(finalUrl).pathname)) {
      const detail = this.parseDetails($, finalUrl);
      if (!detail.title) return { mangas: [], hasNextPage: false };
      return {
        mangas: [{
          title: detail.title,
          url: finalUrl,
          thumbnailUrl: '',
          lang: this.lang,
          genre: detail.genre,
          status: detail.status,
        }],
        hasNextPage: false,
      };
    }
    return this.parseMangasPage($);
  }

  async getMangaDetails(mangaUrl: string): Promise<Partial<Manga>> {
    const absolute = this.absUrl(mangaUrl);
    const response = await this.get(absolute);
    return this.parseDetails(this.$(String(response.data)), absolute);
  }

  async getChapterList(mangaUrl: string): Promise<Chapter[]> {
    const absolute = this.absUrl(mangaUrl);
    const response = await this.get(absolute);
    const $ = this.$(String(response.data));
    const title = $('article h1').first().text().trim();
    const date = $('.entry-date').first().attr('datetime');
    const name = title.endsWith('(Video)') ? 'This post is video-only, watch it in WebView' : 'Gallery';
    return [
      {
        name,
        url: absolute,
        chapterNumber: 1,
        dateUpload: this.parseDate(date),
      },
    ];
  }

  async getPageList(chapterUrl: string): Promise<Page[]> {
    const response = await this.get(this.absUrl(chapterUrl));
    const $ = this.$(String(response.data));
    const pages: Page[] = [];
    $(PAGE_SELECTOR).each((_, node) => {
      const anchor = $(node);
      const mfp = anchor.attr('data-mfp-src')?.trim();
      const href = anchor.attr('href')?.trim();
      const raw = mfp || href;
      if (!raw) return;
      const imageUrl = this.absUrl(raw);
      if (!imageUrl) return;
      pages.push({ index: pages.length, imageUrl });
    });
    if (pages.length === 0) throw new Error('Mitaku: Page list not found');
    return pages;
  }
}

export default MitakuScraper;
