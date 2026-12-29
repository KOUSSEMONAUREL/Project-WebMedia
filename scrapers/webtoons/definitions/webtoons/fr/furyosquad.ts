import { BaseScraper } from '../../../engine/base';
import type { Manga, Chapter, Page, SearchResult } from '../../../engine/types';

const FRENCH_MONTHS: Record<string, number> = {
  janvier: 0, février: 1, fevrier: 1, mars: 2, avril: 3, mai: 4, juin: 5,
  juillet: 6, août: 7, aout: 7, septembre: 8, octobre: 9, novembre: 10, décembre: 11, decembre: 11,
};

export class FuryosquadScraper extends BaseScraper {
  readonly name = 'FuryoSquad';
  readonly baseUrl = 'https://www.furyosociety.com';
  readonly lang = 'fr';

  private parseList($: ReturnType<BaseScraper['$']>, selector: string, linkSelector: string): Manga[] {
    const mangas: Manga[] = [];
    const seen = new Set<string>();
    $(selector).each((_i, el) => {
      const $el = $(el);
      const link = $el.find(linkSelector).first();
      const href = link.attr('href')?.trim();
      if (!href) return;
      const url = this.absUrl(href);
      if (seen.has(url)) return;
      const title = $el.find('span.fs-comic-title a').first().text().trim();
      if (!title) return;
      seen.add(url);
      mangas.push({
        title,
        url,
        thumbnailUrl: this.absUrl($el.find('img').first().attr('src') ?? ''),
        lang: this.lang,
      });
    });
    return mangas;
  }

  async getPopular(): Promise<SearchResult> {
    const res = await this.get('/mangas');
    const $ = this.$(res.data as string);
    const mangas = this.parseList($, 'div#fs-tous div.fs-card-body', 'div.fs-card-img-container a');
    return { mangas, hasNextPage: false };
  }

  async getLatest(): Promise<SearchResult> {
    const res = await this.get('/');
    const $ = this.$(res.data as string);
    const mangas = this.parseList($, 'table.table-striped tr', 'span.fs-comic-title a');
    return { mangas, hasNextPage: false };
  }

  async getSearch(query: string): Promise<SearchResult> {
    const needle = query.trim().toLowerCase();
    const popular = await this.getPopular();
    return {
      mangas: popular.mangas.filter(manga => manga.title.toLowerCase().includes(needle)),
      hasNextPage: false,
    };
  }

  async getMangaDetails(mangaUrl: string): Promise<Partial<Manga>> {
    const res = await this.get(mangaUrl);
    const $ = this.$(res.data as string);
    const title = $('h1.fs-comic-title').first().text().trim();
    let author = '';
    let artist = '';
    let genre = '';
    $('div.comic-info p.fs-comic-label').each((_i, el) => {
      const $el = $(el);
      const label = $el.text().trim().toLowerCase();
      const value = $el.next().text().trim();
      if (label === 'scénario') author = value;
      if (label === 'dessins') artist = value;
      if (label === 'genre') genre = value;
    });
    return {
      title,
      url: this.absUrl(mangaUrl),
      thumbnailUrl: this.absUrl($('div.comic-info img.comic-cover').first().attr('src') ?? ''),
      description: $('div.fs-comic-description').first().text().trim() || undefined,
      author: author || undefined,
      artist: artist || undefined,
      genre: genre || undefined,
      lang: this.lang,
    };
  }

  async getChapterList(mangaUrl: string): Promise<Chapter[]> {
    const res = await this.get(mangaUrl);
    const $ = this.$(res.data as string);
    return $('div.fs-chapter-list div.element.desktop').toArray().map(el => {
      const $el = $(el);
      const link = $el.find('div.title a').first();
      const href = link.attr('href')?.trim() ?? '';
      return {
        name: link.attr('title')?.trim() || link.text().trim(),
        url: this.absUrl(href),
        dateUpload: this.parseChapterDate($el.find('div.meta_r').first().text().trim()) || undefined,
      };
    }).filter(chapter => Boolean(chapter.url));
  }

  async getPageList(chapterUrl: string): Promise<Page[]> {
    const res = await this.get(chapterUrl);
    const $ = this.$(res.data as string);
    return $('div.fs-read img[id]').toArray()
      .map((el, index) => ({ index, imageUrl: this.absUrl($(el).attr('src') ?? '') }))
      .filter(page => Boolean(page.imageUrl));
  }

  private parseChapterDate(text: string): number {
    if (!text) return 0;
    const lower = text.toLowerCase();
    if (lower.startsWith('aujourd')) {
      const d = new Date();
      d.setHours(0, 0, 0, 0);
      return d.getTime();
    }
    if (lower.startsWith('hier')) {
      const d = new Date();
      d.setDate(d.getDate() - 1);
      d.setHours(0, 0, 0, 0);
      return d.getTime();
    }
    if (lower.startsWith('avant-hier')) {
      const d = new Date();
      d.setDate(d.getDate() - 2);
      d.setHours(0, 0, 0, 0);
      return d.getTime();
    }
    const relative = /il y a (\d+)\s+(\w+)/i.exec(lower);
    if (relative) {
      const value = Number(relative[1]);
      const unit = relative[2];
      const d = new Date();
      if (unit.startsWith('minute')) d.setMinutes(d.getMinutes() - value);
      else if (unit.startsWith('heure')) d.setHours(d.getHours() - value);
      else if (unit.startsWith('jour')) d.setDate(d.getDate() - value);
      else if (unit.startsWith('semaine')) d.setDate(d.getDate() - value * 7);
      else if (unit.startsWith('mois')) d.setMonth(d.getMonth() - value);
      else if (unit.startsWith('an') || unit.startsWith('année')) d.setFullYear(d.getFullYear() - value);
      else return 0;
      return d.getTime();
    }
    const date = /(\d{1,2})\s+([a-zéû]+)\s+(\d{4})/i.exec(lower);
    if (date) {
      const month = FRENCH_MONTHS[date[2]];
      if (month !== undefined) return new Date(Number(date[3]), month, Number(date[1])).getTime();
    }
    const parsed = new Date(text);
    return Number.isNaN(parsed.getTime()) ? 0 : parsed.getTime();
  }
}
