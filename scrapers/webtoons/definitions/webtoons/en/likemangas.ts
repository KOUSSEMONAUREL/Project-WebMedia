import { BaseScraper } from '../../../engine/base';
import type { Chapter, Manga, MangaStatus, Page, SearchResult } from '../../../engine/types';

const CHAPTERS_PER_PAGE = 50;

interface ChapterListResponse {
  list_chap?: string;
}

function toStatus(value: string): MangaStatus {
  switch (value.trim().toLowerCase()) {
    case 'ongoing': return 1;
    case 'complete':
    case 'completed': return 0;
    case 'hiatus': return 3;
    case 'cancelled':
    case 'canceled':
    case 'dropped': return 2;
    default: return undefined;
  }
}

export class LikeMangasScraper extends BaseScraper {
  readonly name = 'LikeMangas (unoriginal)';
  readonly baseUrl = 'https://likemangas.org';
  readonly lang = 'en';

  private readonly detailCache = new Map<string, string>();

  private slugFromUrl(mangaUrl: string): string {
    try {
      const path = mangaUrl.startsWith('http') ? new URL(mangaUrl).pathname : mangaUrl;
      const parts = path.split('/').filter(Boolean);
      return parts[1] ?? '';
    } catch {
      return '';
    }
  }

  private parseList(html: string, page: number): SearchResult {
    const $ = this.$(html);
    const mangas: Manga[] = [];
    const seen = new Set<string>();
    $('div.card').each((_, card) => {
      const $card = $(card);
      const link = $card.find('.title-manga a').first();
      const href = link.attr('href') ?? $card.find('a[href^="/comic/"]').first().attr('href') ?? '';
      const title = link.text().trim();
      const slug = this.slugFromUrl(href);
      if (!slug || !title || seen.has(slug)) return;
      const img = $card.find('img.jtip').first();
      const thumb = img.attr('src') ?? img.attr('data-src') ?? '';
      seen.add(slug);
      mangas.push({
        title,
        url: `/comic/${slug}`,
        thumbnailUrl: this.absUrl(thumb),
        lang: this.lang,
      });
    });
    const hasNextPage = $('ul.pagination a.page-link').filter((_, el) => {
      const text = $(el).text().trim();
      const href = $(el).attr('href') ?? '';
      return text === '»' || href.includes(`page=${page + 1}`);
    }).length > 0;
    return { mangas, hasNextPage };
  }

  private async fetchList(url: string, page: number): Promise<SearchResult> {
    const res = await this.get(url);
    return this.parseList(String(res.data), page);
  }

  override async getPopular(page = 1): Promise<SearchResult> {
    return this.fetchList(`/hot?sortby=top-manga&page=${page}`, page);
  }

  override async getLatest(page = 1): Promise<SearchResult> {
    return this.fetchList(`/hot?sortby=lastest-chap&page=${page}`, page);
  }

  override async getSearch(query: string, page = 1): Promise<SearchResult> {
    const params = new URLSearchParams({
      page: String(page),
      sortby: 'top-manga',
    });
    if (query.trim()) params.set('keyword', query.trim());
    return this.fetchList(`/search?${params.toString()}`, page);
  }

  private async fetchDetailPage(slug: string): Promise<string> {
    const url = `/comic/${slug}`;
    const cached = this.detailCache.get(url);
    if (cached) return cached;
    const res = await this.get(url);
    const html = String(res.data);
    this.detailCache.set(url, html);
    return html;
  }

