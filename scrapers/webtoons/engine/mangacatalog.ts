import { BaseScraper } from './base';
import type { Manga, Chapter, Page, SearchResult } from './types';

type MangaCatalogEntry = { name: string; slug: string };

export abstract class MangaCatalogScraper extends BaseScraper {
  override readonly name: string;
  override readonly baseUrl: string;
  override readonly lang: string;

  protected sourceList: MangaCatalogEntry[] = [];

  constructor(name: string, baseUrl: string, lang: string) {
    super();
    this.name = name;
    this.baseUrl = baseUrl.replace(/\/$/, '');
    this.lang = lang;
  }

  protected mangaSlug(url: string): string {
    return url.replace(/\/+$/, '').split('/').pop() || '';
  }

  protected mangaUrl(url: string): string {
    return `${this.baseUrl}/manga/${this.mangaSlug(url)}/`;
  }

  protected chapterUrl(url: string): string {
    let path = url;
    if (url.startsWith('http')) {
      try {
        path = new URL(url).pathname;
      } catch {
        path = url;
      }
    }
    return `${this.baseUrl}${path}`;
  }

  private toManga({ name, slug }: MangaCatalogEntry): Manga {
    return {
      title: name,
      url: this.mangaUrl(slug),
      thumbnailUrl: '',
      lang: this.lang,
    };
  }

  async getPopular(_page = 1): Promise<SearchResult> {
    return {
      mangas: this.sourceList.map(entry => this.toManga(entry)),
      hasNextPage: false,
    };
  }

  async getLatest(_page = 1): Promise<SearchResult> {
    throw new Error('MangaCatalog: latest not implemented');
  }

  async getSearch(query: string, _page = 1): Promise<SearchResult> {
    const slugQuery = query.trim().replace(/ /g, '-').toLowerCase();
    const mangas = this.sourceList
      .filter(
        ({ name, slug }) =>
          name.toLowerCase().includes(query.toLowerCase()) ||
          slug.toLowerCase().includes(slugQuery),
      )
      .map(entry => this.toManga(entry));
    return { mangas, hasNextPage: false };
  }

  async getMangaDetails(mangaUrl: string): Promise<Partial<Manga>> {
    const url = this.mangaUrl(mangaUrl);
    const res = await this.get(url);
    const $ = this.$(res.data);
    const series = $('section.series-overview').first();
    if (series.length) {
      const statusLabel = series
        .find('.series-facts dt')
        .filter((_, el) => $(el).text().trim().toLowerCase() === 'status')
        .first()
        .next('dd')
        .text()
        .trim()
        .toLowerCase();
      return {
        title: series.find('h1').first().text().trim(),
        url,
        thumbnailUrl: this.absUrl(series.find('.series-cover img').first().attr('src') || ''),
        lang: this.lang,
        description: series.find('.series-description').first().text().trim() || undefined,
        genre:
          series
            .find('.genre-list a')
            .map((_, el) => $(el).text().trim())
            .get()
            .filter(Boolean)
            .join(', ') || undefined,
        status: statusLabel === 'publishing' ? 1 : statusLabel === 'finished' ? 0 : 3,
      };
    }
    const title = $('div.container > h1').first().text().trim();
    const info = $('div.bg-bg-secondary > div.px-6 > div.flex-col').first().text();
    const description = info.includes('Description')
      ? info.substring(info.indexOf('Description') + 'Description'.length).trim()
      : info.trim();
    const thumbnailUrl = this.absUrl($('div.flex > img').first().attr('src') || '');
    return {
      title,
      url,
      thumbnailUrl,
      lang: this.lang,
      description: description || undefined,
    };
  }

  async getChapterList(mangaUrl: string): Promise<Chapter[]> {
    const res = await this.get(this.mangaUrl(mangaUrl));
    const $ = this.$(res.data);
    const selector = 'div.w-full > div.bg-bg-secondary > div.grid, #chapter-entries li[data-chapter-entry] > a';
    return $(selector)
      .toArray()
      .map(el => {
        const $el = $(el);
        if ($el.attr('href') !== undefined) {
          const name = $el.find('.chapter-row-copy').first().text().trim() || $el.text().trim();
          const rawDate = $el.find('time').first().attr('datetime');
          const parsed = rawDate ? Date.parse(rawDate) : NaN;
          const chapter: Chapter = {
            name,
            url: this.absUrl($el.attr('href') || ''),
          };
          if (!Number.isNaN(parsed)) chapter.dateUpload = parsed;
          return chapter;
        }
        const $link = $el.find('.col-span-4 > a').first();
        const name1 = $link.text().trim();
        const name2 = $el.find('.text-xs:not(a)').first().text().trim();
        const name = name2 ? `${name1} - ${name2}` : name1;
        const url = this.absUrl($link.attr('href') || '');
        return { name, url };
      });
  }

  async getPageList(chapterUrl: string): Promise<Page[]> {
    const res = await this.get(this.chapterUrl(chapterUrl));
    const $ = this.$(res.data);
    return $('img.js-page:not(noscript img), img.pages__img, figure.page-slot > img')
      .toArray()
      .map((el, index) => {
        const $img = $(el);
        const src = $img.attr('data-src') || $img.attr('src') || '';
        return {
          index,
          imageUrl: this.absUrl(src),
        };
      });
  }
}
