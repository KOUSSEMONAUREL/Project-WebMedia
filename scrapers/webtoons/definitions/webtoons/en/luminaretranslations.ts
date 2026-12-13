import { BaseScraper } from '../../../engine/base';
import type { Manga, Chapter, Page, SearchResult } from '../../../engine/types';
import type * as cheerio from 'cheerio';

interface SeriesCard {
  url: string;
  title: string;
  thumbnailUrl: string;
  search: string;
  views: number;
  updated: number;
}

interface ChapterDate {
  id: number;
  date_gmt: string;
}

type CheerioSelection = ReturnType<cheerio.CheerioAPI>;

export class LuminareTranslationsScraper extends BaseScraper {
  readonly name = 'Luminare Translations';
  readonly baseUrl = 'https://luminaretranslations.com';
  readonly lang = 'en';

  async getPopular(page = 1): Promise<SearchResult> {
    return this.listSeries(page, (a, b) => b.views - a.views);
  }

  async getLatest(page = 1): Promise<SearchResult> {
    return this.listSeries(page, (a, b) => b.updated - a.updated);
  }

  async getSearch(query: string, page = 1): Promise<SearchResult> {
    const term = query.trim().toLowerCase();
    return this.listSeries(page, (a, b) => b.views - a.views, term ? card => card.search.includes(term) : undefined);
  }

  async getMangaDetails(mangaUrl: string): Promise<Partial<Manga>> {
    const seriesUrl = this.seriesUrl(mangaUrl);
    const res = await this.get(seriesUrl);
    const $ = this.$(res.data);
    const facts = this.facts($);
    const genres = [facts['Type'], ...this.texts($('.series-info .tag-row a'))].filter(Boolean);
    return {
      title: $('.series-info h1').first().text().trim(),
      url: seriesUrl,
      thumbnailUrl: this.largestImage($('.series-cover img').first())
        || this.absUrl($('meta[property=og:image]').first().attr('content') || ''),
      description: $('#synopsis .text').first().text().trim() || undefined,
      author: facts['Author'] || undefined,
      artist: facts['Illustrator'] || undefined,
      genre: genres.join(', ') || undefined,
      status: this.statusOf(facts['Status']),
      lang: this.lang,
    };
  }

  async getChapterList(mangaUrl: string): Promise<Chapter[]> {
    const seriesUrl = this.seriesUrl(mangaUrl);
    const res = await this.get(seriesUrl);
    const $ = this.$(res.data);
    const slug = this.slugOf(seriesUrl);
    const rows = $('#vols li[data-id]');
    const ids: string[] = [];
    rows.each((_, el) => {
      const id = $(el).attr('data-id');
      if (id) ids.push(id);
    });
    const dates = await this.chapterDates(ids);
    const chapters: Chapter[] = [];
    rows.each((_, el) => {
      const row = $(el);
      const id = row.attr('data-id');
      if (!id) return;
      const parent = row.parent();
      const volume = parent.attr('id') === 'vol-all'
        ? ''
        : parent.closest('.volume').find('.vol-head .name').first().text().trim();
      const title = row.find('.ttl').first().text().trim();
      const numberText = (row.attr('data-text') || '').trim().split(/\s+/).pop() || '';
      const chapterNumber = Number.parseFloat(numberText);
      chapters.push({
        name: [volume, title].filter(Boolean).join(' - ') || `Chapter ${id}`,
        url: `${seriesUrl}${id}`,
        chapterNumber: Number.isNaN(chapterNumber) ? undefined : chapterNumber,
        dateUpload: dates.get(id),
      });
    });
    return chapters.sort((a, b) => (b.chapterNumber || 0) - (a.chapterNumber || 0));
  }

  async getPageList(chapterUrl: string): Promise<Page[]> {
    const res = await this.get(chapterUrl);
    const $ = this.$(res.data);
    const pages: Page[] = [];
    $('#r-content img[data-src]').each((_, el) => {
      const src = $(el).attr('data-src');
      if (src) pages.push({ index: pages.length, imageUrl: this.absUrl(src) });
    });
    return pages;
  }

