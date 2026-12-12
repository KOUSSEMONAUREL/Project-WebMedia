import type { CheerioAPI } from 'cheerio';
import { BaseScraper } from '../../../engine/base';
import type { Manga, MangaStatus, Chapter, Page, SearchResult } from '../../../engine/types';

/**
 * Port de keiyoushi `en/manhwalike` (Manhwalike.kt).
 *
 * Le domaine a change pour `manhwato.com` mais le theme `mt-*` est inchange :
 * cartes `.mt-updates article.mt-update`, details `.mt-dhero__*`, chapitres
 * `ol.mt-clist li a`, pages `.mt-pages figure.mt-page img`.
 *
 * Verifie live le 12/12/2026 : `/top-manga?page=1` 200 avec 169 marqueurs
 * `mt-update`, `/search?q=solo&page=1` 200, fiche `secret-class` 200 avec
 * 100 chapitres en HTML et un lecteur 200 avec 120 pages.
 */
export class ManhwalikeScraper extends BaseScraper {
  readonly name = 'Manhwalike';
  readonly baseUrl = 'https://manhwato.com';
  readonly lang = 'en';

  async getPopular(page = 1): Promise<SearchResult> {
    return this.mangaList(`/top-manga?page=${page}`);
  }

  async getLatest(page = 1): Promise<SearchResult> {
    return this.mangaList(`/?page=${page}`);
  }

  async getSearch(query: string, page = 1): Promise<SearchResult> {
    if (!query.trim()) return this.mangaList(`/top-manga?page=${page}`);
    return this.mangaList(`/search?q=${encodeURIComponent(query.trim())}&page=${page}`);
  }

  async getMangaDetails(mangaUrl: string): Promise<Partial<Manga>> {
    const res = await this.get(mangaUrl);
    const $ = this.$(res.data as string);
    const title = $('h1.mt-dhero__title').first().text().trim();
    const by = $('p.mt-dhero__by').first().text().replace(/^\s*by\s*/i, '').trim();
    const synopsis = $('.mt-synopsis .about').first().text().replace(/\s+/g, ' ').trim();
    const alt = $('p.mt-dhero__alt').first().text().replace(/\s+/g, ' ').trim();
    const genres = $('ul.mt-dhero__genres a').toArray()
      .map(el => $(el).text().trim())
      .filter(Boolean);

    let status: MangaStatus;
    if ($('.mt-dhero__tags .mt-kind--ongoing').length > 0) status = 1;
    else if ($('.mt-dhero__tags .mt-kind--end').length > 0) status = 0;

    return {
      title,
      thumbnailUrl: this.imageUrl($('figure.mt-dhero__cover img').first()),
      author: by || undefined,
      artist: by || undefined,
      genre: genres.join(', ') || undefined,
      status,
      description: [synopsis, alt && `Alternative names: ${alt}`].filter(Boolean).join('\n\n') || undefined,
    };
  }

  async getChapterList(mangaUrl: string): Promise<Chapter[]> {
    const res = await this.get(mangaUrl);
    const $ = this.$(res.data as string);
    return $('ol.mt-clist li a[href]').toArray().map(el => {
      const $el = $(el);
      const name = $el.find('.mt-clist__name').first().text().replace(/\s+/g, ' ').trim()
        || $el.text().replace(/\s+/g, ' ').trim();
      const num = Number.parseFloat(/(\d+(?:\.\d+)?)/.exec(name)?.[0] ?? '');
      const dateText = $el.find('time').attr('datetime') ?? '';
      const dateUpload = dateText ? Date.parse(dateText) : Number.NaN;
      return {
        name,
        url: this.absUrl($el.attr('href') || ''),
        chapterNumber: Number.isFinite(num) ? num : undefined,
        dateUpload: Number.isFinite(dateUpload) ? dateUpload : undefined,
      };
    });
  }

  async getPageList(chapterUrl: string): Promise<Page[]> {
    const res = await this.get(chapterUrl);
    const $ = this.$(res.data as string);
    return $('.mt-pages figure.mt-page img, .mt-pages .page-chapter img').toArray()
      .map((el, index) => ({ index, imageUrl: this.imageUrl($(el)) }))
      .filter(page => Boolean(page.imageUrl));
  }

  private async mangaList(path: string): Promise<SearchResult> {
    const res = await this.get(path);
    const $ = this.$(res.data as string);
    const mangas: Manga[] = [];
    $('.mt-updates article.mt-update').each((_i, element) => {
      const $el = $(element);
      const link = $el.find('.mt-update__title a[href]').first();
      const href = link.attr('href') || '';
      const title = link.text().replace(/\s+/g, ' ').trim();
      if (!title || !href) return;
      mangas.push({
        title,
        url: this.absUrl(href),
        thumbnailUrl: this.imageUrl($el.find('.mt-update__cover img').first()),
        lang: this.lang,
      });
    });
    return {
      mangas,
      hasNextPage: $('.mt-pager a[rel=next]').length > 0,
    };
  }

  private imageUrl(el: ReturnType<CheerioAPI>): string {
    const attr = (name: string) => String(el.attr(name) ?? '').trim();
    const src = attr('data-src') || attr('data-lazy-src') || attr('src');
    if (src) return this.absUrl(src);
    const srcset = attr('srcset');
    if (srcset) {
      const urls = srcset.split(/\s+/).filter((part: string) => /^https?:\/\//.test(part));
      if (urls.length > 0) return urls[urls.length - 1];
    }
    return '';
  }
}

export default ManhwalikeScraper;
