import { BaseScraper } from '../../../engine/base';
import type { Manga, MangaStatus, Chapter, Page, SearchResult } from '../../../engine/types';

const PAGE_SIZE = 48;

export class MangamikanScraper extends BaseScraper {
  readonly name = 'MangaMikan';
  readonly baseUrl = 'https://mangamikan.com';
  readonly lang = 'en';

  async getPopular(page = 1): Promise<SearchResult> {
    return this.browse(page, 'popular');
  }

  async getLatest(page = 1): Promise<SearchResult> {
    return this.browse(page, 'updated');
  }

  async getSearch(query: string, page = 1): Promise<SearchResult> {
    const trimmed = query.trim();
    if (/^https?:\/\//i.test(trimmed)) {
      try {
        const url = new URL(trimmed);
        const segments = url.pathname.split('/').filter(Boolean);
        if (segments[0] === 'title' && segments[1]) {
          const mangaUrl = `${this.baseUrl}/title/${segments[1]}`;
          return {
            mangas: [{
              title: '',
              url: mangaUrl,
              thumbnailUrl: '',
              lang: this.lang,
            }],
            hasNextPage: false,
          };
        }
        if (segments[0] === 'read' && segments[1]) {
          const res = await this.get(trimmed);
          const $ = this.$(res.data as string);
          const reader = $('[data-reader][data-manga-slug]').first();
          const slug = reader.attr('data-manga-slug');
          const title = reader.attr('data-manga-title') ?? '';
          const cover = reader.attr('data-manga-cover');
          if (slug) {
            return {
              mangas: [{
                title,
                url: `${this.baseUrl}/title/${slug}`,
                thumbnailUrl: cover ? this.absUrl(cover) : '',
                lang: this.lang,
              }],
              hasNextPage: false,
            };
          }
        }
      } catch {
        return { mangas: [], hasNextPage: false };
      }
    }

    return this.browse(page, '', trimmed);
  }

  async getMangaDetails(mangaUrl: string): Promise<Partial<Manga>> {
    const res = await this.get(mangaUrl);
    const $ = this.$(res.data as string);
    const info = $('.book__info').first();
    const credit = info.find('.book__credit').first().text().split('·').map(part => part.trim());
    const statusMap: Record<string, MangaStatus> = {
      ongoing: 1,
      completed: 0,
      hiatus: 3,
    };
    const statusText = credit[0]?.toLowerCase() ?? '';
    const author = credit.find(part => part.startsWith('By '))?.replace(/^By\s+/, '');
    const genres = info.find('nav.chips a').toArray()
      .map(el => $(el).text().trim())
      .filter(Boolean);
    const alt = info.find('.book__alt').first().text().trim();
    const description = $('.synopsis .clamp').first().text().trim();
    const cover = $('.book__cover img').first();
    const coverSrc = cover.attr('src') || cover.attr('data-src') || '';
    return {
      title: info.find('h1').first().text().trim(),
      url: this.absUrl(mangaUrl),
      thumbnailUrl: coverSrc ? this.absUrl(coverSrc) : '',
      author: author || undefined,
      description: [description, alt ? `Alternative : ${alt}` : ''].filter(Boolean).join('\n\n') || undefined,
      genre: genres.join(', ') || undefined,
      status: statusMap[statusText] ?? undefined,
      lang: this.lang,
    };
  }

  async getChapterList(mangaUrl: string): Promise<Chapter[]> {
    const res = await this.get(mangaUrl);
    const $ = this.$(res.data as string);
    return $('.chapterlist li[data-chapter-id]').toArray().map(el => {
      const $el = $(el);
      const id = $el.attr('data-chapter-id') ?? '';
      const nameEl = $el.find('.chapterlist__name').first().clone();
      nameEl.children().remove();
      const date = $el.find('time').first().attr('datetime');
      return {
        name: nameEl.text().trim(),
        url: `${this.baseUrl}/read/${id}`,
        dateUpload: date ? new Date(date).getTime() || undefined : undefined,
      };
    }).filter(chapter => Boolean(chapter.url));
  }

  async getPageList(chapterUrl: string): Promise<Page[]> {
    const res = await this.get(chapterUrl);
    const $ = this.$(res.data as string);
    return $('figure.rpage img').toArray()
      .map((el, index) => ({ index, imageUrl: this.absUrl($(el).attr('src') ?? '') }))
      .filter(page => Boolean(page.imageUrl));
  }

  private async browse(page: number, sort: string, query = ''): Promise<SearchResult> {
    const params = new URLSearchParams();
    if (query) params.set('q', query);
    if (sort) params.set('sort', sort);
    params.set('per_page', String(PAGE_SIZE));
    params.set('page', String(page));
    const res = await this.get(`${this.baseUrl}/browse?${params.toString()}`);
    const $ = this.$(res.data as string);
    const mangas: Manga[] = [];
    $('main article.card').each((_i, el) => {
      const $el = $(el);
      const link = $el.find('.card__title a').first();
      const href = link.attr('href')?.trim();
      if (!href) return;
      mangas.push({
        title: link.text().trim(),
        url: this.absUrl(href),
        thumbnailUrl: this.absUrl($el.find('img').first().attr('src') ?? ''),
        lang: this.lang,
      });
    });
    return {
      mangas,
      hasNextPage: $('nav.pager a[rel="next"]').length > 0,
    };
  }
}
