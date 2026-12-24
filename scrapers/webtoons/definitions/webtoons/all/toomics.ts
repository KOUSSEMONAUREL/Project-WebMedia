import type { AxiosRequestConfig, AxiosResponse } from 'axios';
import type { CheerioAPI } from 'cheerio';
import { BaseScraper } from '../../../engine/base';
import type { Manga, Chapter, Page, SearchResult } from '../../../engine/types';

const USER_AGENT = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/135.0.0.0 Safari/537.36';
const SEARCH_PAGE_SIZE = 20;

interface SearchHitSource {
  toon_idx?: number;
  title?: string;
  image?: {
    adult_thumbnail?: string;
    general_thumbnail?: string;
  };
}

interface SearchHit {
  _source?: SearchHitSource;
}

interface SearchTotal {
  value?: number;
}

interface SearchResponse {
  searchResult?: {
    hits?: {
      total?: SearchTotal | number;
      hits?: SearchHit[];
    };
  };
}

export class ToomicsGlobalScraper extends BaseScraper {
  readonly name = 'Toomics (Only free chapters)';
  readonly baseUrl = 'https://global.toomics.com';
  readonly lang = 'all';
  private readonly siteLang = 'en';
  private readonly cookies = new Map<string, string>();

  private mergeCookies(setCookie: unknown): void {
    const entries = Array.isArray(setCookie) ? setCookie : typeof setCookie === 'string' ? [setCookie] : [];
    for (const entry of entries) {
      const pair = String(entry).split(';')[0];
      const separator = pair.indexOf('=');
      if (separator <= 0) continue;
      this.cookies.set(pair.slice(0, separator).trim(), pair.slice(separator + 1).trim());
    }
  }

  private requestHeaders(extra: Record<string, string> = {}): Record<string, string> {
    const cookie = [...this.cookies].map(([name, value]) => `${name}=${value}`).join('; ');
    return {
      'User-Agent': USER_AGENT,
      Referer: `${this.baseUrl}/${this.siteLang}`,
      ...(cookie ? { Cookie: cookie } : {}),
      ...extra,
    };
  }

  private async fetchPage(path: string, config: AxiosRequestConfig = {}): Promise<AxiosResponse<unknown>> {
    const response = await this.get(path, {
      ...config,
      headers: this.requestHeaders(config.headers as Record<string, string> | undefined),
    });
    this.mergeCookies(response.headers['set-cookie']);
    return response;
  }

  private async getAdultDocument(pagePath: string): Promise<CheerioAPI> {
    const path = pagePath.startsWith(this.baseUrl)
      ? pagePath.slice(this.baseUrl.length) || '/'
      : pagePath;
    let response = await this.fetchPage(path);
    let $ = this.$(String(response.data));
    if ($('a[onclick*="setFamilyMode(\'Y\'"]').length > 0) return $;
    if ($('a[onclick*="setFamilyMode(\'N\'"]').length === 0) return $;

    const params = new URLSearchParams({ display: 'A', return: path });
    await this.fetchPage(`/${this.siteLang}/index/set_display/?${params.toString()}`, {
      maxRedirects: 0,
      validateStatus: (status) => status >= 200 && status < 400,
    });
    response = await this.fetchPage(path);
    $ = this.$(String(response.data));
    return $;
  }

  private parseMangaList($: CheerioAPI): SearchResult {
    const mangas: Manga[] = [];
    $('li > div.visual a[href]:has(img)').each((_: number, el: any) => {
      const link = $(el);
      const href = link.attr('href') || '';
      const title = link.find('h4.title, h4[class$=title]').first().text().trim();
      const id = href.match(/\/toon\/(\d+)/)?.[1] || href.split('/').filter(Boolean).pop();
      if (!title || !id) return;
      const img = link.find('img').first();
      mangas.push({
        url: `/${this.siteLang}/webtoon/episode/toon/${id}/search/Y`,
        title,
        thumbnailUrl: img.attr('data-original') || img.attr('src') || '',
        lang: this.lang,
      });
    });
    return { mangas, hasNextPage: false };
  }

  async getPopular(page = 1): Promise<SearchResult> {
    const $ = await this.getAdultDocument(`/${this.siteLang}/webtoon/ranking?page=${page}`);
    return this.parseMangaList($);
  }

  async getLatest(page = 1): Promise<SearchResult> {
    const $ = await this.getAdultDocument(`/${this.siteLang}/webtoon/new_comics?page=${page}`);
    return this.parseMangaList($);
  }

