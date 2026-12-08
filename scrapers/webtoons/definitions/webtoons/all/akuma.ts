import type { AxiosRequestConfig, AxiosResponse } from 'axios';
import { BaseScraper } from '../../../engine/base';
import type { Manga, Chapter, Page, SearchResult } from '../../../engine/types';

const CHECK_URL = 'https://check.ddos-guard.net/check.js';
const SHORTEN_TITLE_REGEX = /(\[[^\]]*]|[({][^)}]*[)}])/g;

export class AkumaScraper extends BaseScraper {
  readonly name = 'Akuma';
  readonly baseUrl = 'https://akuma.moe';
  readonly lang = 'all';

  private readonly cookies = new Map<string, string>();
  private token = '';
  private nextCursor: string | null = null;

  async getPopular(page = 1): Promise<SearchResult> {
    if (page > 1) return this.searchPage('', page);
    await this.ensureAccess();
    const res = await this.httpGet(`${this.baseUrl}/`);
    return this.parseSearch(String(res.data), 1);
  }

  async getLatest(_page = 1): Promise<SearchResult> {
    throw new Error(`${this.name}: getLatest() not supported (supportsLatest = false)`);
  }

  async getSearch(query: string, page = 1): Promise<SearchResult> {
    return this.searchPage(query, page);
  }

  private cookieHeader(): string {
    return [...this.cookies.entries()].map(([name, value]) => `${name}=${value}`).join('; ');
  }

  private storeCookies(res: AxiosResponse): void {
    const raw: unknown = res.headers['set-cookie'];
    if (!Array.isArray(raw)) return;
    for (const line of raw) {
      if (typeof line !== 'string') continue;
      const pair = line.split(';')[0];
      const eq = pair.indexOf('=');
      if (eq <= 0) continue;
      this.cookies.set(pair.slice(0, eq).trim(), pair.slice(eq + 1).trim());
    }
  }

  private async httpGet(url: string, options: AxiosRequestConfig = {}): Promise<AxiosResponse> {
    const headers: Record<string, string> = {
      ...((options.headers as Record<string, string> | undefined) ?? {}),
    };
    const cookie = this.cookieHeader();
    if (cookie) headers.Cookie = cookie;
    const res = await this.get(url, { ...options, headers });
    this.storeCookies(res);
    return res;
  }

