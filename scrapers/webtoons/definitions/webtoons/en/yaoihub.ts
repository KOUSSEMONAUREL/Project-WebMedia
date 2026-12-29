import type { CheerioAPI } from 'cheerio';
import { BaseScraper } from '../../../engine/base';
import { extractNextJsHtml, isJsonObject, type Json, type JsonObject } from '../../../engine/nextjs';
import type { Manga, MangaStatus, Chapter, Page, SearchResult } from '../../../engine/types';

/**
 * Port de keiyoushi `en/yaoihub` (Yaoihub.kt + Dto.kt).
 *
 * Site Next.js App Router. Les listes sont rendues en HTML (`a[href^="/read/"]`)
 * et les donnees de fiche/chapitres/pages vivent dans les payloads RSC
 * (`self.__next_f.push`): `chapterListProps.chapters`, `readerChapterProps.images`.
 */
export class YaoihubScraper extends BaseScraper {
  readonly name = 'Yaoihub';
  readonly baseUrl = 'https://yaoihub.io';
  readonly lang = 'en';

  async getPopular(page = 1): Promise<SearchResult> {
    return this.mangaList(`/manga?sort=popular&page=${page}`, page);
  }

  async getLatest(page = 1): Promise<SearchResult> {
    return this.mangaList(`/manga?sort=updated&page=${page}`, page);
  }

  async getSearch(query: string, page = 1): Promise<SearchResult> {
    return this.mangaList(`/search?q=${encodeURIComponent(query.trim())}&page=${page}`, page);
  }

  async getMangaDetails(mangaUrl: string): Promise<Partial<Manga>> {
    const res = await this.get(mangaUrl);
    const $ = this.$(res.data as string);
    const json = this.ldJson($);
    const title = this.firstString(json, 'name') ?? $('h1').first().text().trim();
    const description = this.firstString(json, 'description');
    const badges = $('main h1:not(.sr-only)').first().prev();
    const labels = badges.find('span').map((_i, el) => $(el).text().trim()).get();
    const statusText = labels.find(label => ['Ongoing', 'Completed', 'On hiatus', 'Cancelled'].includes(label));
    const statusMap: Record<string, MangaStatus> = {
      Ongoing: 1,
      Completed: 0,
      'On hiatus': 3,
      Cancelled: 2,
    };
    const badgeGenre = badges.find('a').first().text().trim();
    const genres = [badgeGenre, ...this.stringArray(json, 'genre')].filter(Boolean);

    return {
      title,
      thumbnailUrl: this.firstString(json, 'image'),
      author: this.people(json, 'author') || undefined,
      artist: this.people(json, 'illustrator') || undefined,
      genre: [...new Set(genres)].join(', ') || undefined,
      status: statusText ? statusMap[statusText] : 3 as MangaStatus,
      description: description || undefined,
    };
  }

  async getChapterList(mangaUrl: string): Promise<Chapter[]> {
    const slug = this.seriesSlug(mangaUrl);
    const res = await this.get(`/read/${slug}`);
    const html = res.data as string;
    const props = extractNextJsHtml(html, value =>
      isJsonObject(value) && Array.isArray(value.chapters) && typeof value.mangaSlug === 'string',
    ) as JsonObject | null;
    const chapters = props && Array.isArray(props.chapters) ? props.chapters : [];
    return chapters
      .filter(isJsonObject)
      .flatMap(ch => {
        const chapterSlug = ch.slug;
        if (typeof chapterSlug !== 'string' || !chapterSlug) return [];
        const name = typeof ch.title === 'string' && ch.title.trim()
          ? ch.title.trim()
          : typeof ch.number === 'number' ? `Chapter ${ch.number}` : chapterSlug;
        const chapter: Chapter = {
          name,
          url: this.absUrl(`/read/${slug}/${chapterSlug}`),
          chapterNumber: typeof ch.number === 'number' ? ch.number : undefined,
        };
        return [chapter];
      })
      .reverse();
  }

  async getPageList(chapterUrl: string): Promise<Page[]> {
    const res = await this.get(chapterUrl);
    const html = res.data as string;
    const props = extractNextJsHtml(html, value =>
      isJsonObject(value) && Array.isArray(value.images),
    ) as JsonObject | null;
    const images = props && Array.isArray(props.images) ? props.images : [];
    return images
      .filter(isJsonObject)
      .map((image, index) => ({ index, imageUrl: typeof image.url === 'string' ? image.url : '' }))
      .filter(page => Boolean(page.imageUrl));
  }

  private async mangaList(path: string, page: number): Promise<SearchResult> {
    const res = await this.get(path);
    const $ = this.$(res.data as string);
    const mangas: Manga[] = [];
    const seen = new Set<string>();
    $('a[href^="/read/"]').each((_i, element) => {
      const $el = $(element);
      const href = $el.attr('href') ?? '';
      if (!/^\/read\/[^/]+\/?$/.test(href) || seen.has(href)) return;
      const title = $el.find('h3').first().text().replace(/\s+/g, ' ').trim()
        || $el.attr('title')?.trim()
        || '';
      if (!title) return;
      seen.add(href);
      const image = $el.find('img').first();
      mangas.push({
        title,
        url: this.absUrl(href),
        thumbnailUrl: this.nextImage(image.attr('src') ?? ''),
        lang: this.lang,
      });
    });
    return {
      mangas,
      hasNextPage: mangas.length > 0 && $(`a[href*="page=${page + 1}"]`).length > 0,
    };
  }

  private seriesSlug(mangaUrl: string): string {
    const path = new URL(mangaUrl, this.baseUrl).pathname;
    const match = /^\/read\/([^/]+)/.exec(path);
    return match ? match[1] : path.replace(/^\//, '').split('/')[0];
  }

  private ldJson($: CheerioAPI): JsonObject | null {
    const text = $('script[type="application/ld+json"]').first().text().trim();
    if (!text) return null;
    try {
      const parsed: Json = JSON.parse(text);
      return isJsonObject(parsed) ? parsed : null;
    } catch {
      return null;
    }
  }

  private firstString(json: JsonObject | null, key: string): string | undefined {
    if (!json) return undefined;
    const value = json[key];
    return typeof value === 'string' && value.trim() ? value.trim() : undefined;
  }

  private stringArray(json: JsonObject | null, key: string): string[] {
    if (!json) return [];
    const value = json[key];
    if (!Array.isArray(value)) return [];
    return value.filter((item): item is string => typeof item === 'string' && Boolean(item.trim()));
  }

  private people(json: JsonObject | null, key: string): string {
    if (!json) return '';
    const value = json[key];
    const list = Array.isArray(value) ? value : value ? [value] : [];
    return list
      .map(item => {
        if (typeof item === 'string') return item.trim();
        if (isJsonObject(item) && typeof item.name === 'string') return item.name.trim();
        return '';
      })
      .filter(Boolean)
      .join(', ');
  }

  private nextImage(url: string): string {
    if (!url) return '';
    try {
      const parsed = new URL(url, this.baseUrl);
      const inner = parsed.searchParams.get('url');
      if (inner) return this.absUrl(decodeURIComponent(inner));
    } catch {
      return this.absUrl(url);
    }
    return this.absUrl(url.replace(/\/img\/\d+\//, '/uploads/'));
  }
}

export default YaoihubScraper;
