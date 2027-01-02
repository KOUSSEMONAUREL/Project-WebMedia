import { BaseScraper, requestAbortStorage } from '../../../engine/base';
import type { Manga, Chapter, Page, SearchResult } from '../../../engine/types';

const BASE_URL = 'https://www.luscious.net';
const API_URL = `${BASE_URL}/api/v1`;
const CDN_BASE = 'https://ah-img.luscious.net/';
const USER_AGENT = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36';
const ALBUMS_PER_PAGE = 30;
const PICTURES_PER_PAGE = 50;
const PAGES_PER_REQUEST = 40;
const PICTURES_PER_PART = 1000;
const LOGGED_OUT_LIMIT = 1000;
const OLDEST = 'date_oldest';
const POPULAR = 'rating_all_time';
const LATEST = 'date_newest';

interface CoverDto {
  url?: string | null;
  width?: number | null;
  height?: number | null;
}

interface NamedItemDto {
  id?: string;
  title?: string | null;
  url?: string | null;
}

interface TagDto {
  category?: string | null;
  text?: string | null;
  url?: string | null;
  count?: number | null;
}

interface UserDto {
  display_name?: string | null;
}

interface AlbumDto {
  id?: string;
  title?: string;
  labels?: string[] | null;
  description?: string | null;
  created?: number | null;
  modified?: number | null;
  number_of_pictures?: number | null;
  number_of_animated_pictures?: number | null;
  number_of_favorites?: number | null;
  url?: string;
  cover?: CoverDto | null;
  cover_variants?: CoverDto[] | null;
  content?: NamedItemDto | null;
  language?: NamedItemDto | null;
  tags?: TagDto[] | null;
  genres?: NamedItemDto[] | null;
  audiences?: NamedItemDto[] | null;
  created_by?: UserDto | null;
  is_manga?: boolean;
  is_sfw?: boolean;
}

interface AlbumListDto {
  info?: {
    page?: number;
    has_next_page?: boolean;
    total_items?: number;
  };
  items?: AlbumDto[] | null;
}

interface AlbumPictureListDto {
  info?: {
    total_items?: number;
    has_next_page?: boolean;
  } | null;
  items?: PictureDto[] | null;
}

interface ThumbnailDto {
  url?: string | null;
  width?: number | null;
  height?: number | null;
}

interface PictureDto {
  title?: string | null;
  url?: string | null;
  created?: number | null;
  number_of_views?: number | null;
  number_of_favorites?: number | null;
  thumbnails?: ThumbnailDto[] | null;
  url_to_original?: string | null;
  url_to_video?: string | null;
}

interface ApiErrorDto {
  error?: string;
}

interface Part {
  order: string;
  from: number;
  to: number;
  url: string;
  date: number;
}

export class LusciousScraper extends BaseScraper {
  readonly name = 'Luscious';
  readonly baseUrl = BASE_URL;
  readonly lang = 'all';

  private headers(referer = `${this.baseUrl}/`): Record<string, string> {
    return {
      'User-Agent': USER_AGENT,
      Accept: 'application/json',
      Origin: this.baseUrl,
      Referer: referer,
    };
  }

  private async requestJson<T>(url: string, init: RequestInit = {}, referer?: string): Promise<T> {
    const res = await fetch(url, {
      ...init,
      headers: {
        ...this.headers(referer),
        ...(init.body ? { 'Content-Type': 'application/json' } : {}),
        ...(init.headers as Record<string, string> | undefined),
      },
      signal: requestAbortStorage.getStore(),
    });
    const text = await res.text();
    let payload: T & ApiErrorDto = {} as T & ApiErrorDto;
    if (text) {
      try {
        payload = JSON.parse(text) as T & ApiErrorDto;
      } catch {
        if (!res.ok) throw new Error(`Luscious request failed: ${res.status}`);
        throw new Error('Invalid JSON response from Luscious');
      }
    }
    if (!res.ok) {
      throw new Error(payload.error || `Luscious request failed: ${res.status}`);
    }
    return payload;
  }

