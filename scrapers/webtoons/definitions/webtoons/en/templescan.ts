import { BaseScraper } from '../../../engine/base';
import type { Chapter, Manga, MangaStatus, Page, SearchResult } from '../../../engine/types';
import { extractNextJsHtml, isJsonObject } from '../../../engine/nextjs';
import type { Json, JsonObject } from '../../../engine/nextjs';

const EARLY_ACCESS_MS = 24 * 60 * 60 * 1000;
const CHAPTER_NUMBER_REGEX = /(\d+(?:\.\d+)?)/;

function asString(value: Json | undefined): string | undefined {
  return typeof value === 'string' ? value : undefined;
}

function asNumber(value: Json | undefined): number | undefined {
  return typeof value === 'number' && Number.isFinite(value) ? value : undefined;
}

function asObjects(value: Json | undefined): JsonObject[] {
  return Array.isArray(value) ? value.filter(isJsonObject) : [];
}

function splitPipeList(value: string | undefined): string[] {
  if (!value) return [];
  return value.split('|').map((part) => part.trim()).filter(Boolean);
}

function parseStatus(value: string | undefined): MangaStatus {
  const status = value?.trim().toLowerCase();
  if (status === 'ongoing') return 1;
  if (status === 'completed') return 0;
  if (status === 'canceled' || status === 'cancelled' || status === 'dropped') return 2;
  if (status === 'hiatus') return 3;
  return undefined;
}

function isSeriesDetail(value: Json): boolean {
  if (!isJsonObject(value)) return false;
  return typeof value.description === 'string'
    && Array.isArray(value.Chapter)
    && typeof value.series_slug === 'string';
}

function isReaderPage(value: Json): boolean {
  if (!isJsonObject(value)) return false;
  return typeof value.token === 'string' && typeof value.chapterName === 'string';
}

export class TempleScanScraper extends BaseScraper {
  readonly name = 'Temple Scan';
  readonly baseUrl = 'https://templecomic.com';
  readonly lang = 'en';

  private async fetchCatalog(query: string, page: number, sort?: string): Promise<SearchResult> {
    const params: Record<string, string | number> = {};
    if (sort) params.sort = sort;
    const trimmedQuery = query.trim();
    if (trimmedQuery) params.search = trimmedQuery;
    if (page > 1) params.page = page;

    const res = await this.get(`${this.baseUrl}/comics`, { params });
    const $ = this.$(String(res.data));
    const mangas: Manga[] = [];
    for (const element of $('a[data-catalog-card]').toArray()) {
      const card = $(element);
      const href = card.attr('href') || '';
      const title = card.find('h3').first().text().trim();
      if (!href || !title) continue;
      const image = card.find('img').first();
      const thumbnailUrl = image.attr('src') || image.attr('data-src') || '';
      mangas.push({
        title,
        url: href,
        thumbnailUrl: thumbnailUrl ? this.absUrl(thumbnailUrl) : '',
        lang: this.lang,
      });
    }
    const hasNextPage = $('nav a').toArray().some((element) => $(element).text().trim() === 'Next page');
    return { mangas, hasNextPage };
  }

  async getPopular(page = 1): Promise<SearchResult> {
    return this.fetchCatalog('', page, 'views');
  }

  async getLatest(page = 1): Promise<SearchResult> {
    return this.fetchCatalog('', page, 'update');
  }

  async getSearch(query: string, page = 1): Promise<SearchResult> {
    return this.fetchCatalog(query, page);
  }

  private slugFromUrl(url: string): string | null {
    try {
      const parsed = new URL(url, this.baseUrl);
      const parts = parsed.pathname.split('/').filter(Boolean);
      if (parts[0] !== 'comic' || !parts[1]) return null;
      return parts[1];
    } catch {
      const parts = url.split('?')[0].split('/').filter(Boolean);
      return parts[0] === 'comic' && parts[1] ? parts[1] : null;
    }
  }

  private async fetchSeries(mangaUrl: string): Promise<{ slug: string; series: JsonObject } | null> {
    const slug = this.slugFromUrl(mangaUrl);
    if (!slug) return null;
    const res = await this.get(`${this.baseUrl}/comic/${slug}`);
    const series = extractNextJsHtml(String(res.data), isSeriesDetail);
    if (!isJsonObject(series) || series.series_slug !== slug) return null;
    return { slug, series };
  }

