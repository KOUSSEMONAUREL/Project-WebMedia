import { BaseScraper } from '../../../engine/base';
import type { Chapter, Manga, MangaStatus, Page, SearchResult } from '../../../engine/types';

const MANGA_URL_REGEX = /\/manga\/(.*?)-(\d+)(?:-chap-[\d.]+)?-([a-z]+)(?:\.html)?$/;
const PROMOTION_REGEX = /\s*(?:Read |Đọc |Theo dõi |Baca |อ่านเรื่องนี้)[^\n]*?Shueisha TV[^.!\n]*[.!]?/;

interface ParsedMangaUrl {
  slug: string;
  id: string;
}

function toStatus(value: string): MangaStatus {
  switch (value.trim()) {
    case 'OnGoing': return 1;
    case 'Finished': return 0;
    default: return undefined;
  }
}

function parseChapterDate(value: string): number | undefined {
  const match = value.trim().match(/^(\d{2})\/(\d{2})\/(\d{4})$/);
  if (!match) return undefined;
  const timestamp = Date.UTC(Number(match[3]), Number(match[2]) - 1, Number(match[1]));
  return Number.isFinite(timestamp) ? timestamp : undefined;
}

export class MangaPlusTVScraper extends BaseScraper {
  readonly name = 'MANGA Plus TV (unoriginal)';
  readonly baseUrl = 'https://mangaplus.shueisha.tv';
  readonly lang = 'en';

  private get requestConfig(): { headers: Record<string, string> } {
    return { headers: { 'Accept-Language': 'en' } };
  }

  private parseUrl(value: string): ParsedMangaUrl | null {
    let path = value;
    try {
      path = value.startsWith('http') ? new URL(value).pathname : value;
    } catch {}
    const match = path.match(MANGA_URL_REGEX);
    if (!match) return null;
    return { slug: match[1], id: match[2] };
  }

  private toMangaUrl(parsed: ParsedMangaUrl): string {
    return `/manga/${parsed.slug}-${parsed.id}-${this.lang}`;
  }

  private parseList(html: string): SearchResult {
    const $ = this.$(html);
    const mangas: Manga[] = [];
    $('.story-item').each((_, el) => {
      const $item = $(el);
      const link = $item.find(`.sl-langs a[hreflang="${this.lang}"]`).first();
      if (link.length === 0) return;
      const parsed = this.parseUrl(link.attr('href') ?? '');
      if (!parsed) return;
      const fullTitle = link.attr('title') ?? '';
      const title = fullTitle.includes(' — ')
        ? fullTitle.split(' — ').slice(1).join(' — ').trim()
        : (fullTitle || link.text()).trim();
      const img = $item.find('img').first();
      if (!title) return;
      mangas.push({
        title,
        url: this.toMangaUrl(parsed),
        thumbnailUrl: img.attr('src') ?? '',
        lang: this.lang,
      });
    });
    return { mangas, hasNextPage: $('a[rel="next"]').length > 0 };
  }

  private async fetchList(list: string, page: number, query?: string): Promise<SearchResult> {
    const path = page === 1 ? `/${list}.html` : `/${list}/page-${page}.html`;
    const url = query !== undefined ? `${path}?q=${encodeURIComponent(query)}` : path;
    const res = await this.get(url, this.requestConfig);
    const result = this.parseList(String(res.data));
    if (result.mangas.length === 0 && result.hasNextPage) {
      return this.fetchList(list, page + 1, query);
    }
    return result;
  }

  override async getPopular(page = 1): Promise<SearchResult> {
    return this.fetchList('top-monthly', page);
  }

  override async getLatest(page = 1): Promise<SearchResult> {
    return this.fetchList('latest-updates', page);
  }

  override async getSearch(query: string, page = 1): Promise<SearchResult> {
    const term = query.trim();
    if (!term) return this.fetchList('advanced-search', page);
    return this.fetchList('search', page, term);
  }

  override async getMangaDetails(mangaUrl: string): Promise<Partial<Manga>> {
    const parsed = this.parseUrl(mangaUrl);
    if (!parsed) return { url: mangaUrl, lang: this.lang };
    const url = this.toMangaUrl(parsed);
    const res = await this.get(url, this.requestConfig);
    const $ = this.$(String(res.data));
    const genres: string[] = [];
    $('.sd-genres .sd-chip').each((_, el) => {
      const text = $(el).text().trim();
      if (text && text !== 'Shueisha TV') genres.push(text);
    });
    let description = $('.story-detail-info').first().text().trim();
    description = description.replace(PROMOTION_REGEX, '').trim();
    const statusText = $('.sd-status').first().text();
    return {
      title: $('h1').first().text().trim(),
      url,
      thumbnailUrl: $('.sd-cover img').first().attr('src') ?? '',
      description: description || undefined,
      genre: genres.join(', ') || undefined,
      status: toStatus(statusText),
      lang: this.lang,
    };
  }

  override async getChapterList(mangaUrl: string): Promise<Chapter[]> {
    const parsed = this.parseUrl(mangaUrl);
    if (!parsed) return [];
    const url = this.toMangaUrl(parsed);
    const res = await this.get(url, this.requestConfig);
    const $ = this.$(String(res.data));
    const chapters: Chapter[] = [];
    $('.works-chapter-item').each((_, el) => {
      const $el = $(el);
      const numberText = $el.attr('data-n')?.trim() ?? '';
      const number = Number(numberText);
      const title = $el.attr('title')?.trim() || $el.text().trim();
      if (!numberText || !title) return;
      chapters.push({
        name: title,
        url: `/manga/${parsed.slug}-${parsed.id}-chap-${numberText}-${this.lang}.html`,
        chapterNumber: Number.isFinite(number) ? number : undefined,
        dateUpload: parseChapterDate($el.find('.sd-chap-date').text()),
      });
    });
    return chapters;
  }

  override async getPageList(chapterUrl: string): Promise<Page[]> {
    const url = chapterUrl.startsWith('http') ? chapterUrl : this.absUrl(chapterUrl);
    const res = await this.get(url, this.requestConfig);
    const $ = this.$(String(res.data));
    const pages: Page[] = [];
    $('.story-see-content img').each((_, el) => {
      const src = $(el).attr('src') ?? $(el).attr('data-src') ?? '';
      if (!src) return;
      pages.push({ index: pages.length, imageUrl: this.absUrl(src) });
    });
    return pages;
  }
}

export default MangaPlusTVScraper;
