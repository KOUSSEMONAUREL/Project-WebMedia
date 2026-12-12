import type { CheerioAPI } from 'cheerio';
import { BaseScraper } from '../../../engine/base';
import type { Manga, MangaStatus, Chapter, Page, SearchResult } from '../../../engine/types';

/**
 * Port de keiyoushi `en/pornhwame` (PornhwaMe.kt).
 *
 * Site Qwik : les listes utilisent `#komikbaru [itemtype$=ComicSeries]` et les
 * details `article h1`, `[itemprop=image] img`, `ul#chapter-list > li[data-ch]`.
 * Les pages du lecteur sont `img.chapter-img`.
 *
 * Verifie live le 12/12/2026 : `/trending/` 200 avec 20 cartes, fiche
 * `secret-class` 200 avec 325 chapitres, lecteur `chapter-325` 200 avec 42
 * images.
 */
export class PornhwaMeScraper extends BaseScraper {
  readonly name = 'Pornhwa.me';
  readonly baseUrl = 'https://pornhwa.me';
  readonly lang = 'en';

  async getPopular(page = 1): Promise<SearchResult> {
    return this.mangaList(this.listingUrl('trending', page));
  }

  async getLatest(page = 1): Promise<SearchResult> {
    return this.mangaList(this.listingUrl('latest-update', page));
  }

  async getSearch(query: string, page = 1): Promise<SearchResult> {
    const term = query.trim();
    if (!term) return this.getPopular(page);
    return this.mangaList(`/search/${encodeURIComponent(term)}/`);
  }

  async getMangaDetails(mangaUrl: string): Promise<Partial<Manga>> {
    const res = await this.get(mangaUrl);
    const $ = this.$(res.data as string);
    const title = $('article h1').first().text().replace(/\s+/g, ' ').trim();
    const statusText = this.info($, 'Status')?.toLowerCase() ?? '';
    let status: MangaStatus;
    if (statusText.includes('on-going') || statusText.includes('ongoing')) status = 1;
    else if (statusText.includes('completed')) status = 0;

    const genres = $('article a[href^="/genre/"]').toArray()
      .map(el => $(el).text().trim())
      .filter(Boolean);
    const description = $('article p.leading-6').first().text().replace(/\s+/g, ' ').trim();

    return {
      title,
      thumbnailUrl: this.originalImage($('[itemprop=image] img').first().attr('src') ?? ''),
      author: this.info($, 'Author'),
      artist: this.info($, 'Artist'),
      genre: genres.join(', ') || undefined,
      status,
      description: description || undefined,
    };
  }

  async getChapterList(mangaUrl: string): Promise<Chapter[]> {
    const res = await this.get(mangaUrl);
    const $ = this.$(res.data as string);
    return $('ul#chapter-list > li[data-ch]').toArray().map(el => {
      const $el = $(el);
      const link = $el.find('a').first();
      const name = link.find('span').first().text().replace(/\s+/g, ' ').trim()
        || link.text().replace(/\s+/g, ' ').trim();
      const number = Number.parseFloat($el.attr('data-ch') ?? '');
      return {
        name,
        url: this.absUrl(link.attr('href') || ''),
        chapterNumber: Number.isFinite(number) ? number : undefined,
      };
    });
  }

  async getPageList(chapterUrl: string): Promise<Page[]> {
    const res = await this.get(chapterUrl);
    const $ = this.$(res.data as string);
    return $('img.chapter-img').toArray()
      .map((el, index) => ({ index, imageUrl: this.originalImage($(el).attr('src') ?? '') }))
      .filter(page => Boolean(page.imageUrl));
  }

  private async mangaList(url: string): Promise<SearchResult> {
    const res = await this.get(url);
    const $ = this.$(res.data as string);
    const mangas: Manga[] = [];
    $('#komikbaru [itemtype$="ComicSeries"]').each((_i, element) => {
      const $el = $(element);
      const link = $el.find('a[itemprop="url"][title]').first();
      const title = $el.find('[itemprop="name"]').first().text().replace(/\s+/g, ' ').trim();
      const href = link.attr('href') || '';
      if (!title || !href) return;
      mangas.push({
        title,
        url: this.absUrl(href),
        thumbnailUrl: this.originalImage($el.find('img').first().attr('src') ?? ''),
        lang: this.lang,
      });
    });
    return {
      mangas,
      hasNextPage: mangas.length > 0 && $('link[rel=next]').length > 0,
    };
  }

  private listingUrl(path: string, page: number): string {
    return page > 1 ? `/${path}/${page}/` : `/${path}/`;
  }

  private info($: CheerioAPI, label: string): string | undefined {
    const span = $('span').filter((_i, el) => {
      const bold = $(el).children('b').first().text();
      return bold.replace(/:\s*$/, '').trim().startsWith(label);
    }).first();
    if (span.length === 0) return undefined;
    const bold = span.children('b').first().text();
    const value = span.text().replace(bold, '').replace(/^[:\s]+/, '').trim();
    return value && value !== '-' ? value : undefined;
  }

  private originalImage(url: string): string {
    if (!url) return '';
    try {
      const parsed = new URL(url);
      if (parsed.hostname.endsWith('.wp.com')) {
        return `https://${parsed.pathname.replace(/^\//, '')}`;
      }
    } catch {
      return this.absUrl(url);
    }
    return this.absUrl(url);
  }
}

export default PornhwaMeScraper;
