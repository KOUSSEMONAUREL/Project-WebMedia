import type { CheerioAPI } from 'cheerio';
import { BaseScraper } from './base';
import type { Manga, Chapter, Page, SearchResult } from './types';

interface ApiChapter {
  chapter_name?: string | null;
  chapter_slug?: string | null;
  chapter_num?: number | null;
  updated_at?: string | null;
}

interface ApiResponse {
  success?: boolean;
  data?: { chapters?: ApiChapter[] } | null;
}

export abstract class MangaBoxScraper extends BaseScraper {
  override readonly name: string;
  override readonly baseUrl: string;
  override readonly lang: string;

  protected readonly popularUrlPath = 'manga-list/hot-manga?page=';
  protected readonly latestUrlPath = 'manga-list/latest-manga?page=';

  constructor(name: string, baseUrl: string, lang: string) {
    super();
    this.name = name;
    this.baseUrl = baseUrl.replace(/\/$/, '');
    this.lang = lang;
  }

  // ============================== Popular ==============================

  async getPopular(page = 1): Promise<SearchResult> {
    return this.parseMangaList(`${this.baseUrl}/${this.popularUrlPath}${page}`);
  }

  // =============================== Latest ==============================

  async getLatest(page = 1): Promise<SearchResult> {
    return this.parseMangaList(`${this.baseUrl}/${this.latestUrlPath}${page}`);
  }

  // =============================== Search ==============================

  async getSearch(query: string, page = 1): Promise<SearchResult> {
    if (!query.trim()) return this.getLatest(page);
    const url = `${this.baseUrl}/search?q=${encodeURIComponent(query.trim())}&page=${page}`;
    return this.parseMangaList(url);
  }

  protected async parseMangaList(url: string): Promise<SearchResult> {
    const res = await this.get(url);
    const $ = this.$(res.data as string);
    const mangas = $('div.grid > div.group').toArray().map(el => this.mangaFromElement($(el)));
    const hasNextPage = $(
      'nav[aria-label=Pagination] a[aria-label*=Next], nav[aria-label=Pagination] a:contains(Next)',
    ).length > 0;
    return { mangas, hasNextPage };
  }

  protected mangaFromElement($el: ReturnType<CheerioAPI>): Manga {
    const link = $el.find('h3 a').first();
    const img = $el.find('img').first();
    return {
      title: link.text().trim(),
      url: this.absUrl(link.attr('href') || ''),
      thumbnailUrl: this.absUrl((img.attr('src') || img.attr('data-src') || '').trim()),
      lang: this.lang,
    };
  }

  // ============================== Details ==============================

  async getMangaDetails(mangaUrl: string): Promise<Partial<Manga>> {
    const res = await this.get(mangaUrl);
    const $ = this.$(res.data as string);
    const main = $('div.relative.overflow-hidden:has(h1)').first();

    const meta = (label: string): string | undefined => {
      let value = '';
      $('aside span').each((_i, el) => {
        if ($(el).text().trim() === label) {
          value = $(el).next('span').text().trim();
        }
      });
      return value || undefined;
    };

    const genre = [...new Set($('a[href^="/genre/"]').toArray()
      .map(el => $(el).text().trim())
      .filter(text => text && text.toLowerCase() !== 'genres'))]
      .join(', ') || undefined;

    const statusText = (meta('Status') ?? '').toLowerCase();
    let status: Manga['status'];
    if (statusText.includes('ongoing')) status = 1;
    else if (statusText.includes('completed')) status = 0;

    return {
      title: main.find('h1').first().text().trim() || undefined,
      url: mangaUrl,
      thumbnailUrl: main.find('img').first().attr('src') || undefined,
      description: $('div.prose-summary').first().text().trim() || undefined,
      genre,
      author: meta('Author'),
      status,
      lang: this.lang,
    };
  }

  // ============================= Chapters ==============================

  async getChapterList(mangaUrl: string): Promise<Chapter[]> {
    const slug = mangaUrl.trim().replace(/\/+$/, '').split('/').pop() || '';
    const res = await this.get(`${this.baseUrl}/api/manga/${encodeURIComponent(slug)}/chapters?limit=-1`);
    const body = res.data as ApiResponse;
    if (!body.success) return [];

    return (body.data?.chapters ?? [])
      .filter(chapter => chapter.chapter_name && chapter.chapter_slug)
      .map(chapter => ({
        name: chapter.chapter_name as string,
        url: `${this.baseUrl}/manga/${slug}/${chapter.chapter_slug}`,
        chapterNumber: chapter.chapter_num ?? undefined,
        scanlator: new URL(this.baseUrl).host,
        dateUpload: this.parseDate(chapter.updated_at),
      }));
  }

  // =============================== Pages ===============================

  async getPageList(chapterUrl: string): Promise<Page[]> {
    const res = await this.get(chapterUrl);
    const $ = this.$(res.data as string);
    const selector = $('div[data-page]').length > 0
      ? 'div[data-page] > img'
      : 'div.container-chapter-reader > img';
    return $(selector).toArray()
      .map((el, index) => ({
        index,
        imageUrl: this.absUrl(($(el).attr('src') || $(el).attr('data-src') || '').trim()),
      }))
      .filter(page => page.imageUrl.length > 0);
  }

  // ============================= Utilities =============================

  protected parseDate(value: string | null | undefined): number | undefined {
    if (!value) return undefined;
    const trimmed = value.trim();
    const normalized = /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/.test(trimmed)
      ? `${trimmed.replace(' ', 'T')}Z`
      : trimmed;
    const timestamp = Date.parse(normalized);
    return Number.isNaN(timestamp) ? undefined : timestamp;
  }
}
