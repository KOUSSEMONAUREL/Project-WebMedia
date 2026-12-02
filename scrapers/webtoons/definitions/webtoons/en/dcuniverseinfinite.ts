import { BaseScraper } from '../../../engine/base';
import type { Chapter, Manga, Page, SearchResult } from '../../../engine/types';

/**
 * Transcompilation of keiyoushi `en/dcuniverseinfinite`
 * (DCUniverseInfinite.kt + Dto.kt), catalogue, series page, chapters and
 * readable page URLs.
 *
 * The catalogue is the public `search_proxy` API behind the `x-consumer-key`
 * header, and series pages are `/comics/series/<slug>/<uuid>`. Reading pages
 * needs a signed-in account; `getPageList` follows the same rights check as the
 * upstream source and reports the login requirement when the book is locked.
 */

const CONSUMER_KEY = 'DA59dtVXYLxajktV';
const PER_PAGE = 20;
const DOC_TYPE = 'comicseries';
const RECENTLY_UPDATED = { field: 'last_released', direction: 'desc' };
const ISSUE_NUMBER_REGEX = /\d+(\.\d+)?/;

interface TagDto {
  categories?: string[] | null;
  name: string;
}

interface SeriesRecordDto {
  uuid: string;
  slug?: string | null;
  title?: string | null;
  description?: string | null;
  base_asset_url?: string | null;
  tags?: TagDto[] | null;
}

interface PageInfoDto {
  current_page?: number;
  num_pages?: number;
}

interface SearchResponseDto {
  records?: {
    comicseries?: SeriesRecordDto[] | null;
  } | null;
  info?: {
    comicseries?: PageInfoDto | null;
  } | null;
}

interface SeriesDto {
  uuid: string;
  slug?: string | null;
  title?: string | null;
  description?: string | null;
  base_asset_url?: string | null;
  tags?: TagDto[] | null;
  age_rating?: string | null;
  num_books?: Record<string, number> | null;
}

interface CreatorDto {
  name?: string | null;
}

interface SeriesBookDto {
  uuid: string;
  slug?: string | null;
  issue_number?: string | null;
  title?: string | null;
  publish_date?: string | null;
  release_date?: string | null;
  authors?: CreatorDto[] | null;
  pencillers?: CreatorDto[] | null;
}

interface SeriesBooksDto {
  num_pages?: number;
  values?: SeriesBookDto[] | null;
}

interface RightsPayloadDto {
  rights?: {
    can_read?: boolean;
  } | null;
}

interface DownloadPageDto {
  uuid?: string | null;
  job_id?: string | null;
  format?: string | null;
  num_pages?: number;
  images?: {
    signed_url?: string | null;
    page_number?: number;
  }[] | null;
}

interface SearchBody {
  page: number;
  per_page: number;
  document_types: string[];
  q?: string;
  filters: Record<string, Record<string, string>>;
  sort_field: Record<string, string>;
  sort_direction: Record<string, string>;
  apply_transform: boolean;
}

function creatorNames(books: SeriesBookDto[], select: (book: SeriesBookDto) => CreatorDto[] | null | undefined): string | undefined {
  const names = Array.from(new Set(
    books.flatMap(book => (select(book) ?? []).map(creator => creator.name).filter((name): name is string => Boolean(name))),
  )).slice(0, 5);
  return names.join(', ') || undefined;
}

function bookTypes(series: SeriesDto): string[] {
  const counts = series.num_books ?? {};
  return ['issue', 'volume', 'omnibus'].filter(type => (counts[type] ?? 0) > 0);
}

function typeLabel(type: string): string {
  return type.charAt(0).toUpperCase() + type.slice(1) + 's';
}

export class DcuniverseinfiniteScraper extends BaseScraper {
  readonly name = 'DC Universe Infinite';
  readonly baseUrl = 'https://www.dcuniverseinfinite.com';
  readonly lang = 'en';

  private apiHeaders(): Record<string, string> {
    return {
      'x-consumer-key': CONSUMER_KEY,
      Accept: 'application/json',
    };
  }

