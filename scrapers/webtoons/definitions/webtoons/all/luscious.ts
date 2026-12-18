import { BaseScraper, requestAbortStorage } from '../../../engine/base';
import type { Manga, Chapter, Page, SearchResult } from '../../../engine/types';

const BASE_URL = 'https://www.luscious.net';
const API_URL = `${BASE_URL}/graphql/nobatch/`;
const CDN_BASE = 'https://ah-img.luscious.net/';
const USER_AGENT = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36';
const PICTURES_PER_PAGE = 50;
const PAGES_PER_REQUEST = 40;
const PICTURES_PER_PART = 1000;
const OLDEST = 'date_oldest';
const INTEREST_FILTER = { name: 'audience_ids', value: '+1+10+2+3+5+6+8+9' };

const ALBUM_LIST_QUERY = `
  query AlbumList($input: AlbumListInput!) {
    album {
      list(input: $input) {
        info {
          page
          has_next_page
        }
        items {
          url
          title
          cover {
            url
            width
            height
          }
        }
      }
    }
  }
`;

const ALBUM_GET_QUERY = `
  query AlbumGet($id: ID!, $pictures: PictureListInput!) {
    album {
      get(id: $id) {
        ... on Album {
          __typename
          id
          title
          labels
          description
          created
          modified
          number_of_pictures
          number_of_animated_pictures
          url
          cover {
            width
            height
            url
          }
          content {
            id
            title
            url
          }
          language {
            id
            title
            url
          }
          tags {
            category
            text
            url
            count
          }
          genres {
            id
            title
            slug
            url
          }
          audiences {
            id
            title
            url
          }
        }
        ... on MutationError {
          errors {
            code
            message
          }
        }
      }
    }
    picture {
      list(input: $pictures) {
        info {
          total_items
        }
      }
    }
  }
`;

interface GqlError {
  message?: string;
}

interface GqlResponse<T> {
  data?: T;
  errors?: GqlError[];
}

interface CoverDto {
  url?: string | null;
  width?: number | null;
  height?: number | null;
}

interface AlbumListDto {
  info?: {
    page?: number;
    has_next_page?: boolean;
  };
  items?: AlbumListItemDto[] | null;
}

interface AlbumListItemDto {
  url: string;
  title: string;
  cover?: CoverDto | null;
}

interface AlbumListData {
  album?: {
    list?: AlbumListDto | null;
  };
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

interface MutationErrorDto {
  errors?: Array<{ code?: number; message?: string }> | null;
}

interface AlbumDto {
  __typename?: string;
  id?: string;
  title?: string;
  labels?: string[] | null;
  description?: string | null;
  created?: number | null;
  modified?: number | null;
  number_of_pictures?: number | null;
  number_of_animated_pictures?: number | null;
  url?: string;
  cover?: CoverDto | null;
  content?: NamedItemDto | null;
  language?: NamedItemDto | null;
  tags?: TagDto[] | null;
  genres?: NamedItemDto[] | null;
  audiences?: NamedItemDto[] | null;
}

interface AlbumGetData {
  album?: {
    get?: AlbumDto | MutationErrorDto | null;
  };
  picture?: {
    list?: {
      info?: {
        total_items?: number;
      };
    } | null;
  };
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
  thumbnails?: ThumbnailDto[] | null;
  url_to_original?: string | null;
  url_to_video?: string | null;
}

interface PictureListDto {
  info?: {
    total_items?: number;
  } | null;
  items?: PictureDto[] | null;
}

interface PictureListData {
  picture?: Record<string, PictureListDto | undefined> | null;
}

interface ApiErrorDto {
  error?: string;
}

interface GraphQlVariables {
  [key: string]: unknown;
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

  private async graphql<T>(
    query: string,
    operationName: string,
    variables: GraphQlVariables,
  ): Promise<T> {
    const res = await fetch(API_URL, {
      method: 'POST',
      headers: {
        'User-Agent': USER_AGENT,
        Accept: 'application/json',
        'Content-Type': 'application/json',
        Origin: this.baseUrl,
        Referer: `${this.baseUrl}/`,
      },
      body: JSON.stringify({ query, operationName, variables }),
      signal: requestAbortStorage.getStore(),
    });
    if (!res.ok) throw new Error(`GraphQL request failed: ${res.status}`);
    const payload = await res.json() as GqlResponse<T>;
    if (payload.errors?.length) {
      throw new Error(payload.errors.map(error => error.message).filter(Boolean).join('; ') || 'GraphQL error');
    }
    if (!payload.data) throw new Error('Empty GraphQL response');
    return payload.data;
  }

