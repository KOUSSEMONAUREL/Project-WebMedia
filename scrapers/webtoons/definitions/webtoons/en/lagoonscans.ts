import type { CheerioAPI } from 'cheerio';
import { BaseScraper } from '../../../engine/base';
import type { Chapter, Manga, Page, SearchResult } from '../../../engine/types';

interface CatalogueGenre {
  name: string;
  url: string;
  count: number;
  id: number;
}

interface CatalogueSeries {
  title: string;
  altTitles: string;
  url: string;
  thumbnail: string;
  genreIds: Set<number>;
  rating: number;
  updatedAt: number;
  addedAt: number;
  status: string;
  type: string;
  searchText: string;
}

interface Catalogue {
  bucket: number;
  genres: CatalogueGenre[];
  series: CatalogueSeries[];
}

const PAGE_SIZE = 40;
const CATALOGUE_CACHE_BUCKET_MS = 300_000;
const COMBINING_DIACRITICS_REGEX = /[\u0300-\u036f]/g;
const APOSTROPHE_REGEX = /['’`]/g;
const NON_ALPHANUMERIC_REGEX = /[^\p{L}\p{N}]+/gu;
const WHITESPACE_REGEX = /\s+/;

function asArray(value: unknown): unknown[] {
  return Array.isArray(value) ? value : [];
}

function asRecord(value: unknown): Record<string, unknown> | null {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;
}

function asString(value: unknown): string {
  if (typeof value === 'string') return value;
  if (value === null || value === undefined) return '';
  return String(value);
}

function asNumber(value: unknown): number {
  const result = Number(value);
  return Number.isFinite(result) ? result : 0;
}

function normalizeSearch(value: string): string {
  return value
    .normalize('NFKD')
    .replace(COMBINING_DIACRITICS_REGEX, '')
    .toLowerCase()
    .replace(APOSTROPHE_REGEX, '')
    .replace(NON_ALPHANUMERIC_REGEX, ' ')
    .trim();
}

export class LagoonScansScraper extends BaseScraper {
  readonly name = 'Lagoon Scans';
  readonly baseUrl = 'https://lagoonscans.com';
  readonly lang = 'en';

  private catalogue: Catalogue | null = null;

  private normalizeUrl(url: string): string {
    try {
      const parsed = new URL(url, this.baseUrl);
      if (parsed.hostname === 'lagoonscans.net' || parsed.hostname === 'lagoonscans.com') {
        return `${this.baseUrl}${parsed.pathname}${parsed.search}`;
      }
      return parsed.toString();
    } catch {
      return this.absUrl(url);
    }
  }

  private async fetchCatalogue(): Promise<Catalogue> {
    const bucket = Math.floor(Date.now() / CATALOGUE_CACHE_BUCKET_MS);
    if (this.catalogue?.bucket === bucket) return this.catalogue;

    const res = await this.get(`${this.baseUrl}/wp-content/uploads/lagoon/all.js?t=${bucket}`);
    const raw = typeof res.data === 'string' ? JSON.parse(res.data) as unknown : res.data as unknown;
    const root = asRecord(raw) ?? {};

    const genres: CatalogueGenre[] = asArray(root.genres).map((entry) => {
      const values = asArray(entry);
      return {
        name: asString(values[0]),
        url: asString(values[1]),
        count: asNumber(values[2]),
        id: asNumber(values[3]),
      };
    });

    const series: CatalogueSeries[] = asArray(root.series).map((entry) => {
      const values = asArray(entry);
      const title = asString(values[1]);
      const altTitles = asString(values[2]);
      const genreIds = new Set<number>();
      for (const indexValue of asArray(values[7])) {
        const genre = genres[asNumber(indexValue)];
        if (genre && genre.id > 0) genreIds.add(genre.id);
      }
      return {
        title,
        altTitles,
        url: asString(values[5]),
        thumbnail: asString(values[8]) || asString(values[6]),
        genreIds,
        rating: asNumber(values[9]),
        updatedAt: asNumber(values[4]),
        addedAt: asNumber(values[13]),
        status: asString(values[11]),
        type: asString(values[12]),
        searchText: normalizeSearch(`${title} ${altTitles}`),
      };
    }).filter((entry) => entry.title.length > 0);

    this.catalogue = { bucket, genres, series };
    return this.catalogue;
  }

  private toManga(series: CatalogueSeries): Manga {
    return {
      title: series.title,
      url: this.normalizeUrl(series.url),
      thumbnailUrl: series.thumbnail,
      lang: this.lang,
    };
  }

  private paginate(series: CatalogueSeries[], page: number): SearchResult {
    const start = (page - 1) * PAGE_SIZE;
    return {
      mangas: series.slice(start, start + PAGE_SIZE).map((entry) => this.toManga(entry)),
      hasNextPage: start + PAGE_SIZE < series.length,
    };
  }

  async getPopular(page = 1): Promise<SearchResult> {
    const catalogue = await this.fetchCatalogue();
    const sorted = [...catalogue.series].sort((a, b) =>
      b.rating - a.rating || b.updatedAt - a.updatedAt,
    );
    return this.paginate(sorted, page);
  }

  async getLatest(page = 1): Promise<SearchResult> {
    const catalogue = await this.fetchCatalogue();
    const sorted = [...catalogue.series].sort((a, b) => b.addedAt - a.addedAt);
    return this.paginate(sorted, page);
  }

  async getSearch(query: string, page = 1): Promise<SearchResult> {
    const catalogue = await this.fetchCatalogue();
    const tokens = normalizeSearch(query).split(WHITESPACE_REGEX).filter(Boolean);
    const filtered = tokens.length === 0
      ? catalogue.series
      : catalogue.series.filter((entry) => tokens.every((token) => entry.searchText.includes(token)));
    const sorted = [...filtered].sort((a, b) => b.updatedAt - a.updatedAt);
    return this.paginate(sorted, page);
  }

  private dtValue($: CheerioAPI, root: ReturnType<CheerioAPI>, label: string): string {
    let value = '';
    root.find('dl > div').each((_, element) => {
      const row = $(element);
      if (row.find('dt').first().text().trim().toLowerCase() === label.toLowerCase()) {
        value = row.find('dd').first().text().trim();
      }
    });
    return value;
  }

  private imageAttr(element: ReturnType<CheerioAPI>): string {
    return (
      element.attr('data-lazy-src') ||
      element.attr('data-src') ||
      element.attr('data-cfsrc') ||
      element.attr('src') ||
      ''
    );
  }

  async getMangaDetails(mangaUrl: string): Promise<Partial<Manga>> {
    const url = this.normalizeUrl(mangaUrl);
    const res = await this.get(url);
    const $ = this.$(String(res.data));
    const root = $('#lgs').length > 0 ? $('#lgs').first() : $('body');

    const title = $('#ti h1').first().text().trim() || root.find('h1').first().text().trim();
    const description = $('#syn').first().text().trim();
    const altName = $('#ti .al').first().text().trim();
    const type = this.dtValue($, root, 'Type');
    const statusText = this.dtValue($, root, 'Status').toLowerCase();
    const genreList = $('#ti .gn a').toArray().map((element) => $(element).text().trim()).filter(Boolean);
    if (type) genreList.push(type);

    const descriptionParts: string[] = [];
    if (description) descriptionParts.push(description);
    if (altName) descriptionParts.push(`Alternative: ${altName}`);

    const thumbnail = this.imageAttr($('img.cvr').first());

    const status = statusText === 'ongoing' ? 1
      : statusText === 'completed' || statusText === 'complete' ? 0
      : statusText === 'hiatus' ? 3
      : statusText === 'cancelled' || statusText === 'canceled' || statusText === 'dropped' ? 2
      : undefined;

    return {
      title: title || undefined,
      url,
      thumbnailUrl: thumbnail ? this.normalizeUrl(thumbnail) : '',
      description: descriptionParts.join('\n\n') || undefined,
      author: this.dtValue($, root, 'Author') || undefined,
      artist: this.dtValue($, root, 'Artist') || undefined,
      genre: genreList.length > 0 ? [...new Set(genreList)].join(', ') : undefined,
      status,
      lang: this.lang,
    };
  }

  async getChapterList(mangaUrl: string): Promise<Chapter[]> {
    const url = this.normalizeUrl(mangaUrl);
    const res = await this.get(url);
    const $ = this.$(String(res.data));
    return $('#cl li').toArray().map((element) => {
      const item = $(element);
      const link = item.find('a[href]').first();
      const href = link.attr('href') || '';
      const name = item.find('.n').first().text().trim() || link.text().trim();
      const numberText = item.attr('data-n') ?? '';
      const chapterNumber = numberText === '' ? undefined : Number(numberText);
      const dateText = item.find('time[datetime]').first().attr('datetime');
      const dateUpload = dateText ? Date.parse(dateText) : Number.NaN;
      return {
        name,
        url: this.normalizeUrl(href),
        chapterNumber: Number.isFinite(chapterNumber) ? chapterNumber : undefined,
        dateUpload: Number.isFinite(dateUpload) ? dateUpload : undefined,
      };
    }).filter((chapter) => chapter.name.length > 0 && chapter.url.length > 0);
  }

  async getPageList(chapterUrl: string): Promise<Page[]> {
    const url = this.normalizeUrl(chapterUrl);
    const res = await this.get(url);
    const html = String(res.data);
    const match = /"images"\s*:\s*(\[[\s\S]*?\])/.exec(html);
    if (match) {
      try {
        const images = JSON.parse(match[1]) as unknown;
        if (Array.isArray(images)) {
          const pages = images
            .filter((image): image is string => typeof image === 'string' && image.length > 0)
            .map((image, index) => ({ index, imageUrl: this.normalizeUrl(image) }));
          if (pages.length > 0) return pages;
        }
      } catch (error) {
        if (!(error instanceof SyntaxError)) throw error;
      }
    }

    const $ = this.$(html);
    return $('#readerarea img').toArray()
      .map((element) => this.imageAttr($(element)))
      .filter((imageUrl) => imageUrl.length > 0)
      .map((imageUrl, index) => ({ index, imageUrl: this.normalizeUrl(imageUrl) }));
  }
}

export default LagoonScansScraper;