  private async listSeries(
    page: number,
    compare: (a: SeriesCard, b: SeriesCard) => number,
    filter?: (card: SeriesCard) => boolean,
  ): Promise<SearchResult> {
    if (page > 1) return { mangas: [], hasNextPage: false };
    const res = await this.get('/series/');
    const $ = this.$(res.data);
    const cards: SeriesCard[] = [];
    $('a.s-card[data-type=manga]').each((_, el) => {
      const card = $(el);
      const href = card.attr('href') || '';
      const title = (card.find('.name').first().text() || card.attr('data-title') || '').trim();
      if (!href || !title) return;
      cards.push({
        url: this.absUrl(href),
        title,
        thumbnailUrl: this.largestImage(card.find('.cover img').first()),
        search: (card.attr('data-search') || title).toLowerCase(),
        views: Number(card.attr('data-views') || 0),
        updated: Number(card.attr('data-updated') || 0),
      });
    });
    const mangas: Manga[] = cards
      .filter(card => !filter || filter(card))
      .sort(compare)
      .map(card => ({ title: card.title, url: card.url, thumbnailUrl: card.thumbnailUrl, lang: this.lang }));
    return { mangas, hasNextPage: false };
  }

  private async chapterDates(ids: string[]): Promise<Map<string, number>> {
    const dates = new Map<string, number>();
    for (let i = 0; i < ids.length; i += 100) {
      const include = ids.slice(i, i + 100).join(',');
      const res = await this.get(`${this.baseUrl}/wp-json/wp/v2/chapter`, {
        params: { include, per_page: '100', _fields: 'id,date_gmt' },
      });
      const rows: ChapterDate[] = typeof res.data === 'string' ? JSON.parse(res.data) as ChapterDate[] : res.data as ChapterDate[];
      for (const row of rows) {
        const timestamp = Date.parse(`${row.date_gmt}Z`);
        if (!Number.isNaN(timestamp)) dates.set(String(row.id), timestamp);
      }
    }
    return dates;
  }

  private facts($: cheerio.CheerioAPI): Record<string, string> {
    const facts: Record<string, string> = {};
    $('.series-side dl.facts > div').each((_, el) => {
      const label = $(el).find('dt').first().text().trim();
      const value = $(el).find('dd').first().text().trim();
      if (label && value && value !== '—') facts[label] = value;
    });
    return facts;
  }

  private texts(selection: CheerioSelection): string[] {
    const values: string[] = [];
    selection.each((index) => {
      const text = selection.eq(index).text().trim();
      if (text) values.push(text);
    });
    return values;
  }

  private largestImage(image: CheerioSelection): string {
    const srcset = image.attr('srcset');
    if (srcset) {
      let best = '';
      let bestWidth = -1;
      for (const candidate of srcset.split(',')) {
        const [url, descriptor] = candidate.trim().split(/\s+/);
        if (!url) continue;
        const width = Number.parseInt((descriptor || '').replace(/w$/, ''), 10);
        const weight = Number.isNaN(width) ? 0 : width;
        if (weight > bestWidth) {
          best = url;
          bestWidth = weight;
        }
      }
      if (best) return this.absUrl(best);
    }
    return this.absUrl(image.attr('src') || '');
  }

  private seriesUrl(mangaUrl: string): string {
    const slug = this.slugOf(mangaUrl);
    return `${this.baseUrl}/series/${slug}/`;
  }

  private slugOf(mangaUrl: string): string {
    return mangaUrl.split('#')[0].split('/').filter(Boolean).pop() || '';
  }

  private statusOf(status: string | undefined): Manga['status'] {
    switch (status) {
      case 'Ongoing':
      case 'Translating':
        return 1;
      case 'Completed':
        return 0;
      case 'Cancelled':
      case 'Dropped':
        return 2;
      default:
        return 3;
    }
  }
}
