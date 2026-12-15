import { BaseScraper } from '../../../engine/base';
import type { Chapter, Manga, MangaStatus, Page, SearchResult } from '../../../engine/types';

const RELATIVE_DATE_REGEX = /(\d+)\s+(second|minute|hour|day|week|month|year)s?\s+ago/i;
const CHAPTER_NUMBER_REGEX = /\d+(?:\.\d+)?/;

function parseRelativeDate(text: string, now = Date.now()): number | undefined {
  const match = RELATIVE_DATE_REGEX.exec(text);
  if (!match) return undefined;
  const amount = Number(match[1]);
  const unit = match[2].toLowerCase();
  const factors: Record<string, number> = {
    second: 1000,
    minute: 60 * 1000,
    hour: 60 * 60 * 1000,
    day: 24 * 60 * 60 * 1000,
    week: 7 * 24 * 60 * 60 * 1000,
    month: 30 * 24 * 60 * 60 * 1000,
    year: 365 * 24 * 60 * 60 * 1000,
  };
  return now - amount * (factors[unit] ?? 0);
}

export class SusunovaScraper extends BaseScraper {
  readonly name = 'Susunova';
  readonly baseUrl = 'https://susunova.xyz';
  readonly lang = 'all';

  private catalogUrl(page: number, sort: string, query: string): string {
    const params = new URLSearchParams({ sort, page: String(page) });
    if (query) params.set('q', query);
    return `${this.baseUrl}/catalog/manga?${params.toString()}`;
  }

  private async catalog(page: number, query: string, sort: string): Promise<SearchResult> {
    const response = await this.get(this.catalogUrl(page, sort, query));
    const $ = this.$(String(response.data));
    const mangas: Manga[] = [];
    $('a[href*="/manga/"]').each((_, element) => {
      const card = $(element);
      const heading = card.find('h3').first();
      if (heading.length === 0) return;
      const title = heading.text().replace(/\s+/g, ' ').trim();
      const href = card.attr('href') ?? '';
      if (!title || !href) return;
      const image = card.find('img').first();
      mangas.push({
        title,
        url: this.absUrl(href),
        thumbnailUrl: image.length > 0 ? this.absUrl(image.attr('src') ?? '') : '',
        lang: this.lang,
      });
    });
    return { mangas, hasNextPage: $('a[rel=next]').length > 0 };
  }

  async getPopular(page = 1): Promise<SearchResult> {
    return this.catalog(page, '', 'popular');
  }

  async getLatest(page = 1): Promise<SearchResult> {
    return this.catalog(page, '', 'latest');
  }

  async getSearch(query: string, page = 1): Promise<SearchResult> {
    return this.catalog(page, query.trim(), 'popular');
  }

  private infoValue($: ReturnType<BaseScraper['$']>, label: string): string | undefined {
    let value: string | undefined;
    $('div > span').each((_, element) => {
      if ($(element).text().trim() !== label) return;
      const paragraph = $(element).parent().children('p').first();
      if (paragraph.length > 0) {
        value = paragraph.text().trim() || undefined;
        return false;
      }
      return undefined;
    });
    return value;
  }

  private parseStatus(badges: string[]): MangaStatus {
    const lower = badges.map((badge) => badge.toLowerCase());
    if (lower.includes('ongoing')) return 1;
    if (lower.includes('completed')) return 0;
    if (lower.includes('hiatus')) return 3;
    return undefined;
  }

  private parseDetails(html: string, mangaUrl: string): Partial<Manga> {
    const $ = this.$(html);
    const heading = $('h1').first();
    if (heading.length === 0) return {};
    const cover = $('img[alt$=cover]').first();
    const badgeSpans = heading.prev().find('span');
    const badges = badgeSpans.map((_, element) => $(element).text().trim()).get();
    const description = $('p.whitespace-pre-line').first().text().trim();
    const nextSibling = heading.next();
    const altTitles = nextSibling.length > 0 && nextSibling.get(0)?.tagName?.toLowerCase() === 'p'
      ? nextSibling.text().trim()
      : '';
    const descriptionParts: string[] = [];
    if (description) descriptionParts.push(description);
    if (altTitles) descriptionParts.push(`Alt titles: ${altTitles}`);
    return {
      title: heading.text().replace(/\s+/g, ' ').trim(),
      url: mangaUrl,
      thumbnailUrl: cover.length > 0 ? this.absUrl(cover.attr('src') ?? '') : '',
      lang: this.lang,
      author: this.infoValue($, 'Author'),
      genre: $('div.mt-4.flex-wrap > span.rounded-full')
        .map((_, element) => $(element).text().trim())
        .get()
        .filter(Boolean)
        .join(', ') || undefined,
      status: this.parseStatus(badges),
      description: descriptionParts.join('\n') || undefined,
    };
  }

  async getMangaDetails(mangaUrl: string): Promise<Partial<Manga>> {
    const response = await this.get(mangaUrl);
    return this.parseDetails(String(response.data), mangaUrl);
  }

  async getChapterList(mangaUrl: string): Promise<Chapter[]> {
    const response = await this.get(mangaUrl);
    const $ = this.$(String(response.data));
    const chapters: Chapter[] = [];
    const now = Date.now();
    $('div[x-show="tab === \'chapters\'"] a[href]').each((_, element) => {
      const row = $(element);
      const href = row.attr('href');
      const nameSpan = row.find('span.truncate').first();
      if (!href || nameSpan.length === 0) return;
      const chapterName = nameSpan.text().replace(/\s+/g, ' ').trim();
      const locked = row.find('span').toArray().some((span) => $(span).text().trim() === 'Lock');
      const numberMatch = CHAPTER_NUMBER_REGEX.exec(chapterName);
      let dateUpload: number | undefined;
      row.find('span').each((__, span) => {
        if (dateUpload !== undefined) return;
        const parsed = parseRelativeDate($(span).text(), now);
        if (parsed !== undefined) dateUpload = parsed;
      });
      chapters.push({
        name: locked ? `🔒 ${chapterName}` : chapterName,
        url: this.absUrl(href),
        chapterNumber: numberMatch ? Number(numberMatch[0]) : undefined,
        dateUpload,
      });
    });
    return chapters;
  }

  async getPageList(chapterUrl: string): Promise<Page[]> {
    const response = await this.get(chapterUrl);
    const $ = this.$(String(response.data));
    const pages: Page[] = [];
    $('img[alt^=Page]').each((_, element) => {
      const src = $(element).attr('src');
      if (!src) return;
      pages.push({ imageUrl: this.absUrl(src), index: pages.length });
    });
    return pages;
  }
}

export default SusunovaScraper;