  private async apiGet<T>(path: string, id: string, referer?: string): Promise<T> {
    const url = `${API_URL}/${path}?id=${encodeURIComponent(id)}`;
    return this.requestJson<T>(url, {}, referer);
  }

  private async apiPost<T>(path: string, body: unknown, referer?: string): Promise<T> {
    return this.requestJson<T>(`${API_URL}/${path}`, {
      method: 'POST',
      body: JSON.stringify(body),
    }, referer);
  }

  private largestCover(covers: CoverDto[] | null | undefined, fallback?: CoverDto | null): string {
    const all = [...(covers ?? [])];
    if (fallback) all.push(fallback);
    const largest = all.reduce<CoverDto | undefined>((best, current) => {
      const area = (current.width ?? 0) * (current.height ?? 0);
      const bestArea = (best?.width ?? 0) * (best?.height ?? 0);
      return !best || area > bestArea ? current : best;
    }, undefined);
    return largest?.url ? this.absUrl(largest.url) : '';
  }

  private toManga(item: AlbumDto): Manga {
    return {
      title: item.title ?? '',
      url: this.absUrl(item.url ?? ''),
      thumbnailUrl: this.largestCover(item.cover_variants, item.cover),
      lang: this.lang,
    };
  }

  private async albumList(page: number, display: string, query = ''): Promise<SearchResult> {
    const filters: Array<{ name: string; value: string }> = [];
    if (query) filters.push({ name: 'search_query', value: query });
    const list = await this.apiPost<AlbumListDto>('album/list', {
      display,
      page,
      items_per_page: ALBUMS_PER_PAGE,
      filters,
    });
    return {
      mangas: (list.items ?? []).map(item => this.toManga(item)),
      hasNextPage: Boolean(list.info?.has_next_page),
    };
  }

  async getPopular(page = 1): Promise<SearchResult> {
    return this.albumList(page, POPULAR);
  }

  async getLatest(page = 1): Promise<SearchResult> {
    return this.albumList(page, LATEST);
  }

  async getSearch(query: string, page = 1): Promise<SearchResult> {
    return this.albumList(page, POPULAR, query.trim());
  }

