import { BaseScraper } from '../../../engine/base';
import type { Chapter, Manga, Page, SearchResult } from '../../../engine/types';

/**
 * Transcompilation of keiyoushi `en/mangabolt` (MangaBolt.kt), catalogue,
 * series page and chapters.
 *
 * Upstream dropped the JSON API (`/manga-list/?page=N` now 404s,
 * `{"message":"The route manga-list could not be found."}`) for the server
 * rendered `/search` page (2026-12):
 * - Popular: `/search?page=N`; Latest: `/search?sort=updated&page=N`;
 *   Search: `/search?q=<query>&page=N`.
 * - Cards: `article.series-card` → `h3 a`, cover `.cover-link img`.
 * - Details: `section.series-overview` (`h1`, `.series-cover img`,
 *   `.series-description`, `.genre-list a`, `.series-facts dt Status`).
 * - Chapters: series page `?chapters=all` →
 *   `ol[data-full-chapters] li[data-chapter-entry] > a`
 *   (`.chapter-row-copy`, `time[datetime]`).
 * - Pages: `[data-reader-stage] [data-page-slot] img`.
 *
 * Verified live 2026-12-10 (`curl -4`): `/search?page=1` 200 with 24 cards,
 * `a[rel=next]` present, series page `?chapters=all` renders 26 chapters.
 * Note: the CI runner's Node TLS fingerprint is challenge-blocked
 * (`cf-mitigated: challenge`), so runtime verification is deferred to a
 * local/VPN recheck.
 */

export class MangaBoltScraper extends BaseScraper {
  readonly name = 'MangaBolt';
  readonly baseUrl = 'https://mangabolt.com';
  readonly lang = 'en';

  async getPopular(page = 1): Promise<SearchResult> {
    return this.getMangaList(page, '', []);
  }

  async getLatest(page = 1): Promise<SearchResult> {
    return this.getMangaList(page, '', [['sort', 'updated']]);
  }

  async getSearch(query: string, page = 1): Promise<SearchResult> {
    return this.getMangaList(page, query.trim(), []);
  }

  private async getMangaList(
    page: number,
    query: string,
    params: Array<[string, string]>,
  ): Promise<SearchResult> {
    const search = new URLSearchParams();
    if (query) search.set('q', query);
    for (const [key, value] of params) {
      if (value) search.set(key, value);
    }
    search.set('page', String(page));

    const res = await this.get(`${this.baseUrl}/search?${search.toString()}`);
    const $ = this.$(String(res.data));
    const mangas: Manga[] = $('article.series-card h3 a').toArray()
      .map((element) => {
        const link = $(element);
        const href = (link.attr('href') ?? '').trim();
        const image = link.closest('article').find('.cover-link img').first().attr('src') ?? '';
        return {
          title: link.text().trim(),
          url: this.absUrl(href),
          thumbnailUrl: image ? this.absUrl(image) : '',
          lang: this.lang,
        };
      })
      .filter((manga) => manga.title && manga.url);

    return {
      mangas,
      hasNextPage: $('.pagination a[rel=next]').length > 0,
    };
  }

  async getMangaDetails(mangaUrl: string): Promise<Partial<Manga>> {
    const url = this.absUrl(mangaUrl);
    const res = await this.get(url);
    const $ = this.$(String(res.data));
    const overview = $('section.series-overview').first();

    const title = overview.find('h1').first().text().trim();
    const thumbnail = overview.find('.series-cover img').first().attr('src') ?? '';
    const description = overview.find('.series-description').first().text().trim() || undefined;
    const genre = overview.find('.genre-list a').toArray()
      .map((element) => $(element).text().trim())
      .filter(Boolean)
      .join(', ') || undefined;

    const statusText = overview.find('.series-facts dt:contains(Status) + dd')
      .first()
      .text()
      .trim()
      .toLowerCase();
    const status: Manga['status'] = statusText === 'publishing' || statusText === 'ongoing'
      ? 1
      : statusText === 'finished' || statusText === 'completed'
        ? 0
        : statusText === 'on hiatus'
          ? 3
          : statusText === 'discontinued' || statusText === 'cancelled'
            ? 2
            : undefined;

    return {
      title: title || undefined,
      url,
      thumbnailUrl: thumbnail ? this.absUrl(thumbnail) : undefined,
      description,
      genre,
      status,
      lang: this.lang,
    };
  }

  async getChapterList(mangaUrl: string): Promise<Chapter[]> {
    const res = await this.get(this.absUrl(mangaUrl), {
      params: { chapters: 'all' },
    });
    const $ = this.$(String(res.data));
    const chapters: Chapter[] = [];

    $('ol[data-full-chapters] li[data-chapter-entry] > a').each((_, element) => {
      const link = $(element);
      const href = (link.attr('href') ?? '').trim();
      if (!href) return;
      const date = link.find('time').first().attr('datetime') ?? '';
      const dateUpload = date ? Date.parse(date) : Number.NaN;
      chapters.push({
        name: link.find('.chapter-row-copy').text().trim() || link.text().trim(),
        url: this.absUrl(href),
        dateUpload: Number.isNaN(dateUpload) ? undefined : dateUpload,
      });
    });

    return chapters;
  }

  async getPageList(chapterUrl: string): Promise<Page[]> {
    const res = await this.get(this.absUrl(chapterUrl));
    const $ = this.$(String(res.data));
    return $('[data-reader-stage] [data-page-slot] img').toArray()
      .map((element, index) => ({
        index,
        imageUrl: this.absUrl($(element).attr('src') ?? ''),
      }))
      .filter((page) => page.imageUrl);
  }
}