  private nextImageUrl(thumbnail: string | undefined): string {
    if (!thumbnail) return '';
    const query = new URLSearchParams({ url: thumbnail, w: '384', q: '75' });
    return `${this.baseUrl}/_next/image?${query.toString()}`;
  }

  private seriesToManga(slug: string, series: JsonObject): Partial<Manga> {
    const description = asString(series.description)?.trim() || '';
    const tags = asObjects(series.tag_series)
      .map((entry) => isJsonObject(entry.tag) ? asString(entry.tag.name)?.trim() : undefined)
      .filter((name): name is string => Boolean(name));
    const adult = series.adult === true || tags.some((tag) => tag.toLowerCase() === '+18');
    const altNames = splitPipeList(asString(series.alternative_names));
    const descriptionParts: string[] = [];
    if (description) descriptionParts.push(description);
    if (altNames.length > 0) descriptionParts.push(`Alternative: ${altNames.join(' | ')}`);

    const genres: string[] = [];
    if (adult) genres.push('Adult');
    for (const tag of tags) {
      if (tag.toLowerCase() !== '+18' && !genres.includes(tag)) genres.push(tag);
    }

    const authors = splitPipeList(asString(series.author));
    const studio = asString(series.studio)?.trim();

    return {
      title: asString(series.title)?.trim() || slug,
      url: `/comic/${slug}`,
      thumbnailUrl: this.nextImageUrl(asString(series.thumbnail)),
      author: authors.length > 0 ? authors.join(', ') : undefined,
      artist: studio || undefined,
      description: descriptionParts.join('\n\n') || undefined,
      genre: genres.length > 0 ? genres.join(', ') : undefined,
      status: parseStatus(asString(series.status)),
      lang: this.lang,
    };
  }

  async getMangaDetails(mangaUrl: string): Promise<Partial<Manga>> {
    const fetched = await this.fetchSeries(mangaUrl);
    if (!fetched) return { url: mangaUrl, lang: this.lang };
    return this.seriesToManga(fetched.slug, fetched.series);
  }

  async getChapterList(mangaUrl: string): Promise<Chapter[]> {
    const fetched = await this.fetchSeries(mangaUrl);
    if (!fetched) return [];
    const now = Date.now();
    const chapters: Chapter[] = [];

    for (const entry of asObjects(fetched.series.Chapter)) {
      const chapterSlug = asString(entry.chapter_slug)?.trim();
      const chapterName = asString(entry.chapter_name)?.trim();
      if (!chapterSlug || !chapterName) continue;

      const price = asNumber(entry.price) ?? 0;
      const createdText = asString(entry.created_at);
      const createdAt = createdText ? Date.parse(createdText) : Number.NaN;
      const locked = price > 0 && (Number.isNaN(createdAt) || createdAt + EARLY_ACCESS_MS > now);
      if (locked) continue;

      const title = asString(entry.chapter_title)?.trim();
      const numberMatch = CHAPTER_NUMBER_REGEX.exec(chapterName || chapterSlug);
      const chapterNumber = numberMatch ? Number(numberMatch[1]) : undefined;
      chapters.push({
        name: title ? `${chapterName}: ${title}` : chapterName,
        url: `/comic/${fetched.slug}/${chapterSlug}`,
        chapterNumber: Number.isFinite(chapterNumber) ? chapterNumber : undefined,
        dateUpload: Number.isFinite(createdAt) ? createdAt : undefined,
      });
    }

    return chapters;
  }

  async getPageList(chapterUrl: string): Promise<Page[]> {
    const url = this.absUrl(chapterUrl);
    const res = await this.get(url);
    const reader = extractNextJsHtml(String(res.data), isReaderPage);
    if (!isJsonObject(reader)) return [];
    const token = asString(reader.token);
    if (!token) return [];

    const apiRes = await this.get(`${this.baseUrl}/api/chapter-images`, {
      params: { t: token },
      headers: {
        Accept: 'application/json, text/plain, */*',
        Referer: url,
        'Sec-Fetch-Dest': 'empty',
        'Sec-Fetch-Mode': 'cors',
        'Sec-Fetch-Site': 'same-origin',
      },
    });
    const data = typeof apiRes.data === 'string' ? JSON.parse(apiRes.data) as Json : apiRes.data as Json;
    if (!isJsonObject(data) || !Array.isArray(data.images)) return [];
    return data.images
      .filter((image): image is string => typeof image === 'string' && image.length > 0)
      .map((imageUrl, index) => ({ index, imageUrl }));
  }
}

export default TempleScanScraper;
