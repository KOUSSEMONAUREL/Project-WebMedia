import { BaseScraper } from '../../../engine/base';
import type { Manga, Chapter, Page, SearchResult } from '../../../engine/types';

/**
 * Transcompilation of keiyoushi `en/ebookrenta` (EbookRenta.kt + Dto.kt).
 *
 * The site was rewritten upstream (2026-12): the catalogue is now the JSON
 * API `GET /ext/search/?word=…&per_page=60&page=N&sort=…` (sorts:
 * `sales_month` par défaut, `latest_release_at`), the series page is
 * `/item/<series_id>` and the reader is `/read/?ser=<prd_ser>` (the sample
 * flag adds `&smpl=1`). Requests carry the `r_gate=1; rbc=1002` cookies and
 * `include_adult=1` so the full catalogue is returned.
 *
 * Verified upstream only: the CI runner gets the AWS WAF challenge
 * (`202`, `x-amzn-waf-action: challenge`) on every endpoint, so live
 * validation is deferred to a local/VPN recheck.
 */

interface SeriesItem {
  series_id: string;
  series_name: string;
  author?: string[] | null;
  genre_main?: string[] | null;
  is_completed?: boolean | null;
  series_desc?: string | null;
  last_prd_ser?: string | null;
}

interface SearchResponse {
  total: number;
  items: SeriesItem[];
}

const PAGE_SIZE = 60;
const COVER_HOST = 'https://img.ebookrenta.com/lc/sc/item/cover';

export class EbookRentaScraper extends BaseScraper {
  readonly name = 'EbookRenta';
  readonly baseUrl = 'https://www.ebookrenta.com';
  readonly lang = 'en';

  private readonly cookies = 'r_gate=1; rbc=1002';

  private async fetchSearch(query: string, page: number, sort: string): Promise<SearchResult> {
    const params = new URLSearchParams({
      word: query,
      include_adult: '1',
      per_page: String(PAGE_SIZE),
      page: String(page),
      sort,
    });
    const res = await this.get(`${this.baseUrl}/ext/search/?${params.toString()}`, {
      headers: {
        'X-Requested-With': 'XMLHttpRequest',
        Accept: 'application/json',
        Cookie: this.cookies,
      },
    });
    const data = res.data as SearchResponse;
    const items = Array.isArray(data.items) ? data.items : [];
    const mangas: Manga[] = items.map((item) => ({
      title: item.series_name,
      url: `${this.baseUrl}/item/${item.series_id}`,
      thumbnailUrl: item.last_prd_ser
        ? `${COVER_HOST}/9-${item.last_prd_ser}-c400.jpg`
        : '',
      lang: this.lang,
    }));
    return { mangas, hasNextPage: page * PAGE_SIZE < data.total };
  }

  async getPopular(page = 1): Promise<SearchResult> {
    return this.fetchSearch('', page, 'sales_month');
  }

  async getLatest(page = 1): Promise<SearchResult> {
    return this.fetchSearch('', page, 'latest_release_at');
  }

  async getSearch(query: string, page = 1): Promise<SearchResult> {
    return this.fetchSearch(query.trim(), page, 'relevance');
  }

  private seriesId(mangaUrl: string): string {
    try {
      const segments = new URL(mangaUrl, this.baseUrl).pathname.split('/').filter(Boolean);
      const itemIndex = segments.indexOf('item');
      if (itemIndex >= 0 && segments[itemIndex + 1]) return segments[itemIndex + 1];
      return segments.pop() ?? mangaUrl;
    } catch {
      return mangaUrl;
    }
  }

  private async fetchSeriesHtml(mangaUrl: string): Promise<string> {
    const res = await this.get(`${this.baseUrl}/item/${this.seriesId(mangaUrl)}`, {
      headers: { Cookie: this.cookies },
    });
    return String(res.data);
  }

  async getMangaDetails(mangaUrl: string): Promise<Partial<Manga>> {
    const $ = this.$(await this.fetchSeriesHtml(mangaUrl));
    const title = $('h1.series-summary__title').first().text().trim();
    const author = $('.series-summary__author-list a').toArray()
      .map((element) => $(element).text().trim())
      .filter(Boolean)
      .join(', ') || undefined;
    const description = $('.series_description p').first().text().trim() || undefined;
    const genre = $('.series-summary__genre a').toArray()
      .map((element) => $(element).text().trim().replace(/_/g, ' '))
      .filter(Boolean)
      .join(', ') || undefined;
    const complete = $('.series-summary__badge--complete').first().attr('data-complete');
    const status: Manga['status'] = complete === '1' ? 0 : complete === '0' ? 1 : undefined;
    const thumbnail = $('img.series-cover__img').first().attr('data-src')
      ?? $('img.series-cover__img').first().attr('src')
      ?? '';
    return {
      title: title || undefined,
      url: `${this.baseUrl}/item/${this.seriesId(mangaUrl)}`,
      thumbnailUrl: thumbnail ? this.absUrl(thumbnail) : '',
      description,
      author,
      genre,
      status,
      lang: this.lang,
    };
  }

  async getChapterList(mangaUrl: string): Promise<Chapter[]> {
    const $ = this.$(await this.fetchSeriesHtml(mangaUrl));
    const chapters: Chapter[] = [];

    $('li.prd-card').each((_, element) => {
      const card = $(element);
      const flag = (name: string): boolean =>
        card.find(`[data-${name}]`).first().attr(`data-${name}`) === '1';
      const locked = !flag('free') && !flag('menfree') && !flag('read');
      const preview = locked && flag('sml');
      const link = card.find('a[href*="/read/?ser="]').first().attr('href') ?? '';

      let ser = '';
      try {
        ser = new URL(this.absUrl(link)).searchParams.get('ser') ?? '';
      } catch {
        ser = '';
      }
      if (!ser) return;

      const name = card.find('.prd-card__title').first().text().trim();
      const date = card.find('time[data-unidate]').first().attr('data-unidate') ?? '';
      const dateUpload = date ? Date.parse(date) : Number.NaN;

      chapters.push({
        name: `${locked ? (preview ? '🔒 (Preview) ' : '🔒 ') : ''}${name}`,
        url: `${this.baseUrl}/read/?ser=${ser}${preview ? '&smpl=1' : ''}`,
        dateUpload: Number.isNaN(dateUpload) ? undefined : dateUpload,
      });
    });

    return chapters.reverse();
  }

  async getPageList(chapterUrl: string): Promise<Page[]> {
    const res = await this.get(this.absUrl(chapterUrl), {
      headers: { Cookie: this.cookies },
    });
    const $ = this.$(String(res.data));
    const script = $('script').toArray()
      .map((element) => $(element).html() ?? '')
      .find((text) => text.includes('eKey'));
    if (!script) return [];

    const urlBase = /var url_base = "(https?:[^"]+)"/.exec(script)?.[1]?.replace(/\\\//g, '/');
    const key = /eKey = "([0-9a-f]+)"/.exec(script)?.[1];
    const maxPage = Number.parseInt(/max_page = parseInt\((\d+)\)/.exec(script)?.[1] ?? '0', 10);
    if (!urlBase || !key || !maxPage) return [];

    return Array.from({ length: maxPage }, (_, index) => ({
      index,
      imageUrl: `${urlBase}${String(index + 1).padStart(4, '0')}.bin#${key}`,
    }));
  }
}