  private async ensureAccess(): Promise<void> {
    if (this.cookies.has('__ddg2_')) return;
    const check = await this.httpGet(CHECK_URL, { validateStatus: () => true });
    const match = /'([^']+)'/.exec(String(check.data));
    if (!match) return;
    let target = match[1];
    if (!target.startsWith('http')) {
      target = new URL(target, this.baseUrl).toString();
    }
    await this.httpGet(target, { validateStatus: () => true });
  }

  private async fetchToken(refresh = false): Promise<string> {
    if (this.token && !refresh) return this.token;
    await this.ensureAccess();
    this.token = '';
    const res = await this.httpGet(`${this.baseUrl}/`);
    const $ = this.$(res.data);
    this.token = $('head meta[name=csrf-token]').attr('content') ?? '';
    return this.token;
  }

  private async postForm(url: string, body: string, token: string): Promise<AxiosResponse> {
    const headers: Record<string, string> = {
      'X-CSRF-TOKEN': token,
      'X-Requested-With': 'XMLHttpRequest',
      'Content-Type': 'application/x-www-form-urlencoded',
    };
    const cookie = this.cookieHeader();
    if (cookie) headers.Cookie = cookie;
    const res = await this.post(url, body, { headers, validateStatus: () => true });
    this.storeCookies(res);
    return res;
  }

  private async searchPage(query: string, page: number): Promise<SearchResult> {
    if (page > 1) {
      if (!this.nextCursor) await this.searchPage(query, 1);
      if (!this.nextCursor) return { mangas: [], hasNextPage: false };
    }
    const url = new URL(`${this.baseUrl}/`);
    url.searchParams.set('q', query.trim());
    if (page > 1 && this.nextCursor) url.searchParams.set('cursor', this.nextCursor);
    let token = await this.fetchToken();
    let res = await this.postForm(url.toString(), 'view=3', token);
    if (res.status === 419) {
      token = await this.fetchToken(true);
      res = await this.postForm(url.toString(), 'view=3', token);
    }
    return this.parseSearch(String(res.data), page);
  }

  private parseSearch(html: string, page: number): SearchResult {
    const $ = this.$(html);
    if (page === 1) this.nextCursor = null;
    const mangas: Manga[] = [];
    $('.post-loop li').each((_i, el) => {
      const $el = $(el);
      const link = $el.find('a[href*=/g/]').first();
      const href = link.attr('href');
      if (!href) return;
      const title = $el.find('.overlay-title').first().text().trim() || $el.find('img').first().attr('alt') || '';
      const image = $el.find('img').first().attr('src') ?? '';
      mangas.push({
        title: this.displayTitle(title),
        url: this.stripDomain(href),
        thumbnailUrl: image,
        lang: this.lang,
        status: 0,
      });
    });
    const nextHref = $('.page-item a[rel=next]').first().attr('href');
    let cursor: string | null = null;
    if (nextHref) {
      try {
        cursor = new URL(nextHref, this.baseUrl).searchParams.get('cursor');
      } catch {
        cursor = null;
      }
    }
    this.nextCursor = cursor;
    return { mangas, hasNextPage: Boolean(cursor) };
  }

  private displayTitle(title: string): string {
    const cleaned = title.replace(/"/g, '').replace(SHORTEN_TITLE_REGEX, '').trim();
    return cleaned || title;
  }

  async getMangaDetails(mangaUrl: string): Promise<Partial<Manga>> {
    await this.ensureAccess();
    const res = await this.httpGet(this.absUrl(mangaUrl));
    const $ = this.$(res.data);
    const fullTitle = $('.entry-title').first().text().trim();
    const author = $('.group ~ .value').map((_i, el) => $(el).text().trim()).get().filter(Boolean).join(', ');
    const artist = $('.artist ~ .value').map((_i, el) => $(el).text().trim()).get().filter(Boolean).join(', ');
    const genre = [
      ...$('.male ~ .value').map((_i, el) => `${$(el).text().trim()} ♂`).get(),
      ...$('.female ~ .value').map((_i, el) => `${$(el).text().trim()} ♀`).get(),
      ...$('.other ~ .value').map((_i, el) => `${$(el).text().trim()} ◊`).get(),
    ].filter(Boolean).join(', ');
    const language = $('.language ~ .value').map((_i, el) => $(el).text().trim()).get().join(', ');
    const pages = $('.pages .value').first().text().trim();
    const uploadDate = $('.date .value > time').first().text().trim();
    const category = $('.info-list .value').first().text().trim();
    const parodies = $('.parody ~ .value').map((_i, el) => $(el).text().trim()).get().filter(Boolean).join(', ');
    const characters = $('.character ~ .value').map((_i, el) => $(el).text().trim()).get().filter(Boolean).join(', ');
    const description = [
      language ? `Language: ${language}` : '',
      pages ? `Pages: ${pages}` : '',
      uploadDate ? `Upload date: ${uploadDate} UTC` : '',
      category ? `Category: ${category}` : '',
      parodies ? `Parodies: ${parodies}` : '',
      characters ? `Characters: ${characters}` : '',
    ].filter(Boolean).join('\n');
    const thumbnail = $('.img-thumbnail').first().attr('src') ?? '';
    return {
      title: this.displayTitle(fullTitle),
      url: this.stripDomain(mangaUrl),
      thumbnailUrl: thumbnail,
      author: author || undefined,
      artist: artist || undefined,
      genre: genre || undefined,
      description: description || undefined,
      lang: this.lang,
    };
  }

  async getChapterList(mangaUrl: string): Promise<Chapter[]> {
    await this.ensureAccess();
    const res = await this.httpGet(this.absUrl(mangaUrl));
    const $ = this.$(res.data);
    const dateValue = $('.date .value > time').first().attr('datetime') ?? $('.date .value > time').first().text();
    const base = this.stripDomain(mangaUrl).replace(/\/+$/, '');
    return [
      {
        name: 'Chapter',
        url: `${base}/1`,
        chapterNumber: 1,
        dateUpload: this.parseDate(dateValue),
      },
    ];
  }

  private parseDate(value: string | undefined): number | undefined {
    if (!value) return undefined;
    const normalized = value.includes('T') ? value : value.replace(' ', 'T') + 'Z';
    const ms = Date.parse(normalized);
    return Number.isNaN(ms) ? undefined : ms;
  }

  async getPageList(chapterUrl: string): Promise<Page[]> {
    await this.ensureAccess();
    const chapter = this.absUrl(chapterUrl);
    const res = await this.httpGet(chapter);
    const html = String(res.data);
    const $ = this.$(html);
    const script = $('script')
      .toArray()
      .map(el => $(el).html() ?? '')
      .find(text => text.includes('img_prt'));
    if (!script) return [];
    const readerMatch = /rdr_ajx\s*=\s*"([^"]+)"/.exec(script);
    const baseMatch = /img_prt\s*=\s*"([^"]+)"/.exec(script);
    if (!readerMatch || !baseMatch) return [];
    const token = $('head meta[name=csrf-token]').attr('content') ?? (await this.fetchToken(true));
    const response = await this.postForm(readerMatch[1], '', token);
    const names = this.parseNames(response.data);
    return names.map((name, index) => ({ index, imageUrl: `${baseMatch[1]}/${name}` }));
  }

  private parseNames(data: unknown): string[] {
    if (Array.isArray(data)) {
      return data.filter((value): value is string => typeof value === 'string');
    }
    try {
      const parsed: unknown = JSON.parse(String(data));
      return Array.isArray(parsed) ? parsed.filter((value): value is string => typeof value === 'string') : [];
    } catch {
      return [];
    }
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
