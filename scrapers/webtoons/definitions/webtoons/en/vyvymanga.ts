import { BaseScraper } from '../../../engine/base';
import type { Manga, Chapter, Page, SearchResult } from '../../../engine/types';

export class VyvyMangaScraper extends BaseScraper {
  readonly name = 'VyvyManga';
  readonly baseUrl = 'https://mangavyvy.net';
  readonly lang = 'en';

  async getPopular(page = 1): Promise<SearchResult> {
    const url = page === 1 ? '/search' : `/search?page=${page}`;
    return this.parseMangasPage((await this.get(url, { headers: { Cookie: 'design=v2' } })).data);
  }

  async getLatest(page = 1): Promise<SearchResult> {
    const url = `/search?sort=updated_at${page === 1 ? '' : `&page=${page}`}`;
    return this.parseMangasPage((await this.get(url, { headers: { Cookie: 'design=v2' } })).data);
  }

  async getSearch(query: string, page = 1): Promise<SearchResult> {
    return this.parseMangasPage((await this.get('/search', { headers: { Cookie: 'design=v2' }, params: { q: query, page } })).data);
  }

  async getMangaDetails(mangaUrl: string): Promise<Partial<Manga>> {
    const res = await this.get(mangaUrl);
    const $ = this.$(res.data);
    const status = $('.pre-title:contains(Status) ~ span:not(.space)').first().text().trim();
    return {
      title: $('h1').first().text().trim() || '',
      url: mangaUrl,
      thumbnailUrl: this.absUrl($('.img-manga img').first().attr('src') || ''),
      description: $('.summary > .content').text().trim() || undefined,
      author: $('.pre-title:contains(Author) ~ a').first().text().trim() || undefined,
      artist: $('.pre-title:contains(Artist) ~ a').first().text().trim() || undefined,
      genre: $('.pre-title:contains(Genres) ~ a')
        .map((_, el) => $(el).text().trim())
        .get()
        .join(', '),
      status: status === 'Ongoing' ? 1 : status === 'Completed' ? 2 : 0,
      lang: this.lang,
    };
  }

  async getChapterList(mangaUrl: string): Promise<Chapter[]> {
    const res = await this.get(mangaUrl);
    const $ = this.$(res.data);
    const chapters: Chapter[] = [];
    $('.list-group > a').each((_, el) => {
      const title = $(el).find('span').first().text().trim();
      const href = $(el).attr('href') ?? '';
      const dateText = $(el).find('> p').first().text().trim();
      if (title && href) {
        const dateUpload = this.parseChapterDate(dateText);
        const chapterUrl = this.absUrl(href);
        chapters.push({
          name: title,
          url: `${chapterUrl}#manga=${encodeURIComponent(mangaUrl)}&name=${encodeURIComponent(title)}`,
          dateUpload,
        });
      }
    });
    return chapters;
  }

  async getPageList(chapterUrl: string): Promise<Page[]> {
    const [hrefPart, fragment = ''] = chapterUrl.split('#');
    const params = new URLSearchParams(fragment);
    const mangaUrl = params.get('manga') ? decodeURIComponent(params.get('manga') as string) : null;
    const name = params.get('name') ? decodeURIComponent(params.get('name') as string) : null;
    let url = hrefPart;
    if (mangaUrl && name) {
      try {
        const res = await this.get(mangaUrl);
        const $ = this.$(res.data);
        const found = $('.list-group > a').toArray().find((el) => $(el).find('span').first().text().trim() === name);
        const href = found ? $(found).attr('href') : undefined;
        if (href) url = this.absUrl(href);
      } catch {
        // fall back to stored url
      }
    }
    const res = await this.get(url);
    const $ = this.$(res.data);
    return $('img.d-block')
      .map((index, el) => ({ index, imageUrl: this.absUrl($(el).attr('data-src') || '') }))
      .get();
  }

  private parseMangasPage(html: string): SearchResult {
    const $ = this.$(html);
    const mangas: Manga[] = [];
    $('.book-list .comic-card > a').each((_, el) => {
      const href = $(el).attr('href') ?? '';
      const title = $(el).find('h3').first().text().trim();
      const cover = $(el).find('img.v2-cover').first();
      const thumb = cover.attr('data-src') || cover.attr('src') || '';
      if (href && title) {
        const pathSegments = new URL(this.absUrl(href)).pathname.split('/').filter(Boolean);
        const mangaUrl = pathSegments.length >= 2 ? `/manga/${pathSegments[1]}` : href;
        mangas.push({ title, url: this.absUrl(mangaUrl), thumbnailUrl: this.absUrl(thumb), lang: this.lang });
      }
    });
    return { mangas, hasNextPage: $('[rel=next]').length > 0 };
  }

  private parseChapterDate(date: string): number | undefined {
    if (!date) return undefined;
    if (date.endsWith('ago')) {
      const number = /(\d+)/.exec(date)?.[1];
      const amount = number ? parseInt(number, 10) : NaN;
      if (!Number.isNaN(amount)) {
        const now = Date.now();
        if (date.includes('day')) return now - amount * 86_400_000;
        if (date.includes('hour')) return now - amount * 3_600_000;
        if (date.includes('minute')) return now - amount * 60_000;
        if (date.includes('second')) return now - amount * 1_000;
      }
      return undefined;
    }
    const ts = Date.parse(date);
    return Number.isNaN(ts) ? undefined : ts;
  }
}