  async getSearch(query: string, page = 1): Promise<SearchResult> {
    const keyword = query.trim();
    if (!keyword) return this.getPopular(page);

    const params = new URLSearchParams({ keyword, page: String(page) });
    const response = await this.fetchPage(`/${this.siteLang}/webtoon/get_search_data_v2?${params.toString()}`, {
      headers: { 'X-Requested-With': 'XMLHttpRequest' },
    });
    const body = (typeof response.data === 'string' ? JSON.parse(response.data) : response.data) as SearchResponse;
    const hits = body.searchResult?.hits?.hits ?? [];
    const total = body.searchResult?.hits?.total;
    const totalCount = typeof total === 'number' ? total : total?.value ?? 0;
    const mangas: Manga[] = [];
    for (const hit of hits) {
      const source = hit._source;
      if (!source?.toon_idx || !source.title) continue;
      const images = [source.image?.adult_thumbnail, source.image?.general_thumbnail];
      const thumbnailUrl = images.find((image) => image && !image.endsWith('.webm')) || '';
      mangas.push({
        url: `/${this.siteLang}/webtoon/episode/toon/${source.toon_idx}/search/Y`,
        title: source.title.trim(),
        thumbnailUrl,
        lang: this.lang,
      });
    }
    return { mangas, hasNextPage: page * SEARCH_PAGE_SIZE < totalCount };
  }

  async getMangaDetails(mangaUrl: string): Promise<Partial<Manga>> {
    const $ = await this.getAdultDocument(mangaUrl);
    const header = $('#glo_contents section.relative:has(img[src*=thumb])').first();
    const title = header.find('h2').first().text().trim();
    if (!title) return { url: mangaUrl, lang: this.lang };
    const creators = header.find("a[href*='searchtype=author']").toArray()
      .map((el) => $(el).text().trim())
      .filter(Boolean);
    const genres = header.find('h2 + div li:nth-child(2)').first().text()
      .split('·')
      .map((genre) => genre.trim())
      .filter(Boolean);
    const description = header.find('.break-noraml.text-xs').first().text().trim() || undefined;
    const thumbnailUrl = $('head meta[property="og:image"]').attr('content') || '';
    return {
      title,
      url: mangaUrl,
      thumbnailUrl: this.absUrl(thumbnailUrl),
      description,
      author: creators.join(', ') || undefined,
      artist: creators.join(', ') || undefined,
      genre: genres.join(', ') || undefined,
      lang: this.lang,
    };
  }

  private decodeData(value: string | undefined): string {
    if (!value) return '';
    try {
      return Buffer.from(value, 'base64').toString('utf8').trim();
    } catch {
      return '';
    }
  }

  private parseDate(value: string): number | undefined {
    const date = new Date(value);
    return Number.isNaN(date.getTime()) ? undefined : date.getTime();
  }

  async getChapterList(mangaUrl: string): Promise<Chapter[]> {
    const $ = await this.getAdultDocument(mangaUrl);
    const chapters: Chapter[] = [];
    $('li.normal_ep').each((_: number, el: any) => {
      const row = $(el);
      const link = row.find('a.js-episode-link').first();
      if (!link.length) return;
      const onclick = link.attr('onclick') || '';
      if (!onclick.includes('location.href=')) return;
      const number = this.decodeData(link.attr('data-v'));
      const code = this.decodeData(link.attr('data-c'));
      const toon = this.decodeData(link.attr('data-e'));
      if (!number || !code || !toon) return;
      const label = row.find('div.cell-num').first().text().trim();
      const title = row.find('div.cell-title strong').first().text().trim();
      const time = row.find('div.cell-time time').first().text().trim();
      const chapterNumber = Number(number);
      chapters.push({
        name: label ? `${label} - ${title}`.trim() : title || `Chapter ${number}`,
        url: `/${this.siteLang}/webtoon/detail/code/${code}/ep/${number}/toon/${toon}`,
        chapterNumber: Number.isFinite(chapterNumber) ? chapterNumber : undefined,
        scanlator: 'Toomics',
        dateUpload: time ? this.parseDate(time) : undefined,
      });
    });
    return chapters.reverse();
  }

  async getPageList(chapterUrl: string): Promise<Page[]> {
    const $ = await this.getAdultDocument(chapterUrl);
    if ($('div.section_age_verif').length > 0) {
      throw new Error('Verify age via WebView');
    }
    const pages: Page[] = [];
    $('div[id^=load_image_] img[data-src]').each((index: number, el: any) => {
      const source = $(el).attr('data-src') || '';
      if (source) pages.push({ index, imageUrl: this.absUrl(source) });
    });
    if (pages.length === 0) throw new Error('No pages found (locked chapter)');
    return pages;
  }
}

export default ToomicsGlobalScraper;
