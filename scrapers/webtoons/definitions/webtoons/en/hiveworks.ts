import type { CheerioAPI } from 'cheerio';
import { BaseScraper } from '../../../engine/base';
import type { Manga, Chapter, Page, SearchResult } from '../../../engine/types';

const DAYS = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'];

export class HiveworksScraper extends BaseScraper {
  readonly name = 'Hiveworks Comics';
  readonly baseUrl = 'https://hiveworkscomics.com';
  readonly lang = 'en';

  private isUnsupported(href: string): boolean {
    return href.includes('sparklermonthly.com') || href.includes('explosm.net')
      || href.includes('johnnywander.com') || href.includes('dumbingofage.com');
  }

  private parseListing($: CheerioAPI, selector: string): Manga[] {
    const mangas: Manga[] = [];
    $(selector).each((_i, el) => {
      const $el = $(el);
      const a = $el.find('a.comiclink').first();
      const href = a.attr('href') ?? '';
      if (!href || this.isUnsupported(href)) return;
      const title = $el.find('h1').first().text().trim();
      if (!title) return;
      const artist = $el.find('h2').first().text().replace(/^by\s*/i, '').trim();
      const genres = $el.find('div.comicrating').toArray()
        .map(element => $(element).text().trim())
        .filter(Boolean);
      mangas.push({
        title,
        url: this.absUrl(href),
        thumbnailUrl: this.absUrl($el.find('img').first().attr('src') ?? ''),
        author: artist || undefined,
        artist: artist || undefined,
        description: $el.find('div.description').first().text().trim() || undefined,
        genre: genres.join(', ') || undefined,
        lang: this.lang,
      });
    });
    return mangas;
  }

  private parseOriginal($: CheerioAPI, el: any): Manga | null {
    const $el = $(el);
    const header = $el.find('div.header').first().text().trim();
    const split = header.toLowerCase().lastIndexOf(' by ');
    const title = split >= 0 ? header.slice(0, split).trim() : header;
    const author = split >= 0 ? header.slice(split + 4).trim() : '';
    const href = $el.find('a').first().attr('href') ?? '';
    if (!title || !href) return null;
    const images = $el.find('img');
    const cover = images.eq(1).attr('src') ?? images.first().attr('src') ?? '';
    return {
      title,
      url: this.absUrl(href),
      thumbnailUrl: this.absUrl(cover),
      author: author || undefined,
      artist: author || undefined,
      description: $el.find('div.description').first().text().trim() || undefined,
      lang: this.lang,
    };
  }

  async getPopular(): Promise<SearchResult> {
    const res = await this.get(this.baseUrl);
    const $ = this.$(res.data);
    return { mangas: this.parseListing($, 'div.comicblock'), hasNextPage: false };
  }

  async getLatest(): Promise<SearchResult> {
    const day = DAYS[new Date().getDay()];
    const res = await this.get(`${this.baseUrl}/home/update-day/${day}`);
    const $ = this.$(res.data);
    return { mangas: this.parseListing($, 'div.comicblock'), hasNextPage: false };
  }

  async getSearch(query: string): Promise<SearchResult> {
    const q = query.trim().toLowerCase();
    const targets: Array<{ url: string; originals: boolean }> = [
      { url: this.baseUrl, originals: false },
      { url: `${this.baseUrl}/completed`, originals: false },
      { url: `${this.baseUrl}/hiatus`, originals: false },
      { url: `${this.baseUrl}/kids`, originals: false },
      { url: `${this.baseUrl}/originals`, originals: true },
    ];
    const pages = await Promise.all(targets.map(async (target) => {
      const res = await this.get(target.url);
      const $ = this.$(res.data);
      const selector = target.originals ? 'div.originalsblock' : 'div.comicblock';
      return $(selector).toArray()
        .filter(el => !q || $(el).text().toLowerCase().includes(q))
        .map(el => target.originals ? this.parseOriginal($, el) : this.parseCard($, el))
        .filter((manga): manga is Manga => manga !== null);
    }));
    const seen = new Set<string>();
    const mangas = pages.flat().filter((manga) => {
      if (seen.has(manga.url)) return false;
      seen.add(manga.url);
      return true;
    });
    mangas.sort((a, b) => a.title.localeCompare(b.title, 'en', { sensitivity: 'base' }) || a.url.localeCompare(b.url));
    return { mangas, hasNextPage: false };
  }

  private parseCard($: CheerioAPI, el: any): Manga | null {
    const $el = $(el);
    const a = $el.find('a.comiclink').first();
    const href = a.attr('href') ?? '';
    if (!href || this.isUnsupported(href)) return null;
    const title = $el.find('h1').first().text().trim();
    if (!title) return null;
    const artist = $el.find('h2').first().text().replace(/^by\s*/i, '').trim();
    return {
      title,
      url: this.absUrl(href),
      thumbnailUrl: this.absUrl($el.find('img').first().attr('src') ?? ''),
      author: artist || undefined,
      artist: artist || undefined,
      description: $el.find('div.description').first().text().trim() || undefined,
      lang: this.lang,
    };
  }

  async getMangaDetails(mangaUrl: string): Promise<Partial<Manga>> {
    const res = await this.get(this.baseUrl);
    const $ = this.$(res.data);
    const $block = $('div.comicblock').filter((_i: number, el: any) => {
      const href = $(el).find('a.comiclink').first().attr('href') ?? '';
      return href === mangaUrl || this.absUrl(href) === mangaUrl
        || href.replace(/[?#].*$/, '') === mangaUrl.replace(/[?#].*$/, '');
    }).first();
    if ($block.length) {
      const card = this.parseCard($, $block);
      if (card) return card;
    }
    const res2 = await this.get(mangaUrl);
    const $2 = this.$(res2.data);
    return {
      title: $2('h1').first().text().trim() || $2('title').text().trim() || '',
      url: mangaUrl,
      thumbnailUrl: $2('link[rel=icon]').attr('href') || $2('img').first()?.attr('src') || '',
      description: $2('meta[name=description]').attr('content') || undefined,
      author: $2('meta[name=author]').attr('content') || undefined,
      lang: this.lang,
    };
  }

  async getChapterList(mangaUrl: string): Promise<Chapter[]> {
    const res = await this.get(mangaUrl);
    const $ = this.$(res.data);
    const chapters: Chapter[] = [];
    $('select[name=comic] option').each((_i: number, el: any) => {
      const href = $(el).attr('value') ?? '';
      const name = $(el).text().trim();
      if (name && href) chapters.push({ name, url: this.absUrl(href) });
    });
    if (chapters.length > 0) return chapters;
    $('a[href*="comic/archive"], a[href*="archive"]').each((_i: number, el: any) => {
      const href = $(el).attr('href') ?? '';
      const name = $(el).text().trim();
      if (name && href) chapters.push({ name, url: this.absUrl(href) });
    });
    return chapters;
  }

  async getPageList(chapterUrl: string): Promise<Page[]> {
    const res = await this.get(chapterUrl);
    const $ = this.$(res.data);
    const pages: Page[] = [];
    $('div#cc-comicbody img').each((i: number, el: any) => {
      const src = $(el).attr('src') ?? '';
      if (src) pages.push({ index: i, imageUrl: this.absUrl(src) });
    });
    return pages;
  }
}
