import { BaseScraper } from '../../../engine/base';
import type { Manga, Chapter, Page, SearchResult, MangaStatus } from '../../../engine/types';

const SITE_LANG = 'es';
const MANIFEST_KEY = /CLAVE_XOR\s*=\s*'([^']+)'/;
const RELATIVE_DATE = /(\d+)\s*(\p{L}+)/u;

export class AchyMangaScraper extends BaseScraper {
  readonly name = 'AchyManga';
  readonly baseUrl = 'https://achymanga.online';
  readonly lang = 'all';

  private catalogueUrl(adult = false): string {
    const url = new URL(`${this.baseUrl}/catalogo`);
    url.searchParams.set('idioma', SITE_LANG);
    url.searchParams.set('adulto', adult ? '1' : '0');
    return url.toString();
  }

  async getPopular(page = 1): Promise<SearchResult> {
    if (page > 1) return { mangas: [], hasNextPage: false };
    const res = await this.get(`${this.baseUrl}/populares?adulto=0`);
    return this.parseSeriesList(res.data);
  }

  async getLatest(page = 1): Promise<SearchResult> {
    if (page > 1) return { mangas: [], hasNextPage: false };
    const url = new URL(this.catalogueUrl());
    url.searchParams.set('orden', 'actualizadas');
    const res = await this.get(url.toString());
    return this.parseSeriesList(res.data);
  }

  async getSearch(query: string, page = 1): Promise<SearchResult> {
    if (page > 1) return { mangas: [], hasNextPage: false };
    const url = new URL(this.catalogueUrl());
    const term = query.trim();
    if (term) url.searchParams.set('q', term);
    const res = await this.get(url.toString());
    return this.parseSeriesList(res.data);
  }

  private parseSeriesList(html: string): SearchResult {
    const $ = this.$(html);
    const mangas: Manga[] = [];
    $('a[data-series-card]').each((_i, el) => {
      const $el = $(el);
      if ($el.attr('data-tipo') === 'novela') return;
      if ($el.attr('data-idioma') !== SITE_LANG) return;
      const href = $el.attr('href');
      if (!href) return;
      mangas.push({
        title: ($el.attr('data-title') ?? $el.text()).trim(),
        url: this.stripDomain(href),
        thumbnailUrl: $el.attr('data-cover') ?? '',
        lang: SITE_LANG,
      });
    });
    return { mangas, hasNextPage: false };
  }

  async getMangaDetails(mangaUrl: string): Promise<Partial<Manga>> {
    const res = await this.get(mangaUrl);
    const $ = this.$(res.data);
    const title = $('h1').first().text().trim();
    const author = $('h1 + p').first().text().trim();
    const statusText = $('.chip-active').first().text().trim().toLowerCase();
    const genre = $('a.chip[href*=genero=]')
      .toArray()
      .map(el => $(el).text().trim())
      .filter(Boolean)
      .join(', ');
    const description = $('#sinopsis').first().text().trim();
    const altTitles = $('h1 ~ p[title]')
      .first()
      .text()
      .split('·')
      .map(value => value.trim())
      .filter(value => value && value.toLowerCase() !== title.toLowerCase());
    const thumbnailUrl = $('main img').first().attr('src') ?? '';
    const status = this.parseStatus(statusText);
    const details = [
      description,
      altTitles.length ? `Alt titles: ${altTitles.join(', ')}` : '',
    ].filter(Boolean).join('\n\n');
    return {
      title,
      url: this.stripDomain(mangaUrl),
      thumbnailUrl,
      author: author || undefined,
      genre: genre || undefined,
      description: details || undefined,
      status,
      lang: SITE_LANG,
    };
  }

  private parseStatus(value: string): MangaStatus {
    if (value === 'en curso' || value === 'ongoing') return 1;
    if (value === 'finalizada' || value === 'completed') return 0;
    if (value === 'en pausa' || value === 'hiatus') return 2;
    if (value === 'cancelado' || value === 'cancelled') return 3;
    return undefined;
  }

  async getChapterList(mangaUrl: string): Promise<Chapter[]> {
    const res = await this.get(mangaUrl);
    const $ = this.$(res.data);
    const chapters: Chapter[] = [];
    $('#grid-caps a[data-num]').each((_i, el) => {
      const $el = $(el);
      const href = $el.attr('href');
      if (!href) return;
      const num = Number.parseFloat($el.attr('data-num') ?? '');
      chapters.push({
        name: $el.find('span').first().text().trim() || `Chapter ${$el.attr('data-num') ?? ''}`.trim(),
        url: this.stripDomain(href),
        chapterNumber: Number.isNaN(num) ? undefined : num,
        dateUpload: this.parseRelativeDate($el.find('span.muted').first().text().trim()),
      });
    });
    return chapters;
  }

  private parseRelativeDate(text: string): number | undefined {
    const match = RELATIVE_DATE.exec(text);
    if (!match) return undefined;
    const amount = Number.parseInt(match[1], 10);
    const unit = match[2].toLowerCase();
    let ms = 0;
    if (unit.startsWith('sem')) ms = 7 * 24 * 60 * 60 * 1000;
    else if (unit.startsWith('mes') || unit.startsWith('mo')) ms = 30 * 24 * 60 * 60 * 1000;
    else if (unit.startsWith('min')) ms = 60 * 1000;
    else if (unit.startsWith('h')) ms = 60 * 60 * 1000;
    else if (unit.startsWith('d')) ms = 24 * 60 * 60 * 1000;
    else if (unit.startsWith('a') || unit.startsWith('y')) ms = 365 * 24 * 60 * 60 * 1000;
    else return undefined;
    return Date.now() - amount * ms;
  }

  async getPageList(chapterUrl: string): Promise<Page[]> {
    const res = await this.get(chapterUrl);
    const html = String(res.data);
    const $ = this.$(html);
    const script = $('#datos-manifiesto-d').first();
    const payload = script.text().trim();
    if (!payload) return [];
    const key = MANIFEST_KEY.exec(html)?.[1];
    if (!key) return [];
    let urls: unknown;
    try {
      const encoded = (JSON.parse(payload) as { d?: string }).d;
      if (!encoded) return [];
      const raw = Buffer.from(encoded, 'base64');
      const keyBytes = Buffer.from(key, 'utf8');
      const decoded = Buffer.alloc(raw.length);
      for (let i = 0; i < raw.length; i++) decoded[i] = raw[i] ^ keyBytes[i % keyBytes.length];
      urls = JSON.parse(decoded.toString('utf8'));
    } catch {
      return [];
    }
    if (!Array.isArray(urls)) return [];
    return urls
      .filter((value): value is string => typeof value === 'string')
      .map((imageUrl, index) => ({ imageUrl, index }));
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

export default AchyMangaScraper;