  private toManga(item: AlbumListItemDto): Manga {
    return {
      title: item.title,
      url: this.absUrl(item.url),
      thumbnailUrl: item.cover?.url ? this.absUrl(item.cover.url) : '',
      lang: this.lang,
    };
  }

  private async albumList(page: number, display: string, query = ''): Promise<SearchResult> {
    const filters: Array<{ name: string; value: string }> = [INTEREST_FILTER];
    if (query) filters.push({ name: 'search_query', value: query });
    const data = await this.graphql<AlbumListData>(
      ALBUM_LIST_QUERY,
      'AlbumList',
      {
        input: {
          display,
          page,
          filters,
        },
      },
    );
    const list = data.album?.list;
    if (!list) throw new Error('Album list not found');
    return {
      mangas: (list.items ?? []).map(item => this.toManga(item)),
      hasNextPage: Boolean(list.info?.has_next_page),
    };
  }

  async getPopular(page = 1): Promise<SearchResult> {
    return this.albumList(page, 'rating_all_time');
  }

  async getLatest(page = 1): Promise<SearchResult> {
    return this.albumList(page, 'date_newest');
  }

  async getSearch(query: string, page = 1): Promise<SearchResult> {
    return this.albumList(page, 'rating_all_time', query.trim());
  }

  private albumId(url: string): string {
    let pathname = url;
    try {
      pathname = new URL(url, this.baseUrl).pathname;
    } catch {
      pathname = url.split(/[?#]/)[0];
    }
    const segments = pathname.split('/').filter(Boolean);
    const segment = segments[0] === 'albums' ? segments[1] ?? '' : segments[segments.length - 1] ?? '';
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

  private async getAlbum(id: string): Promise<{ album: AlbumDto; listed: number }> {
    const data = await this.graphql<AlbumGetData>(
      ALBUM_GET_QUERY,
      'AlbumGet',
      {
        id,
        pictures: this.pictureListInput(id, OLDEST, 1),
      },
    );
    const album = data.album?.get;
    if (!album) throw new Error('Album not found');
    if ('errors' in album && Array.isArray(album.errors)) {
      const message = album.errors.map(error => error.message).filter(Boolean).join('; ');
      throw new Error(message || 'Album error');
    }
    const full = album as AlbumDto;
    if (!full.title) throw new Error('Album not found');
    const listed = data.picture?.list?.info?.total_items ?? 0;
    return { album: full, listed };
  }

  private parseDetails(album: AlbumDto, listed: number): Partial<Manga> {
    const genres = [
      album.language?.title,
      ...(album.labels ?? []),
      ...(album.genres ?? []).map(item => item.title),
      ...(album.audiences ?? []).map(item => item.title),
      ...(album.tags ?? []).map(tag => tag.text),
      album.content?.title,
    ]
      .map(value => value?.trim())
      .filter((value): value is string => Boolean(value));

    const artistTag = (album.tags ?? []).find(tag => tag.text?.includes('Artist:'));
    const artist = artistTag?.text?.split(':').slice(1).join(':').trim() || undefined;
    const totalPictures = album.number_of_pictures ?? 0;
    const descriptionParts: string[] = [];
    if (listed < totalPictures) {
      descriptionParts.push(`Log in via WebView to list all ${totalPictures} pictures`);
    }
    if (album.description?.trim()) descriptionParts.push(album.description.trim());
    descriptionParts.push(`Pictures: ${totalPictures}`);
    if (album.number_of_animated_pictures !== undefined && album.number_of_animated_pictures !== null) {
      descriptionParts.push(`Animated Pictures: ${album.number_of_animated_pictures}`);
    }

    return {
      title: album.title,
      url: album.url ? this.absUrl(album.url) : undefined,
      thumbnailUrl: album.cover?.url ? this.absUrl(album.cover.url) : '',
      artist: artist || undefined,
      author: artist || undefined,
      description: descriptionParts.join('\n\n') || undefined,
      genre: genres.join(', ') || undefined,
    };
  }

  async getMangaDetails(mangaUrl: string): Promise<Partial<Manga>> {
    const { album, listed } = await this.getAlbum(this.albumId(mangaUrl));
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
    const { album, listed } = await this.getAlbum(this.albumId(mangaUrl));
    if (listed <= 0) return [];

    const order = OLDEST;
    const created = Number.isFinite(album.created) ? Math.trunc(album.created as number) * 1000 : 0;
    const modified = Number.isFinite(album.modified) ? Math.trunc(album.modified as number) * 1000 : 0;
    const parts: Part[] = [];

    for (let from = 1; from <= listed; from += PICTURES_PER_PART) {
      const to = Math.min(from + PICTURES_PER_PART - 1, listed);
      const holdsNewest = to === listed;
      parts.push({
        order,
        from,
        to,
        url: this.partUrl(mangaUrl, order, from, to),
        date: holdsNewest ? modified : created,
      });
    }

    parts.sort((a, b) => a.from - b.from);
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
  ): Promise<PictureListDto[]> {
    const pages: number[] = [];
    for (let page = firstPage; page <= lastPage; page++) pages.push(page);

    const result: PictureListDto[] = [];
    for (let start = 0; start < pages.length; start += PAGES_PER_REQUEST) {
      const batch = pages.slice(start, start + PAGES_PER_REQUEST);
      const definitions = batch.map((_, index) => `$p${index}: PictureListInput!`).join(', ');
      const selections = batch
        .map((_, index) => `p${index}: list(input: $p${index}) { info { total_items } items { url_to_original url_to_video thumbnails { url width height } } }`)
        .join(' ');
      const query = `query AlbumListOwnPictures(${definitions}) { picture { ${selections} } }`;
      const variables: GraphQlVariables = {};
      batch.forEach((page, index) => {
        variables[`p${index}`] = this.pictureListInput(id, order, page);
      });
      const data = await this.graphql<PictureListData>(
        query,
        'AlbumListOwnPictures',
        variables,
      );
      const picture = data.picture ?? {};
      for (let index = 0; index < batch.length; index++) {
        result.push(picture[`p${index}`] ?? { info: { total_items: 0 }, items: [] });
      }
    }
    return result;
  }

  private async getPicture(chapterUrl: string): Promise<PictureDto> {
    const segments = new URL(chapterUrl, this.baseUrl).pathname.split('/').filter(Boolean);
    const id = segments[segments.indexOf('id') + 1];
    if (!id) throw new Error('Picture id not found');
    const res = await fetch(`${this.baseUrl}/api/v1/picture/get?id=${encodeURIComponent(id)}`, {
      headers: {
        'User-Agent': USER_AGENT,
        Accept: 'application/json',
        Origin: this.baseUrl,
        Referer: `${this.baseUrl}/`,
      },
      signal: requestAbortStorage.getStore(),
    });
    const payload = await res.json() as PictureDto & ApiErrorDto;
    if (res.status === 404) throw new Error(payload.error || 'Picture not found');
    if (!res.ok) throw new Error(payload.error || `Picture request failed: ${res.status}`);
    return payload;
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
    if (picture.url_to_video) {
      const still = this.resolveCdn(this.largestThumbnail(picture)?.url);
      const video = new URL(picture.url_to_video, CDN_BASE);
      video.host = 'ah-img.luscious.net';
      video.search = '';
      const segments = video.pathname.split('/');
      const name = segments[segments.length - 1] ?? '';
      segments[segments.length - 1] = name.replace(/\.mp4$/, '') + '.gif';
      video.pathname = segments.join('/');
      if (still) video.hash = still;
      return video.toString();
    }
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
    const lists = await this.getPicturePages(
      id,
      order,
      this.listPageOf(from),
      this.listPageOf(to),
    );
    const pictures = lists
      .flatMap(list => list.items ?? [])
      .slice((from - 1) % PICTURES_PER_PAGE)
      .slice(0, to - from + 1);
    if (pictures.length === 0 && from > (lists[0]?.info?.total_items ?? 0)) {
      throw new Error('Log in via WebView to view these pictures');
    }
    return pictures.map((picture, index) => ({
      index,
      imageUrl: this.pictureUrl(picture),
    }));
  }
}

export default LusciousScraper;
