import { BaseScraper } from '../../../engine/base';
import type { Chapter, Manga, MangaStatus, Page, SearchResult } from '../../../engine/types';

interface BrowseComic {
  slug: string;
  title: string;
  default_thumbnail?: string;
  status?: number;
  translation_completed?: boolean;
  content_rating?: string;
  country?: string;
  demographic_name?: string | null;
  md_comic_md_genres?: Array<{ md_genres?: { name?: string } }>;
}

interface BrowseResponse {
  data?: BrowseComic[];
  next_cursor?: string | null;
}

interface ComickMetadata {
  data?: BrowseComic[];
  next_cursor?: string | null;
}

interface ComicData {
  title?: string;
  slug?: string;
  default_thumbnail?: string;
  status?: number;
  translation_completed?: boolean;
  authors?: Array<{ name?: string }>;
  artists?: Array<{ name?: string }>;
  parsed?: string;
  desc?: string;
  age_rating?: string;
  content_rating?: string;
  country?: string;
  demographic_name?: string | null;
  md_comic_md_genres?: Array<{ md_genres?: { name?: string } }>;
}

interface ChapterRow {
  hid: string;
  chap: string;
  vol?: string | null;
  lang: string;
  title?: string | null;
  created_at?: string;
  group_name?: string[];
  up_count?: number;
}

interface ChapterListResponse {
  data?: ChapterRow[];
  pagination?: { last_page?: number };
}

interface ChapterReaderResponse {
  chapter?: {
    images?: Array<{ url?: string }>;
  };
}

function parseJson<T>(data: unknown): T {
  return (typeof data === 'string' ? JSON.parse(data) : data) as T;
}

function parseStatus(status: number | undefined, translationCompleted: boolean | undefined): MangaStatus {
  switch (status) {
    case 1:
      return 1;
    case 2:
      return translationCompleted ? 0 : 1;
    case 3:
      return 2;
    case 4:
      return 1;
    default:
      return 3;
  }
}

export class ComickLiveScraper extends BaseScraper {
  readonly name = 'Comick (Unoriginal)';
  readonly baseUrl = 'https://comick.art';
  readonly lang = 'all';

  private latestCursor: string | null = null;
  private searchCursor: string | null = null;

  private toManga(comic: BrowseComic): Manga {
    const slug = comic.slug?.trim() ?? '';
    return {
      title: comic.title?.trim() ?? '',
      url: slug ? `${this.baseUrl}/comic/${slug}` : '',
      thumbnailUrl: comic.default_thumbnail ?? '',
      lang: this.lang,
      status: parseStatus(comic.status, comic.translation_completed),
      genre: comic.md_comic_md_genres
        ?.map(entry => entry.md_genres?.name ?? '')
        .filter(Boolean)
        .join(', ') || undefined,
    };
  }

  private async getJson<T>(path: string): Promise<T> {
    const res = await this.get(path, {
      headers: { Accept: 'application/json', Referer: `${this.baseUrl}/search` },
    });
    return parseJson<T>(res.data);
  }

  override async getPopular(page = 1): Promise<SearchResult> {
    const [type, days] = page === 1
      ? ['follow', 7]
      : page === 2
        ? ['follow', 30]
        : page === 3
          ? ['follow', 90]
          : ['most_follow_new', 7];
    const data = await this.getJson<BrowseResponse>(
      `/api/comics/top?day=${days}&type=${type}`,
    );
    const comics = data.data ?? [];
    return {
      mangas: comics.map(comic => this.toManga(comic)).filter(manga => manga.url),
      hasNextPage: page < 4,
    };
  }

  override async getLatest(page = 1): Promise<SearchResult> {
    if (page === 1) {
      this.latestCursor = null;
    } else if (!this.latestCursor) {
      throw new Error(`${this.name}: cannot load page ${page} before page 1`);
    }
    const params = new URLSearchParams({ order: 'new', page: String(page) });
    if (page > 1 && this.latestCursor) params.set('cursor', this.latestCursor);
    const data = await this.getJson<BrowseResponse>(`/api/chapters/latest?${params.toString()}`);
    this.latestCursor = data.next_cursor ?? null;
    const comics = data.data ?? [];
    return {
      mangas: comics.map(comic => this.toManga(comic)).filter(manga => manga.url),
      hasNextPage: Boolean(data.next_cursor),
    };
  }

