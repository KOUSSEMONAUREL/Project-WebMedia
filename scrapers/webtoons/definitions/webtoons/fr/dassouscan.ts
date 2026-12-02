import { BaseScraper } from '../../../engine/base';
import type { Chapter, Manga, Page, SearchResult } from '../../../engine/types';

/**
 * Transcompilation of keiyoushi `fr/dassouscan` (DassouScan.kt).
 *
 * The catalogue is server-rendered on `/catalogue` (`tri=popular`, `tri=latest`
 * or `q=<query>`) and series pages live on `/manga/<slug>`. Chapters are hidden
 * when they are locked behind the premium early-access, matching the upstream
 * default.
 */

export class DassouscanScraper extends BaseScraper {
  readonly name = 'Dassou Scan';
  readonly baseUrl = 'https://dassouscan.com';
  readonly lang = 'fr';

  private catalogueUrl(page: number, params: Record<string, string>): string {
    const url = new URL('/catalogue', this.baseUrl);
    for (const [key, value] of Object.entries(params)) url.searchParams.set(key, value);
    if (page > 1) url.searchParams.set('page', String(page));
    return url.toString();
  }

  private parseCatalogue(html: string): SearchResult {
    const $ = this.$(html);
    const mangas: Manga[] = [];
    $('article.ap-rel').each((_, element) => {
      const article = $(element);
      const link = article.find('a.ap-rel__title').first();
      const href = (link.attr('href') ?? '').trim();
      const title = link.text().trim();
      if (!href || !title) return;
      const image = article.find('img.dsc-cover-img').first();
      const thumbnail = (image.attr('src') ?? image.attr('data-src') ?? '').trim();
      mangas.push({
        title,
        url: this.absUrl(href),
        thumbnailUrl: thumbnail ? this.absUrl(thumbnail) : '',
        lang: this.lang,
      });
    });
    const hasNextPage = $('a.dsc-cat__pager-btn[href]').toArray()
      .some(element => $(element).text().includes('Suivant'));
    return { mangas, hasNextPage };
  }

  async getPopular(page = 1): Promise<SearchResult> {
    const res = await this.get(this.catalogueUrl(page, { tri: 'popular' }));
    return this.parseCatalogue(String(res.data));
  }

  async getLatest(page = 1): Promise<SearchResult> {
    const res = await this.get(this.catalogueUrl(page, { tri: 'latest' }));
    return this.parseCatalogue(String(res.data));
  }

  async getSearch(query: string, page = 1): Promise<SearchResult> {
    const res = await this.get(this.catalogueUrl(page, { q: query.trim() }));
    return this.parseCatalogue(String(res.data));
  }

  async getMangaDetails(mangaUrl: string): Promise<Partial<Manga>> {
    const res = await this.get(mangaUrl);
    const $ = this.$(String(res.data));
    const thumbnail = $('.dsc-mf__cover img').first();
    const thumbnailSrc = (thumbnail.attr('data-src') ?? thumbnail.attr('src') ?? '').trim();
    return {
      title: $('h1').first().text().trim() || undefined,
      url: this.absUrl(mangaUrl),
      thumbnailUrl: thumbnailSrc ? this.absUrl(thumbnailSrc) : undefined,
      description: $('.dsc-mf__synopsis-text').first().text().trim() || undefined,
      genre: $('.dsc-mf__tags a.dsc-mf__tag').toArray()
        .map(element => $(element).text().trim())
        .filter(Boolean)
        .join(', ') || undefined,
      lang: this.lang,
    };
  }

  async getChapterList(mangaUrl: string): Promise<Chapter[]> {
    const res = await this.get(mangaUrl);
    const $ = this.$(String(res.data));
    const chapters: Chapter[] = [];
    $('div.dsc-manga-chapter-block').each((_, element) => {
      const block = $(element);
      if (block.find('a[href*=/inscription/]').length > 0) return;
      const link = block.find('a.dsc-manga-chapter-block__title-link').first();
      const href = (link.attr('href') ?? '').trim();
      if (!href) return;
      const premium = block.hasClass('chapter--locked')
        || block.find('.dsc-ch-hl__access--premium, a.is-locked').length > 0;
      if (premium) return;

      const name = block.find('.chapter-title').first().text().trim() || link.text().trim();
      const number = Number.parseFloat(block.attr('data-chapter-num') ?? '');
      const datetime = block.find('time.chapter-info').first().attr('datetime');
      const parsed = datetime ? Date.parse(datetime) : NaN;
      chapters.push({
        name: name || 'Chapitre',
        url: this.absUrl(href),
        chapterNumber: Number.isNaN(number) ? undefined : number,
        dateUpload: Number.isNaN(parsed) ? undefined : parsed,
      });
    });
    return chapters.reverse();
  }

  async getPageList(chapterUrl: string): Promise<Page[]> {
    const res = await this.get(chapterUrl);
    const $ = this.$(String(res.data));
    const pages: Page[] = [];
    $('#dsc-chapter-reader-content .dsc-chapter-strip-img').each((_, element) => {
      const image = $(element);
      const source = (image.attr('data-src') ?? image.attr('src') ?? '').trim();
      if (!source) return;
      pages.push({ index: pages.length, imageUrl: this.absUrl(source) });
    });
    return pages;
  }
}

export default DassouscanScraper;