  private albumId(url: string): string {
    let pathname = url;
    try {
      pathname = new URL(url, this.baseUrl).pathname;
    } catch {
      pathname = url.split(/[?#]/)[0];
    }
    const segments = pathname.split('/').filter(Boolean);
    let segment = '';
    if (segments[0] === 'albums') segment = segments[1] ?? '';
    else if (segments[0] === 'pictures' && segments[1] === 'album') segment = segments[2] ?? '';
    if (!segment) segment = segments[segments.length - 1] ?? '';
    const index = segment.lastIndexOf('_');
    const id = index >= 0 ? segment.slice(index + 1) : segment;
    if (!id) throw new Error('Album id not found');
    return id;
  }

  private pictureListInput(id: string, order: string, page: number): Record<string, unknown> {
    return {
      display: order,
      page,
      items_per_page: PICTURES_PER_PAGE,
      filters: [{ name: 'album_id', value: id }],
    };
  }

  private async getPicturePage(id: string, order: string, page: number): Promise<AlbumPictureListDto> {
    return this.apiPost<AlbumPictureListDto>('picture/list_in_album', this.pictureListInput(id, order, page));
  }

  private async getAlbum(id: string, order = OLDEST): Promise<{ album: AlbumDto; firstPage: AlbumPictureListDto; listed: number }> {
    const [album, firstPage] = await Promise.all([
      this.apiGet<AlbumDto>('album/get', id),
      this.getPicturePage(id, order, 1),
    ]);
    if (!album.title) throw new Error('Album not found');
    return { album, firstPage, listed: firstPage.info?.total_items ?? 0 };
  }

  private tagsOf(tags: TagDto[], category: string): string[] {
    return tags
      .filter(tag => tag.category === category)
      .map(tag => (tag.text ?? '').replace(/^[^:]*:\s*/, '').trim())
      .filter(Boolean);
  }

  private parseDetails(album: AlbumDto, listed: number): Partial<Manga> {
    const tags = album.tags ?? [];
    const genres = [
      album.language?.title,
      ...(album.labels ?? []),
      ...(album.genres ?? []).map(item => item.title),
      ...(album.audiences ?? []).map(item => item.title),
      ...tags.map(tag => tag.text),
      album.content?.title,
    ]
      .map(value => value?.trim())
      .filter((value): value is string => Boolean(value));

    const artists = this.tagsOf(tags, 'Artist');
    const artist = artists.join(', ') || undefined;
    const totalPictures = album.number_of_pictures ?? 0;
    const isCut = listed === LOGGED_OUT_LIMIT && totalPictures > listed;
    const descriptionParts: string[] = [];
    if (isCut) {
      descriptionParts.push(`Log in via WebView to list all ${totalPictures} pictures`);
    }
    if (album.description?.trim()) descriptionParts.push(album.description.trim());
    descriptionParts.push(`Pictures: ${totalPictures}`);
    if (album.number_of_animated_pictures !== undefined && album.number_of_animated_pictures !== null) {
      descriptionParts.push(`Animated Pictures: ${album.number_of_animated_pictures}`);
    }
    if (album.created_by?.display_name) {
      descriptionParts.push(`Uploader: ${album.created_by.display_name}`);
    }

    return {
      title: album.title,
      url: album.url ? this.absUrl(album.url) : undefined,
      thumbnailUrl: this.largestCover(album.cover_variants, album.cover),
      artist,
      author: artist,
      description: descriptionParts.join('\n\n') || undefined,
      genre: [...new Set(genres)].join(', ') || undefined,
    };
  }

  async getMangaDetails(mangaUrl: string): Promise<Partial<Manga>> {
    const id = this.albumId(mangaUrl);
    const { album, listed } = await this.getAlbum(id);
    const details = this.parseDetails(album, listed);
    if (!details.url) details.url = this.absUrl(mangaUrl);
    return details;
  }

  private partUrl(mangaUrl: string, order: string, from: number, to: number): string {
    const url = new URL(this.absUrl(mangaUrl));
    if (order !== OLDEST) url.searchParams.set('order', order);
    url.searchParams.set('from', String(from));
    url.searchParams.set('to', String(to));
    return url.toString();
  }

  async getChapterList(mangaUrl: string): Promise<Chapter[]> {
    const id = this.albumId(mangaUrl);
    const { album, listed } = await this.getAlbum(id);
    if (listed <= 0) return [];

    const order = OLDEST;
    const created = Number.isFinite(album.created) ? Math.trunc(album.created as number) * 1000 : 0;
    const modified = Number.isFinite(album.modified) ? Math.trunc(album.modified as number) * 1000 : 0;
    const parts: Part[] = [];

    for (let from = 1; from <= listed; from += PICTURES_PER_PART) {
      const to = Math.min(from + PICTURES_PER_PART - 1, listed);
      parts.push({
        order,
        from,
        to,
        url: this.partUrl(mangaUrl, order, from, to),
        date: to === listed ? modified : created,
      });
    }

    return parts
      .map((part, index) => ({
        url: part.url,
        name: parts.length === 1 ? 'Chapter' : `Part ${index + 1}`,
        chapterNumber: index + 1,
        dateUpload: part.date,
      }))
      .reverse();
  }

  private listPageOf(position: number): number {
    return Math.floor((position - 1) / PICTURES_PER_PAGE) + 1;
  }

  private async getPicturePages(
    id: string,
    order: string,
    firstPage: number,
    lastPage: number,
  ): Promise<AlbumPictureListDto[]> {
    const pages: number[] = [];
    for (let page = firstPage; page <= lastPage; page++) pages.push(page);
    const result: AlbumPictureListDto[] = [];
    for (let start = 0; start < pages.length; start += PAGES_PER_REQUEST) {
      const batch = pages.slice(start, start + PAGES_PER_REQUEST);
      const loaded = await Promise.all(batch.map(page => this.getPicturePage(id, order, page)));
      result.push(...loaded);
    }
    return result;
  }

  private async getPicture(chapterUrl: string): Promise<PictureDto> {
    const segments = new URL(chapterUrl, this.baseUrl).pathname.split('/').filter(Boolean);
    const id = segments[segments.indexOf('id') + 1];
    if (!id) throw new Error('Picture id not found');
    return this.apiGet<PictureDto>('picture/get', id, `${this.baseUrl}/`);
  }

  private largestThumbnail(picture: PictureDto): ThumbnailDto | undefined {
    return (picture.thumbnails ?? []).reduce<ThumbnailDto | undefined>((largest, current) => {
      const area = (current.width ?? 0) * (current.height ?? 0);
      const largestArea = (largest?.width ?? 0) * (largest?.height ?? 0);
      return !largest || area > largestArea ? current : largest;
    }, undefined);
  }

  private resolveCdn(url?: string | null): string {
    if (!url) return '';
    return new URL(url, CDN_BASE).toString();
  }

  private pictureUrl(picture: PictureDto): string {
    const video = picture.url_to_video ? new URL(picture.url_to_video, CDN_BASE) : null;
    if (video?.hostname === 'cdnio.luscious.net') {
      video.hostname = 'ah-img.luscious.net';
      video.search = '';
      const segments = video.pathname.split('/');
      const name = segments[segments.length - 1] ?? '';
      segments[segments.length - 1] = name.replace(/\.mp4$/, '') + '.gif';
      video.pathname = segments.join('/');
      const still = this.resolveCdn(this.largestThumbnail(picture)?.url);
      if (still) video.hash = still;
      return video.toString();
    }
    if (picture.url_to_video) return this.resolveCdn(picture.url_to_video);
    if (picture.url_to_original) return this.resolveCdn(picture.url_to_original);
    const largest = this.largestThumbnail(picture);
    if (largest?.url) return this.resolveCdn(largest.url);
    throw new Error('Picture URL not found');
  }

  async getPageList(chapterUrl: string): Promise<Page[]> {
    const pathname = new URL(chapterUrl, this.baseUrl).pathname;
    if (pathname.startsWith('/pictures/')) {
      const picture = await this.getPicture(chapterUrl);
      return [{ index: 0, imageUrl: this.pictureUrl(picture) }];
    }
    if (!pathname.startsWith('/albums/')) throw new Error('Refresh the chapter list');

    const url = new URL(chapterUrl, this.baseUrl);
    const order = url.searchParams.get('order') || OLDEST;
    const from = Number.parseInt(url.searchParams.get('from') ?? '', 10);
    const to = Number.parseInt(url.searchParams.get('to') ?? '', 10);
    if (!Number.isFinite(from) || !Number.isFinite(to)) throw new Error('Refresh the chapter list');

    const id = this.albumId(chapterUrl);
    const lists = await this.getPicturePages(id, order, this.listPageOf(from), this.listPageOf(to));
    const pictures = lists
      .flatMap(list => list.items ?? [])
      .slice((from - 1) % PICTURES_PER_PAGE)
      .slice(0, to - from + 1);
    if (pictures.length === 0) {
      const album = await this.apiGet<AlbumDto>('album/get', id);
      if (listedNeedsLogin(album, lists[0])) {
        throw new Error('Log in via WebView to view these pictures');
      }
    }
    return pictures.map((picture, index) => ({
      index,
      imageUrl: this.pictureUrl(picture),
    }));
  }
}

function listedNeedsLogin(album: AlbumDto, firstPage?: AlbumPictureListDto): boolean {
  const listed = firstPage?.info?.total_items ?? 0;
  return listed >= LOGGED_OUT_LIMIT && (album.number_of_pictures ?? 0) > listed;
}

export default LusciousScraper;