  private uuidFrom(mangaUrl: string): string {
    const segments = mangaUrl.split('?')[0].split('/').filter(Boolean);
    return segments[segments.length - 1] ?? '';
  }

  private seriesPath(series: SeriesDto): string {
    return `/comics/series/${series.slug ?? 'comic'}/${series.uuid}`;
  }

  private thumbnail(baseAssetUrl: string | null | undefined): string {
    if (!baseAssetUrl) return '';
    return `${baseAssetUrl}/box.jpg?w=600&auto=format,compress`;
  }

  private toManga(record: SeriesRecordDto): Manga {
    return {
      title: record.title ?? '',
      url: `/comics/series/${record.slug ?? 'comic'}/${record.uuid}`,
      thumbnailUrl: this.thumbnail(record.base_asset_url),
      description: record.description ?? undefined,
      lang: this.lang,
    };
  }

  private async search(page: number, query: string | undefined, trendingOnly: boolean): Promise<SearchResult> {
    const body: SearchBody = {
      page,
      per_page: PER_PAGE,
      document_types: [DOC_TYPE],
      filters: { [DOC_TYPE]: trendingOnly ? { data_driven_tags: 'Trending' } : {} },
      sort_field: { [DOC_TYPE]: RECENTLY_UPDATED.field },
      sort_direction: { [DOC_TYPE]: RECENTLY_UPDATED.direction },
      apply_transform: true,
    };
    if (query) body.q = query;

    const res = await this.post('/api/search_proxy/1/search', body, { headers: this.apiHeaders() });
    const data = res.data as SearchResponseDto;
    const records = data.records?.comicseries ?? [];
    const info = data.info?.comicseries;
    const current = info?.current_page ?? page;
    const pages = info?.num_pages ?? page;
    return {
      mangas: records.map(record => this.toManga(record)),
      hasNextPage: current < pages,
    };
  }

  async getPopular(page = 1): Promise<SearchResult> {
    return this.search(page, undefined, true);
  }

  async getLatest(page = 1): Promise<SearchResult> {
    return this.search(page, undefined, false);
  }

  async getSearch(query: string, page = 1): Promise<SearchResult> {
    return this.search(page, query.trim() || undefined, false);
  }

  private async fetchSeries(uuid: string): Promise<SeriesDto | null> {
    if (!uuid) return null;
    const res = await this.get(`/api/comics/1/series/${encodeURIComponent(uuid)}/?trans=en`, {
      headers: this.apiHeaders(),
    });
    return res.data as SeriesDto;
  }

  async getMangaDetails(mangaUrl: string): Promise<Partial<Manga>> {
    const series = await this.fetchSeries(this.uuidFrom(mangaUrl));
    if (!series) return { url: this.absUrl(mangaUrl), lang: this.lang };
    const genres = (series.tags ?? [])
      .filter(tag => !(tag.categories ?? []).some(category => category.toLowerCase() === 'data driven'))
      .map(tag => tag.name);
    if (series.age_rating) genres.push(series.age_rating);

    const firstType = bookTypes(series)[0];
    let books: SeriesBookDto[] = [];
    if (firstType) {
      const firstPage = await this.fetchBooksPage(series.uuid, firstType, 1);
      books = firstPage.values ?? [];
    }

    return {
      title: series.title ?? '',
      url: this.absUrl(this.seriesPath(series)),
      thumbnailUrl: this.thumbnail(series.base_asset_url),
      author: creatorNames(books, book => book.authors),
      artist: creatorNames(books, book => book.pencillers),
      description: series.description ?? undefined,
      genre: genres.join(', ') || undefined,
      lang: this.lang,
    };
  }

  private async fetchBooksPage(uuid: string, type: string, page: number): Promise<SeriesBooksDto> {
    const res = await this.get(
      `/api/comics/1/series/${encodeURIComponent(uuid)}/books/${encodeURIComponent(type)}?page=${page}&trans=en`,
      { headers: this.apiHeaders() },
    );
    return res.data as SeriesBooksDto;
  }

