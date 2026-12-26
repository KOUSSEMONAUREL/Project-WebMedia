import { BaseScraper } from '../../../engine/base';
import type { Chapter, Manga, MangaStatus, Page, SearchResult } from '../../../engine/types';

const MONTHS = 'January|February|March|April|May|June|July|August|September|October|November|December';

function parseDate(value: string | undefined): number | undefined {
  const raw = value?.trim();
  if (!raw) return undefined;
  const parsed = Date.parse(raw);
  return Number.isFinite(parsed) ? parsed : undefined;
}

export class ToondexScraper extends BaseScraper {
  readonly name = 'Toondex';
  readonly baseUrl = 'https://toondex.xyz';
  readonly lang = 'en';

  private toSlug(path: string): string {
    return path.replace(/^\/comics\//, '').replace(/\/+$/, '');
  }

  private async getList(route: string, page: number, query?: string): Promise<SearchResult> {
    const params = new URLSearchParams();
    if (query !== undefined) params.set('q', query);
    const suffix = params.toString() ? `?${params.toString()}` : '';
    const res = await this.get(`/${route}/${page}/${suffix}`);
    const $ = this.$(String(res.data));
    const covers = new Map<string, string>();
    $('a[href^="/comics/"]').each((_, element) => {
      const link = $(element);
      const img = link.find('img').first();
      if (img.length === 0) return;
      const href = link.attr('href');
      const src = img.attr('src');
      if (href && src && !covers.has(href)) covers.set(href, src);
    });
    const seen = new Set<string>();
    const mangas: Manga[] = [];
    $('a:has(h2.box-title)').each((_, element) => {
      const link = $(element);
      const href = link.attr('href') ?? '';
      if (!href.startsWith('/comics/')) return;
      const slug = this.toSlug(href);
      if (!slug || slug.includes('/') || seen.has(slug)) return;
      const title = link.find('h2.box-title').first().text().trim();
      if (!title) return;
      seen.add(slug);
      const cover = covers.get(href) ?? covers.get(`/comics/${slug}/`) ?? '';
      mangas.push({
        title,
        url: `/comics/${slug}/`,
        thumbnailUrl: cover ? this.absUrl(cover) : '',
        lang: this.lang,
      });
    });
    return {
      mangas,
      hasNextPage: $('a:has(.fa-angle-right)').length > 0,
    };
  }

  override async getPopular(page = 1): Promise<SearchResult> {
    return this.getList('most-view', page);
  }

  override async getLatest(page = 1): Promise<SearchResult> {
    return this.getList('latest-updates', page);
  }

  override async getSearch(query: string, page = 1): Promise<SearchResult> {
    const term = query.trim();
    if (!term) return this.getPopular(page);
    return this.getList('search', page, term);
  }

  private row($: ReturnType<ToondexScraper['$']>, label: string) {
    return $('td')
      .filter((_, element) => $(element).text().trim().replace(/:$/, '') === label)
      .first()
      .next('td');
  }

  override async getMangaDetails(mangaUrl: string): Promise<Partial<Manga>> {
    const slug = this.toSlug(mangaUrl.startsWith('http') ? new URL(mangaUrl).pathname : mangaUrl);
    if (!slug) return { url: mangaUrl, lang: this.lang };
    const res = await this.get(`/comics/${slug}/`);
    const $ = this.$(String(res.data));
    const statusText = this.row($, 'Status').text().trim();
    let status: MangaStatus;
    if (statusText === 'OnGoing') status = 1;
    else if (statusText === 'Completed') status = 0;
    else if (statusText === 'Hiatus') status = 3;

    const author = this.row($, 'Authors').find('a').map((_, element) => $(element).text().trim()).get().join(', ');
    const artist = this.row($, 'Artists').find('a').map((_, element) => $(element).text().trim()).get().join(', ');
    const type = this.row($, 'Categories').text().trim();
    const genres = this.row($, 'Genres').find('a').map((_, element) => $(element).text().trim()).get()
      .filter(Boolean);
    if (type) genres.push(type);
    const description = $('h2').filter((_, element) => $(element).text().includes('Summary')).first().next('div').text().trim();
    const cover = $('img[src*="/media/"]').first().attr('src');

    return {
      title: $('h1').first().text().trim(),
      url: `/comics/${slug}/`,
      thumbnailUrl: cover ? this.absUrl(cover) : '',
      author: author || undefined,
      artist: artist || undefined,
      description: description || undefined,
      genre: [...new Set(genres)].join(', ') || undefined,
      status,
      lang: this.lang,
    };
  }

  override async getChapterList(mangaUrl: string): Promise<Chapter[]> {
    const slug = this.toSlug(mangaUrl.startsWith('http') ? new URL(mangaUrl).pathname : mangaUrl);
    if (!slug) return [];
    const res = await this.get(`/comics/${slug}/`);
    const $ = this.$(String(res.data));
    const chapters: Chapter[] = [];
    $('#chapters-box li a').each((_, element) => {
      const link = $(element);
      const href = link.attr('href');
      const name = link.find('.font-medium').first().text().trim();
      if (!href || !name) return;
      const dateText = link.find('.font-medium').first().next('div').text().trim();
      const dateUpload = parseDate(dateText);
      const match = name.match(/(\d+(?:\.\d+)?)/);
      chapters.push({
        name,
        url: href,
        chapterNumber: match ? Number(match[1]) : undefined,
        dateUpload,
      });
    });
    return chapters;
  }

  override async getPageList(chapterUrl: string): Promise<Page[]> {
    const url = chapterUrl.startsWith('http') ? chapterUrl : this.absUrl(chapterUrl);
    const res = await this.get(url);
    const $ = this.$(String(res.data));
    const pages: Page[] = [];
    $('img[id^="row-"]').each((_, element) => {
      const img = $(element);
      const src = img.attr('data-src') || img.attr('src');
      if (!src) return;
      pages.push({
        index: pages.length,
        imageUrl: this.absUrl(src),
      });
    });
    return pages;
  }
}

export default ToondexScraper;