  override async getMangaDetails(mangaUrl: string): Promise<Partial<Manga>> {
    const slug = this.slugFromUrl(mangaUrl);
    if (!slug) return { url: mangaUrl, lang: this.lang };
    const html = await this.fetchDetailPage(slug);
    const $ = this.$(html);
    const genres: string[] = [];
    $('.kind .col-8 a').each((_, el) => {
      const text = $(el).text().trim();
      if (text) genres.push(text);
    });
    const description = $('#summary').text().trim() || $('#summary_shortened').text().trim() || undefined;
    const cover = $('.col-image img').first().attr('src') ?? $('meta[property="og:image"]').attr('content') ?? '';
    return {
      title: $('#title-detail-manga').text().trim() || $('h1.title-detail').first().text().trim(),
      url: `/comic/${slug}`,
      thumbnailUrl: this.absUrl(cover),
      author: $('.author .col-8').text().trim() || undefined,
      description,
      genre: genres.join(', ') || undefined,
      status: toStatus($('.status .col-8').text()),
      lang: this.lang,
    };
  }

  private chapterFromElement(el: any, baseUrl: string): Chapter | null {
    const $ = this.$(baseUrl);
    const $el = $(el);
    const link = $el.find('a').first();
    const href = link.attr('href') ?? '';
    const name = link.text().trim();
    if (!href || !name) return null;
    const dateText = $el.find('.chapter-release-date i').text().trim();
    const parsed = dateText ? Date.parse(dateText) : NaN;
    return {
      name,
      url: this.absUrl(href),
      dateUpload: Number.isFinite(parsed) ? parsed : undefined,
    };
  }

  private parseChapterElements(html: string): Chapter[] {
    const $ = this.$(html);
    const chapters: Chapter[] = [];
    $('li.wp-manga-chapter').each((_, el) => {
      const link = $(el).find('a').first();
      const href = link.attr('href') ?? '';
      const name = link.text().trim();
      if (!href || !name) return;
      const dateText = $(el).find('.chapter-release-date i').text().trim();
      const parsed = dateText ? Date.parse(dateText) : NaN;
      chapters.push({
        name,
        url: this.absUrl(href),
        dateUpload: Number.isFinite(parsed) ? parsed : undefined,
      });
    });
    return chapters;
  }

  override async getChapterList(mangaUrl: string): Promise<Chapter[]> {
    const slug = this.slugFromUrl(mangaUrl);
    if (!slug) return [];
    const html = await this.fetchDetailPage(slug);
    const $ = this.$(html);
    const mangaId = $('#title-detail-manga').attr('data-manga')?.trim();
    if (!mangaId) return this.parseChapterElements(html);
    const chapters: Chapter[] = [];
    for (let page = 1; page <= 100; page++) {
      const res = await this.get(`/ajax/load_list_chapter?manga_id=${encodeURIComponent(mangaId)}&page_num=${page}`, {
        headers: { Accept: 'application/json', 'X-Requested-With': 'XMLHttpRequest' },
      });
      const dto = res.data as ChapterListResponse;
      const rows = this.$(String(dto.list_chap ?? ''))('li.wp-manga-chapter');
      let count = 0;
      rows.each((_, el) => {
        const link = $(el).find('a').first();
        const href = link.attr('href') ?? '';
        const name = link.text().trim();
        if (!href || !name) return;
        const dateText = $(el).find('.chapter-release-date i').text().trim();
        const parsed = dateText ? Date.parse(dateText) : NaN;
        chapters.push({
          name,
          url: this.absUrl(href),
          dateUpload: Number.isFinite(parsed) ? parsed : undefined,
        });
        count += 1;
      });
      if (count < CHAPTERS_PER_PAGE) break;
    }
    return chapters.length > 0 ? chapters : this.parseChapterElements(html);
  }

  override async getPageList(chapterUrl: string): Promise<Page[]> {
    const url = chapterUrl.startsWith('http') ? chapterUrl : this.absUrl(chapterUrl);
    const res = await this.get(url);
    const $ = this.$(String(res.data));
    const pages: Page[] = [];
    $('.reading-detail .page-chapter img, .page-chapter img').each((_, el) => {
      const src = $(el).attr('data-src') ?? $(el).attr('src') ?? '';
      if (!src) return;
      pages.push({ index: pages.length, imageUrl: this.absUrl(src) });
    });
    return pages;
  }
}

export default LikeMangasScraper;
