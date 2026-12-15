import type { CheerioAPI } from 'cheerio';
import { BaseScraper, requestAbortStorage } from '../../../engine/base';
import type { Chapter, Manga, Page, SearchResult } from '../../../engine/types';

interface FetchResult {
  status: number;
  url: string;
  text: string;
}

export class V2phScraper extends BaseScraper {
  readonly name = 'V2PH';
  readonly baseUrl = 'https://www.v2ph.com';
  readonly lang = 'all';

  private async fetchPage(url: string): Promise<FetchResult> {
    const response = await fetch(url, {
      headers: {
        'User-Agent':
          'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 ' +
          '(KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36',
        Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,image/avif,image/webp,*/*;q=0.8',
        'Accept-Language': 'en-US,en;q=0.9',
        Referer: `${this.baseUrl}/`,
      },
      redirect: 'follow',
      signal: requestAbortStorage.getStore(),
    });
    const text = await response.text();
    return { status: response.status, url: response.url || url, text };
  }

  private checkPaywall(result: FetchResult): FetchResult {
    if (new URL(result.url, this.baseUrl).pathname.startsWith('/user/')) {
      throw new Error('This album requires a V2PH premium account. Open in WebView to upgrade.');
    }
    if (result.status < 200 || result.status >= 300) {
      throw new Error(`V2PH: HTTP ${result.status}`);
    }
    return result;
  }

  private absImage(source: string | undefined): string {
    if (!source) return '';
    const trimmed = source.trim();
    if (!trimmed) return '';
    return this.absUrl(trimmed);
  }

  private mangaFromElement($: CheerioAPI, element: unknown): Manga | null {
    const card = $(element as never);
    const link = card.find('a.media-cover').first();
    const titleLink = card.find('.card-body h6 a').first();
    if (link.length === 0 || titleLink.length === 0) return null;
    const href = link.attr('href');
    const title = titleLink.text().trim();
    if (!href || !title) return null;
    const cover = card.find('.card-cover img').first().attr('src');
    return {
      title,
      url: this.absUrl(href),
      thumbnailUrl: this.absImage(cover),
      lang: this.lang,
    };
  }

  private parseList($: CheerioAPI, selector: string): SearchResult {
    const mangas: Manga[] = [];
    $(selector).each((_, element) => {
      const manga = this.mangaFromElement($, element);
      if (manga) mangas.push(manga);
    });
    return {
      mangas,
      hasNextPage: $('ul.pagination li.page-item a:contains(Next)').length > 0,
    };
  }

  async getPopular(page = 1): Promise<SearchResult> {
    const result = await this.fetchPage(`${this.baseUrl}/category/best-quality?page=${page}`);
    return this.parseList(this.$(result.text), '.albums-list .card');
  }

  async getLatest(page = 1): Promise<SearchResult> {
    const result = await this.fetchPage(`${this.baseUrl}/?page=${page}`);
    return this.parseList(this.$(result.text), '#latest-albums-title ~ .albums-list .card');
  }

  async getSearch(query: string, page = 1): Promise<SearchResult> {
    if (query.trim()) {
      const url = new URL(`${this.baseUrl}/search/`);
      url.searchParams.set('q', query);
      url.searchParams.set('page', String(page));
      const result = await this.fetchPage(url.toString());
      return this.parseList(this.$(result.text), '.albums-list .card');
    }
    return this.getPopular(page);
  }

  private parseDetails($: CheerioAPI, url: string): Partial<Manga> {
    const title = $('h1').first().text().trim();
    if (!title) return {};
    const thumbnail = $('[property="og:image"]').first().attr('content');
    const author = $('dl dt:contains(Vendor) + dd a').first().text().trim();
    const artist = $('dl dt:contains(Model) + dd a').first().text().trim();
    const genres = $('dl dt:contains(Tags) + dd a')
      .map((_, link) => $(link).text().trim())
      .get()
      .filter(Boolean);
    const photosCount = $('dl dt:contains(Photos) + dd').first().text().trim();
    const intro = $('.album-intro').first().text().trim();
    const parts: string[] = [];
    if (photosCount) parts.push(`Photos: ${photosCount}`);
    if (intro) parts.push(intro);
    return {
      title,
      url,
      thumbnailUrl: this.absImage(thumbnail),
      author: author || undefined,
      artist: artist || undefined,
      genre: genres.join(', ') || undefined,
      description: parts.join('\n\n').trim() || undefined,
      status: 0,
    };
  }

  private parseDate(value: string | undefined): number {
    if (!value) return 0;
    const parsed = new Date(value.trim()).getTime();
    return Number.isFinite(parsed) ? parsed : 0;
  }

  async getMangaDetails(mangaUrl: string): Promise<Partial<Manga>> {
    const absolute = this.absUrl(mangaUrl);
    const result = this.checkPaywall(await this.fetchPage(absolute));
    return this.parseDetails(this.$(result.text), absolute);
  }

  async getChapterList(mangaUrl: string): Promise<Chapter[]> {
    const absolute = this.absUrl(mangaUrl);
    const result = this.checkPaywall(await this.fetchPage(absolute));
    const $ = this.$(result.text);
    return [
      {
        name: 'Gallery',
        url: absolute,
        chapterNumber: 1,
        dateUpload: this.parseDate($('dl dt:contains(Date) + dd').first().text()),
      },
    ];
  }

  private collectImages($: CheerioAPI): string[] {
    const urls: string[] = [];
    $('.photos-list img').each((_, node) => {
      const imageUrl = this.absImage($(node).attr('src'));
      if (imageUrl) urls.push(imageUrl);
    });
    return urls;
  }

  async getPageList(chapterUrl: string): Promise<Page[]> {
    const absolute = this.absUrl(chapterUrl);
    const result = this.checkPaywall(await this.fetchPage(absolute));
    const $ = this.$(result.text);
    const pages: Page[] = [];
    for (const imageUrl of this.collectImages($)) pages.push({ index: pages.length, imageUrl });
    const photosCount = Number($('dl dt:contains(Photos) + dd').first().text().trim()) || 0;
    const maxPage = Math.floor((photosCount + 9) / 10);
    if (maxPage >= 2) {
      const extraPages = Array.from({ length: maxPage - 1 }, (_, index) => index + 2);
      const results = await Promise.all(extraPages.map(async page => {
        const separator = absolute.includes('?') ? '&' : '?';
        try {
          const extra = await this.fetchPage(`${absolute}${separator}page=${page}`);
          if (extra.status < 200 || extra.status >= 300) return [];
          return this.collectImages(this.$(extra.text));
        } catch {
          return [];
        }
      }));
      for (const urls of results) {
        for (const imageUrl of urls) pages.push({ index: pages.length, imageUrl });
      }
    }
    return pages;
  }
}

export default V2phScraper;
