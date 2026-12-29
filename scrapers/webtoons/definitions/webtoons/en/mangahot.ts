import type { CheerioAPI } from 'cheerio';
import { BaseScraper } from '../../../engine/base';
import type { Chapter, Manga, MangaStatus, Page, SearchResult } from '../../../engine/types';

interface ChaptersResponse {
  html: string;
  pages: number;
}

const STATUSES: Record<string, MangaStatus> = {
  ongoing: 1,
  completed: 0,
  hiatus: 3,
  cancelled: 2,
  canceled: 2,
  upcoming: 3,
};

export class MangahotScraper extends BaseScraper {
  override readonly name: string;
  override readonly baseUrl: string;
  override readonly lang: string;

  constructor() {
    super();
    this.name = 'MangaFast';
    this.baseUrl = 'https://mangafast.to';
    this.lang = 'en';
  }

  private cleanCover(url: string | null | undefined): string {
    return url ? url.replace(/-\d+x\d+(?=\.\w+$)/, '') : '';
  }

  async getPopular(page = 1): Promise<SearchResult> {
    return this.browse(page, 'views');
  }

  async getLatest(page = 1): Promise<SearchResult> {
    return this.browse(page, 'latest');
  }

  async getSearch(query: string, page = 1): Promise<SearchResult> {
    return this.browse(page, 'latest', query);
  }

  private async browse(page: number, sort: string, query?: string): Promise<SearchResult> {
    const path = page > 1 ? `/browse/page/${page}/` : '/browse/';
    const params = new URLSearchParams({ sort });
    if (query?.trim()) params.set('q', query.trim());
    const res = await this.get(`${this.baseUrl}${path}?${params.toString()}`);
    const $ = this.$(String(res.data));
    const mangas: Manga[] = [];

    $('article.manga-card').each((_index, element) => {
      const $element = $(element);
      const link = $element.find('a.manga-title').first();
      const title = link.text().trim();
      const url = this.absUrl(link.attr('href') ?? '');
      if (!title || !url) return;
      mangas.push({
        title,
        url,
        thumbnailUrl: this.absUrl(this.cleanCover($element.find('img.manga-thumb').first().attr('src'))),
        lang: this.lang,
      });
    });

    return {
      mangas,
      hasNextPage: $('a.page-btn[aria-label="Next page"]').length > 0,
    };
  }

  async getMangaDetails(mangaUrl: string): Promise<Partial<Manga>> {
    const res = await this.get(mangaUrl);
    const $ = this.$(String(res.data));
    const title = $('h1.detail-heading').first().text().trim();
    if (!title) return { url: mangaUrl, lang: this.lang };

    const badges = $('.detail-desktop-badges .detail-badge').toArray()
      .map(element => $(element).text().trim());
    const type = badges[0] ?? '';
    const statusText = $('.detail-badge-status').first().text().trim().toLowerCase();
    const status = STATUSES[statusText] ?? 3;
    const author = this.credit($, 'Story');
    const artist = this.credit($, 'Art');
    const genres = [
      type,
      ...$('.detail-genres a.genre-tag:not(.tracker-tag)').toArray().map(element => $(element).text().trim()),
    ].map(text => text.trim()).filter(Boolean);
    const altTitles = $('.detail-alt-primary, .alt-title-line').toArray()
      .map(element => $(element).text().trim())
      .filter(Boolean);
    const description = $('#detailSynopsis').first().text().trim();
    const altBlock = altTitles.length > 0 ? `Alternative titles:\n${altTitles.join('\n')}` : '';

    return {
      title,
      url: mangaUrl,
      thumbnailUrl: this.absUrl(this.cleanCover($('img.detail-cover').first().attr('src'))),
      lang: this.lang,
      author: author || undefined,
      artist: artist || undefined,
      status,
      genre: [...new Set(genres)].join(', ') || undefined,
      description: [description, altBlock].filter(Boolean).join('\n\n') || undefined,
    };
  }

  private credit($: CheerioAPI, role: string): string {
    let names = '';
    $('.detail-credit-group').each((_index, element) => {
      const $group = $(element);
      const label = $group.find('.detail-credit-label').first().text().trim();
      if (label.toLowerCase() !== role.toLowerCase()) return;
      names = $group.find('a.meta-link').toArray().map(a => $(a).text().trim()).filter(Boolean).join(', ');
    });
    return names;
  }

  private slugFrom(mangaUrl: string): string {
    try {
      const segments = new URL(mangaUrl).pathname.split('/').filter(Boolean);
      return segments[1] ?? '';
    } catch {
      return '';
    }
  }

  async getChapterList(mangaUrl: string): Promise<Chapter[]> {
    const slug = this.slugFrom(mangaUrl);
    if (!slug) return [];
    const chapters: Chapter[] = [];
    let page = 1;
    let pages = 1;

    do {
      const params = new URLSearchParams({
        manga: slug,
        limit: '100',
        page: String(page),
      });
      const res = await this.get(`${this.baseUrl}/wp-json/mm/v1/chapters?${params.toString()}`);
      const data = (typeof res.data === 'string' ? JSON.parse(res.data) : res.data) as ChaptersResponse;
      const $ = this.$(String(data.html ?? ''));

      $('li.chapter-item').each((_index, element) => {
        const $item = $(element);
        const link = $item.find('a.chapter-link').first();
        const url = this.absUrl(link.attr('href') ?? '');
        const name = link.text().trim();
        if (!url || !name) return;
        const number = Number.parseFloat($item.attr('data-cnum') ?? '');
        const date = $item.find('time.chapter-time').first().attr('datetime');
        const parsedDate = date ? Date.parse(date) : Number.NaN;
        chapters.push({
          name,
          url,
          chapterNumber: Number.isFinite(number) ? number : undefined,
          dateUpload: Number.isNaN(parsedDate) ? undefined : parsedDate,
        });
      });

      pages = Number.isFinite(data.pages) ? data.pages : 1;
      page += 1;
    } while (page <= pages && page <= 100);

    return chapters;
  }

  async getPageList(chapterUrl: string): Promise<Page[]> {
    const res = await this.get(chapterUrl);
    const $ = this.$(String(res.data));
    return $('img.reader-page-img').toArray().map((element, index) => ({
      index,
      imageUrl: this.absUrl($(element).attr('src') ?? ''),
    })).filter(page => page.imageUrl);
  }
}

export default MangahotScraper;
