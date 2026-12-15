import { BaseScraper, requestAbortStorage } from '../../../engine/base';
import type { Chapter, Manga, Page, SearchResult } from '../../../engine/types';

interface SHTag {
  slug: string;
  title: string;
}

interface SHImage {
  page_num?: number;
  sizes: {
    full: string;
    thumb: string;
  };
}

interface SHObject {
  preview: SHImage;
  series: SHTag;
  slug: string;
  title: string;
}

interface SHPagination {
  next?: number | null;
}

interface SHList<T> {
  pagination?: SHPagination;
  data: T;
}

interface SHData {
  artists: SHTag[];
  characters: SHTag[];
  created_at: string;
  description?: string | null;
  preview: SHImage;
  series: SHTag;
  slug: string;
  tags: SHTag[];
  title: string;
  translators: SHTag[];
}

interface SHAlbum {
  data: SHData;
}

interface SHAlbumPages {
  data: {
    pages: SHImage[];
  };
}

interface SHWrapper {
  object: SHObject;
}

const LANG_NAMES: Record<string, string> = {
  en: 'english',
  ja: 'japanese',
  zh: 'chinese',
  ko: 'korean',
  es: 'spanish',
  ru: 'russian',
  fr: 'french',
  de: 'german',
  it: 'italian',
  pl: 'polish',
};

export class SimplyHentaiScraper extends BaseScraper {
  readonly name = 'Simply Hentai';
  readonly baseUrl = 'https://www.simply-hentai.com';
  readonly lang = 'en';

  private readonly apiUrl = 'https://api.simply-hentai.com/v3';

  private get langName(): string {
    return LANG_NAMES[this.lang] ?? this.lang;
  }

  private get apiHeaders(): Record<string, string> {
    return {
      'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36',
      Accept: 'application/json, text/plain, */*',
      'Accept-Language': 'en-US,en;q=0.9',
      Referer: `${this.baseUrl}/`,
      Origin: this.baseUrl,
      'Sec-Fetch-Dest': 'empty',
      'Sec-Fetch-Mode': 'cors',
      'Sec-Fetch-Site': 'same-site',
    };
  }

  private async apiGet<T>(pathOrUrl: string): Promise<T> {
    const response = await fetch(this.absUrl(pathOrUrl), {
      redirect: 'follow',
      signal: requestAbortStorage.getStore(),
      headers: this.apiHeaders,
    });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    return (await response.json()) as T;
  }

  private objectToManga(object: SHObject): Manga {
    return {
      title: object.title,
      url: `/${object.series.slug}/${object.slug}`,
      thumbnailUrl: object.preview.sizes.thumb,
      lang: this.lang,
    };
  }

  private albumToManga(album: SHData): Manga {
    const author = album.artists.map((artist) => artist.title).join(', ') || undefined;
    const descriptionParts = [album.description?.trim()].filter((part): part is string => Boolean(part));
    if (album.series?.title) descriptionParts.push(`Series: ${album.series.title}`);
    if (album.characters.length > 0) descriptionParts.push(`Characters: ${album.characters.map((item) => item.title).join(', ')}`);
    return {
      title: album.title,
      url: `/${album.series.slug}/${album.slug}`,
      thumbnailUrl: album.preview.sizes.thumb,
      lang: this.lang,
      author,
      artist: author,
      genre: album.tags.map((tag) => tag.title).join(', ') || undefined,
      description: descriptionParts.join('\n') || undefined,
    };
  }

  private async getLanguageList(page: number, sort?: string): Promise<SearchResult> {
    const params = new URLSearchParams({ type: 'language', page: String(page) });
    if (sort) params.set('sort', sort);
    const body = await this.apiGet<SHList<{ albums: SHObject[] }>>(`${this.apiUrl}/tag/${this.langName}?${params.toString()}`);
    const albums = body.data?.albums ?? [];
    return {
      mangas: albums.map((album) => this.objectToManga(album)),
      hasNextPage: body.pagination?.next != null,
    };
  }

  async getPopular(page = 1): Promise<SearchResult> {
    return this.getLanguageList(page);
  }

  async getLatest(page = 1): Promise<SearchResult> {
    return this.getLanguageList(page, 'newest');
  }

  async getSearch(query: string, page = 1): Promise<SearchResult> {
    const params = new URLSearchParams({
      query,
      page: String(page),
      blacklist: '',
      'filter[language][0]': this.langName.replace(/^./, (letter) => letter.toUpperCase()),
    });
    const body = await this.apiGet<SHList<SHWrapper[]>>(`${this.apiUrl}/search/complex?${params.toString()}`);
    const items = body.data ?? [];
    return {
      mangas: items.map((item) => this.objectToManga(item.object)),
      hasNextPage: body.pagination?.next != null,
    };
  }

  private albumSlugFromUrl(mangaUrl: string): string {
    const segments = mangaUrl.split(/[?#]/)[0].split('/').filter(Boolean);
    return segments[segments.length - 1] ?? '';
  }

  private async fetchAlbum(slug: string): Promise<SHData> {
    const body = await this.apiGet<SHAlbum>(`${this.apiUrl}/manga/${slug}`);
    return body.data;
  }

  async getMangaDetails(mangaUrl: string): Promise<Partial<Manga>> {
    const slug = this.albumSlugFromUrl(mangaUrl);
    if (!slug) return {};
    const album = await this.fetchAlbum(slug);
    return { ...this.albumToManga(album), url: mangaUrl };
  }

  async getChapterList(mangaUrl: string): Promise<Chapter[]> {
    const slug = this.albumSlugFromUrl(mangaUrl);
    const album = await this.fetchAlbum(slug);
    return [
      {
        name: 'Chapter',
        url: `/${album.series.slug}/${album.slug}/all-pages`,
        scanlator: album.translators.map((translator) => translator.title).join(', ') || undefined,
        dateUpload: Date.parse(album.created_at) || undefined,
      },
    ];
  }

  async getPageList(chapterUrl: string): Promise<Page[]> {
    const segments = chapterUrl.split(/[?#]/)[0].split('/').filter(Boolean);
    const albumSlug = segments[1] ?? this.albumSlugFromUrl(chapterUrl);
    const body = await this.apiGet<SHAlbumPages>(`${this.apiUrl}/manga/${albumSlug}/pages`);
    const pages = body.data?.pages ?? [];
    return pages.map((image, index) => ({
      imageUrl: image.sizes.full,
      index: image.page_num ?? index,
    }));
  }
}

export default SimplyHentaiScraper;