  override async getSearch(query: string, page = 1): Promise<SearchResult> {
    if (page === 1) {
      this.searchCursor = null;
    } else if (!this.searchCursor) {
      throw new Error(`${this.name}: cannot load page ${page} before page 1`);
    }
    if (query.trim() && query.trim().length < 3) {
      throw new Error(`${this.name}: query must be at least 3 characters`);
    }
    const params = new URLSearchParams({
      order_by: 'created_at',
      order_direction: 'desc',
      showAll: 'false',
      exclude_mylist: 'false',
      type: 'comic',
    });
    if (query.trim()) params.set('q', query.trim());
    if (page > 1 && this.searchCursor) {
      params.set('cursor', this.searchCursor);
    } else {
      params.set('page', '1');
    }
    const data = await this.getJson<ComickMetadata>(`/api/search?${params.toString()}`);
    this.searchCursor = data.next_cursor ?? null;
    const comics = data.data ?? [];
    return {
      mangas: comics.map(comic => this.toManga(comic)).filter(manga => manga.url),
      hasNextPage: Boolean(data.next_cursor),
    };
  }

  private parseScriptJson<T>(html: string, selector: string): T | undefined {
    const $ = this.$(html);
    const raw = $(selector).first().html() || $(selector).first().text();
    if (!raw) return undefined;
    try {
      return JSON.parse(raw) as T;
    } catch {
      return undefined;
    }
  }

  override async getMangaDetails(mangaUrl: string): Promise<Partial<Manga>> {
    const res = await this.get(mangaUrl);
    const data = this.parseScriptJson<ComicData>(res.data, '#comic-data');
    if (!data) return {};
    const author = (data.authors ?? []).map(item => item.name?.trim()).filter(Boolean).join(', ');
    const artist = (data.artists ?? []).map(item => item.name?.trim()).filter(Boolean).join(', ');
    const genres = (data.md_comic_md_genres ?? [])
      .map(entry => entry.md_genres?.name ?? '')
      .filter(Boolean);
    const description = (data.parsed || data.desc || '')
      .replace(/<[^>]+>/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
    return {
      title: data.title?.trim() ?? '',
      url: mangaUrl,
      thumbnailUrl: data.default_thumbnail ?? '',
      lang: this.lang,
      author: author || undefined,
      artist: artist || undefined,
      description: description || undefined,
      genre: genres.join(', ') || undefined,
      status: parseStatus(data.status, data.translation_completed),
    };
  }

  private slugFromMangaUrl(mangaUrl: string): string | undefined {
    try {
      const parts = new URL(mangaUrl, this.baseUrl).pathname.split('/').filter(Boolean);
      if (parts[0] === 'comic' && parts[1]) return parts[1];
    } catch {
      return undefined;
    }
    return undefined;
  }

  override async getChapterList(mangaUrl: string): Promise<Chapter[]> {
    const slug = this.slugFromMangaUrl(mangaUrl);
    if (!slug) return [];
    const chapters: ChapterRow[] = [];
    let page = 1;
    let lastPage = 1;
    do {
      const params = new URLSearchParams({ lang: 'en' });
      if (page > 1) params.set('page', String(page));
      const data = await this.getJson<ChapterListResponse>(
        `/api/comics/${encodeURIComponent(slug)}/chapter-list?${params.toString()}`,
      );
      chapters.push(...(data.data ?? []));
      lastPage = Number(data.pagination?.last_page) || 1;
      page += 1;
    } while (page <= lastPage);

    return chapters.map(chapter => {
      const volume = chapter.vol?.trim();
      const title = chapter.title?.trim();
      const number = Number.parseFloat(chapter.chap);
      const name = [
        volume ? `Vol. ${volume}` : '',
        `Ch. ${chapter.chap}`,
        title ? `: ${title}` : '',
      ].join('');
      const created = chapter.created_at ? Date.parse(chapter.created_at) : Number.NaN;
      const groups = (chapter.group_name ?? []).filter(Boolean).join(', ');
      return {
        name,
        url: `${this.baseUrl}/comic/${slug}/${chapter.hid}-chapter-${chapter.chap}-${chapter.lang}`,
        chapterNumber: Number.isFinite(number) ? number : undefined,
        scanlator: groups || undefined,
        dateUpload: Number.isFinite(created) ? created : undefined,
      };
    });
  }

  override async getPageList(chapterUrl: string): Promise<Page[]> {
    const res = await this.get(chapterUrl);
    const data = this.parseScriptJson<ChapterReaderResponse>(res.data, '#sv-data');
    const images = data?.chapter?.images ?? [];
    return images
      .map(image => image.url ?? '')
      .filter(Boolean)
      .map((imageUrl, index) => ({ index, imageUrl }));
  }
}
