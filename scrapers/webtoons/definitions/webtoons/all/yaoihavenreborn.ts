import { BaseScraper } from '../../../engine/base';
import type { Chapter, Manga, MangaStatus, Page, SearchResult } from '../../../engine/types';

const ENTRY_REGEX = /\{[^{}]*\}/g;
const FIELD_REGEX = /(\w+): '((?:[^'\\]|\\.)*)'/g;
const JS_ESCAPE_REGEX = /\\(u[0-9A-Fa-f]{4}|.)/g;
const PAGE_REGEX = /\bpage: (\d+),/;
const PAGES_REGEX = /\bpages: (\d+),/;
const DATE_REGEX = /^([A-Za-z]+)\.? (\d{1,2}), (\d{4})/;

function unescapeJs(value: string): string {
  return value.replace(JS_ESCAPE_REGEX, (_match, escaped: string) => {
    if (escaped.length === 5) return String.fromCharCode(parseInt(escaped.slice(1), 16));
    return escaped;
  });
}

function parseEntryFields(entry: string): Record<string, string> {
  const fields: Record<string, string> = {};
  FIELD_REGEX.lastIndex = 0;
  let match: RegExpExecArray | null;
  while ((match = FIELD_REGEX.exec(entry)) !== null) {
    fields[match[1]] = unescapeJs(match[2]);
  }
  return fields;
}

function parseDate(value: string | undefined): number | undefined {
  if (!value) return undefined;
  const match = DATE_REGEX.exec(value.trim());
  if (!match) return undefined;
  const [, month, day, year] = match;
  const timestamp = Date.parse(`${month.slice(0, 3)} ${day}, ${year} 12:00:00 GMT-0500`);
  return Number.isNaN(timestamp) ? undefined : timestamp;
}

export class YaoiHavenRebornScraper extends BaseScraper {
  readonly name = 'Yaoi Haven Reborn';
  readonly baseUrl = 'https://yaoihavenreborn.com';
  readonly lang = 'all';

  private listUrl(page: number, query = ''): string {
    const params = new URLSearchParams();
    if (page > 1) params.set('page', String(page));
    if (query.trim()) params.set('name', query.trim());
    const queryString = params.toString();
    return `${this.baseUrl}/doujinshi/${queryString ? `?${queryString}` : ''}`;
  }

  private async getDoujinshi(url: string): Promise<SearchResult> {
    const response = await this.get(url);
    const $ = this.$(String(response.data));
    const script = $('script').filter((_, element) => $(element).html()?.includes('doujinshi: [') ?? false).first().html() ?? '';
    const start = script.indexOf('doujinshi: [');
    const afterList = script.slice(start).slice('doujinshi: ['.length);
    const listPart = afterList.slice(0, afterList.indexOf('pages:') >= 0 ? afterList.indexOf('pages:') : undefined);
    const mangas: Manga[] = [];
    ENTRY_REGEX.lastIndex = 0;
    let entryMatch: RegExpExecArray | null;
    while ((entryMatch = ENTRY_REGEX.exec(listPart)) !== null) {
      const entry = entryMatch[0];
      const fields = parseEntryFields(entry);
      if (!fields.slug || !fields.name) continue;
      const inProgress = entry.includes('inProgress: true');
      const status: MangaStatus = entry.includes('inProgress:') ? (inProgress ? 1 : 0) : undefined;
      mangas.push({
        title: fields.name,
        url: `/doujinshi/${fields.slug}/`,
        thumbnailUrl: fields.coverImage ? this.absUrl(fields.coverImage) : '',
        lang: this.lang,
        author: fields.artist || undefined,
        status,
      });
    }
    const pageMatch = PAGE_REGEX.exec(script);
    const pagesMatch = PAGES_REGEX.exec(script);
    const currentPage = pageMatch ? Number(pageMatch[1]) : 1;
    const totalPages = pagesMatch ? Number(pagesMatch[1]) : currentPage;
    return { mangas, hasNextPage: currentPage < totalPages };
  }

  async getPopular(page = 1): Promise<SearchResult> {
    return this.getDoujinshi(this.listUrl(page));
  }

  async getSearch(query: string, page = 1): Promise<SearchResult> {
    return this.getDoujinshi(this.listUrl(page, query));
  }

  private info($: ReturnType<BaseScraper['$']>, label: string): string | undefined {
    let value: string | undefined;
    $('v-row').each((_, row) => {
      const columns = $(row).find('v-col');
      if (columns.length < 2) return;
      if ($(columns[0]).text().trim() !== label) return;
      const text = $(columns[1]).text().trim();
      value = text || undefined;
      return false;
    });
    return value;
  }

  private pageImages($: ReturnType<BaseScraper['$']>): string[] {
    return $('v-img[src^=/media/doujinshi/]')
      .map((_, element) => this.absUrl($(element).attr('src') ?? ''))
      .get()
      .filter(Boolean);
  }

  private parseDetails(html: string, mangaUrl: string): Partial<Manga> {
    const $ = this.$(html);
    const heading = $('h1.text-h5').first();
    if (heading.length === 0) return {};
    const images = this.pageImages($);
    const descriptionParts: string[] = [];
    const language = this.info($, 'Language:');
    const imageCount = this.info($, 'Image Count:');
    if (language) descriptionParts.push(`Language: ${language}`);
    if (imageCount) descriptionParts.push(`Images: ${imageCount}`);
    return {
      title: heading.text().trim(),
      url: mangaUrl,
      thumbnailUrl: images[0] ?? '',
      lang: this.lang,
      author: this.info($, 'Artist:'),
      genre: $('v-chip[href*=tags=]')
        .map((_, element) => $(element).text().trim())
        .get()
        .filter(Boolean)
        .join(', ') || undefined,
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
    const updated = this.info($, 'Updated:');
    return [
      {
        name: 'Chapter',
        url: mangaUrl,
        dateUpload: parseDate(updated),
      },
    ];
  }

  async getPageList(chapterUrl: string): Promise<Page[]> {
    const response = await this.get(chapterUrl);
    const $ = this.$(String(response.data));
    return this.pageImages($).map((imageUrl, index) => ({ imageUrl, index }));
  }
}

export default YaoiHavenRebornScraper;
