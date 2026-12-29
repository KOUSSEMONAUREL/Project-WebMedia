import type { CheerioAPI } from 'cheerio';
import { BaseScraper } from '../../../engine/base';
import type { Manga, Chapter, Page, SearchResult } from '../../../engine/types';

interface FoolSlidePageDto {
  url: string;
}

function parseChapterNumber(...values: string[]): number | undefined {
  for (const value of values) {
    const match = value.match(/(?:chapter|chapitre|ch\.?)\s*([0-9]+(?:\.[0-9]+)?)/i);
    if (match) {
      const number = Number(match[1]);
      if (Number.isFinite(number)) return number;
    }
  }
  return undefined;
}

function parseDate(value: string): number | undefined {
  const match = value.match(/(\d{4})\.(\d{2})\.(\d{2})/);
  if (!match) return undefined;
  const timestamp = Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3]));
  return Number.isFinite(timestamp) ? timestamp : undefined;
}

export class MangatellersScraper extends BaseScraper {
  readonly name = 'Mangatellers';
  readonly baseUrl = 'https://reader.mangatellers.gr';
  readonly lang = 'en';

  private parseGroups($: CheerioAPI, withCover: boolean): Manga[] {
    const mangas: Manga[] = [];
    const seen = new Set<string>();
    $('div.group').each((_index, element) => {
      const group = $(element);
      const link = group.find('.title a[href*="/series/"]').first();
      const href = link.attr('href')?.trim();
      if (!href || seen.has(href)) return;
      const title = link.text().trim() || link.attr('title')?.trim() || '';
      if (!title) return;
      let thumbnailUrl = '';
      if (withCover) {
        const image = group.find('img.preview').first();
        thumbnailUrl = image.attr('src') ?? image.attr('data-src') ?? '';
      }
      seen.add(href);
      mangas.push({
        title,
        url: this.absUrl(href),
        thumbnailUrl: thumbnailUrl ? this.absUrl(thumbnailUrl) : '',
        lang: this.lang,
      });
    });
    return mangas;
  }

  override async getPopular(): Promise<SearchResult> {
    const res = await this.get('/directory/');
    const $ = this.$(String(res.data));
    return {
      mangas: this.parseGroups($, true),
      hasNextPage: false,
    };
  }

  override async getLatest(): Promise<SearchResult> {
    const res = await this.get('/');
    const $ = this.$(String(res.data));
    return {
      mangas: this.parseGroups($, false),
      hasNextPage: false,
    };
  }

  override async getSearch(query = ''): Promise<SearchResult> {
    const trimmed = query.trim();
    if (/^https?:\/\//i.test(trimmed)) {
      return {
        mangas: [{ title: '', url: trimmed, thumbnailUrl: '', lang: this.lang }],
        hasNextPage: false,
      };
    }
    if (!trimmed) return this.getPopular();
    const res = await this.post('/search/', new URLSearchParams({ search: trimmed }));
    const $ = this.$(String(res.data));
    return {
      mangas: this.parseGroups($, false),
      hasNextPage: false,
    };
  }

  override async getMangaDetails(mangaUrl: string): Promise<Partial<Manga>> {
    const res = await this.get(mangaUrl);
    const $ = this.$(String(res.data));
    const comic = $('div.comic.info').first();
    const title = comic.find('div.large.comic h1.title').first().text().trim()
      || $('article h1.title').first().text().trim();
    const cover = comic.find('div.thumbnail img').first();
    const synopsis = comic.find('div.large.comic div.info').first().text().trim()
      .replace(/^Synopsis\s*:\s*/i, '');
    return {
      title,
      url: this.absUrl(mangaUrl),
      thumbnailUrl: this.absUrl(cover.attr('src') ?? cover.attr('data-src') ?? ''),
      description: synopsis || undefined,
      lang: this.lang,
    };
  }

  override async getChapterList(mangaUrl: string): Promise<Chapter[]> {
    const res = await this.get(mangaUrl);
    const $ = this.$(String(res.data));
    const chapters: Chapter[] = [];
    const seen = new Set<string>();
    $('div.list div.element').each((_index, element) => {
      const $element = $(element);
      const link = $element.find('div.title a').first();
      const href = link.attr('href')?.trim();
      if (!href || seen.has(href)) return;
      const name = link.text().trim() || link.attr('title')?.trim() || '';
      if (!name) return;
      const meta = $element.find('.meta_r').first();
      const metaText = meta.text().trim();
      const scanlator = meta.find('a').first().text().trim() || undefined;
      seen.add(href);
      chapters.push({
        name,
        url: this.absUrl(href),
        chapterNumber: parseChapterNumber(name, link.attr('title') ?? ''),
        scanlator,
        dateUpload: parseDate(metaText),
      });
    });
    return chapters;
  }

  override async getPageList(chapterUrl: string): Promise<Page[]> {
    const res = await this.get(chapterUrl);
    const html = String(res.data);
    const match = html.match(/var\s+pages\s*=\s*(\[[\s\S]*?\]);/);
    if (!match) return [];
    try {
      const pages = JSON.parse(match[1]) as FoolSlidePageDto[];
      return pages
        .filter(page => typeof page.url === 'string' && page.url.length > 0)
        .map((page, index) => ({
          index,
          imageUrl: this.absUrl(page.url),
        }));
    } catch {
      return [];
    }
  }
}