  private async fetchAllBooks(uuid: string, type: string): Promise<SeriesBookDto[]> {
    let page = 1;
    let result = await this.fetchBooksPage(uuid, type, page);
    const books = [...(result.values ?? [])];
    const pages = result.num_pages ?? 1;
    while (page < pages) {
      page++;
      result = await this.fetchBooksPage(uuid, type, page);
      const values = result.values ?? [];
      if (values.length === 0) break;
      books.push(...values);
    }
    return books;
  }

  async getChapterList(mangaUrl: string): Promise<Chapter[]> {
    const series = await this.fetchSeries(this.uuidFrom(mangaUrl));
    if (!series) return [];
    const chapters: Chapter[] = [];
    for (const type of bookTypes(series)) {
      const books = await this.fetchAllBooks(series.uuid, type);
      const mapped = books.map(book => {
        const issueMatch = type === 'issue' ? ISSUE_NUMBER_REGEX.exec(book.issue_number ?? '') : null;
        const number = issueMatch ? Number.parseFloat(issueMatch[0]) : NaN;
        const date = Date.parse(book.publish_date ?? book.release_date ?? '');
        return {
          name: book.title ?? (book.issue_number ? `Issue #${book.issue_number}` : typeLabel(type)),
          url: `/comics/book/${book.slug ?? series.slug ?? 'comic'}/${book.uuid}/c/reader`,
          chapterNumber: Number.isNaN(number) ? undefined : number,
          scanlator: typeLabel(type),
          dateUpload: Number.isNaN(date) ? undefined : date,
        };
      });
      if (type === 'issue') {
        mapped.sort((a, b) => (a.chapterNumber ?? -1) - (b.chapterNumber ?? -1));
      }
      chapters.push(...mapped.reverse());
    }
    return chapters;
  }

  private uuidFromChapter(chapterUrl: string): string {
    const segments = this.absUrl(chapterUrl).split('?')[0].split('/').filter(Boolean);
    return segments[segments.length - 3] ?? '';
  }

  private decodeJwtPayload(jwt: string): RightsPayloadDto {
    const parts = jwt.split('.');
    if (parts.length < 2) return {};
    const json = Buffer.from(parts[1], 'base64url').toString('utf8');
    return JSON.parse(json) as RightsPayloadDto;
  }

  async getPageList(chapterUrl: string): Promise<Page[]> {
    const bookUuid = this.uuidFromChapter(chapterUrl);
    if (!bookUuid) return [];

    const rightsRes = await this.get(`/api/5/1/rights/comic/${encodeURIComponent(bookUuid)}?trans=en`, {
      headers: this.apiHeaders(),
    });
    const jwt = rightsRes.data as string;
    const rights = this.decodeJwtPayload(jwt);
    if (!rights.rights?.can_read) {
      throw new Error('DC Universe Infinite: log in with an account that can read this issue');
    }

    const pageHeaders = { ...this.apiHeaders(), 'x-auth-jwt': jwt };
    const images: string[] = [];
    let page = 1;
    let current = await this.fetchDownload(page, pageHeaders);
    while (true) {
      for (const image of current.images ?? []) {
        if (!image.signed_url) continue;
        const key = `${current.uuid ?? ''}${image.page_number ?? ''}${current.job_id ?? ''}${current.format ?? ''}`;
        images.push(`${image.signed_url}#${key}`);
      }
      if (page >= (current.num_pages ?? 1)) break;
      page++;
      current = await this.fetchDownload(page, pageHeaders);
    }
    return images.map((imageUrl, index) => ({ index, imageUrl }));
  }

  private async fetchDownload(page: number, headers: Record<string, string>): Promise<DownloadPageDto> {
    const res = await this.get(`/api/comics/1/book/download/?page=${page}&quality=SD&trans=en`, { headers });
    return res.data as DownloadPageDto;
  }
}

export default DcuniverseinfiniteScraper;
