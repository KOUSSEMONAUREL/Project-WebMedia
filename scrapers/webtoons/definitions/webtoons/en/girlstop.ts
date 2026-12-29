import type { CheerioAPI } from 'cheerio';
import { BaseScraper } from '../../../engine/base';
import type { Chapter, Manga, Page, SearchResult } from '../../../engine/types';

const TITLE_SUFFIX = / - nude galleries.*$/;

function parseDate(value?: string): number | undefined {
  const text = value?.trim();
  if (!text) return undefined;
  const lower = text.toLowerCase();
  if (lower.includes('today') || lower.includes('just now') || lower.includes('recently')) return Date.now();
  if (lower.includes('yesterday')) return Date.now() - 86_400_000;
  const parsed = Date.parse(text);
  return Number.isFinite(parsed) ? parsed : undefined;
}

export class GirlsTopScraper extends BaseScraper {
  readonly name = 'GirlsTop';
  readonly baseUrl = 'https://en.girlstop.info';
  readonly lang = 'en';

  private parseList(html: string): SearchResult {
    const $ = this.$(html);
    const mangas: Manga[] = [];
    $('.thumbs .thumb').each((_index, element) => {
      const thumb = $(element);
      const link = thumb.find('.post_title a').first();
      const href = link.attr('href')?.trim();
      if (!href) return;
      const title = link.text().trim();
      if (!title) return;
      const img = thumb.find('picture img, img').first();
      const thumbnailUrl = img.attr('src') || img.attr('data-src') || '';
      mangas.push({
        title,
        url: this.absUrl(href),
        thumbnailUrl: thumbnailUrl ? this.absUrl(thumbnailUrl) : '',
        lang: this.lang,
      });
    });
    return { mangas, hasNextPage: $('li.next a').length > 0 };
  }

  override async getPopular(page = 1): Promise<SearchResult> {
    const path = page === 1 ? '/filter.php?srt=viw' : `/filter.php?srt=viw&page=${page - 1}`;
    const res = await this.get(path);
    return this.parseList(String(res.data));
  }

  override async getLatest(page = 1): Promise<SearchResult> {
    const path = page === 1 ? '/index.php' : `/index.php?page=${page - 1}`;
    const res = await this.get(path);
    return this.parseList(String(res.data));
  }

  override async getSearch(query: string, page = 1): Promise<SearchResult> {
    const trimmed = query.trim();
    if (!trimmed) {
      const path = page === 1 ? '/filter.php?srt=viw' : `/filter.php?srt=viw&page=${page - 1}`;
      const res = await this.get(path);
      return this.parseList(String(res.data));
    }
    const body = new URLSearchParams({ text: trimmed });
    const res = await this.post('/models.php', body, {
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    });
    return this.parseList(String(res.data));
  }

  override async getMangaDetails(mangaUrl: string): Promise<Partial<Manga>> {
    const url = this.absUrl(mangaUrl);
    const res = await this.get(url);
    const $ = this.$(String(res.data));
    if (url.includes('psto.php')) {
      const title = $('h1').first().text().trim() || $('.post_title a').first().text().trim();
      const firstImage = $('a.fullimg').first().attr('href');
      return {
        title,
        url,
        thumbnailUrl: firstImage ? this.absUrl(firstImage) : '',
        lang: this.lang,
      };
    }
    const title = ($('h1.index').first().text() || $('h1').first().text()).trim().replace(TITLE_SUFFIX, '').trim();
    const description = $('#modeldesc').text().trim();
    const cover = $('.model-cover img').first().attr('src') || $('.tiles-wrap img').first().attr('src') || '';
    return {
      title,
      url,
      thumbnailUrl: cover ? this.absUrl(cover) : '',
      lang: this.lang,
      description: description || undefined,
      status: url.includes('models.php') ? 1 : 0,
    };
  }

  private parseModelChapters(html: string): Chapter[] {
    const $ = this.$(html);
    const chapters: Chapter[] = [];
    $('.thumbs .thumb').each((_index, element) => {
      const thumb = $(element);
      const link = thumb.find('.post_title a').first();
      const href = link.attr('href')?.trim();
      const name = link.text().trim();
      if (!href || !name) return;
      const dateRow = thumb.find('tr').filter((_i, row) => {
        const firstCell = $(row).find('td').first().text();
        return firstCell.includes('Approved');
      }).first();
      const dateText = dateRow.length > 0 ? dateRow.find('td').last().text() : undefined;
      chapters.push({
        name,
        url: this.absUrl(href),
        dateUpload: parseDate(dateText),
      });
    });
    return chapters;
  }

  override async getChapterList(mangaUrl: string): Promise<Chapter[]> {
    const url = this.absUrl(mangaUrl);
    if (url.includes('psto.php')) {
      return [{ name: 'Gallery', url, chapterNumber: 1 }];
    }
    const chapters: Chapter[] = [];
    let nextUrl: string | undefined = url;
    const visited = new Set<string>();
    while (nextUrl && !visited.has(nextUrl) && visited.size < 100) {
      visited.add(nextUrl);
      const res = await this.get(nextUrl);
      const html = String(res.data);
      chapters.push(...this.parseModelChapters(html));
      const $: CheerioAPI = this.$(html);
      const nextHref = $('li.next a').first().attr('href');
      nextUrl = nextHref ? this.absUrl(nextHref) : undefined;
    }
    return chapters;
  }

  override async getPageList(chapterUrl: string): Promise<Page[]> {
    const url = this.absUrl(chapterUrl);
    const res = await this.get(url);
    const $ = this.$(String(res.data));
    const pages: Page[] = [];
    $('a.fullimg').each((_index, element) => {
      const href = $(element).attr('href')?.trim();
      if (!href) return;
      pages.push({ index: pages.length, imageUrl: this.absUrl(href) });
    });
    return pages;
  }
}
