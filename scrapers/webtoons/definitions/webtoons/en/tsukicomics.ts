import { BaseScraper } from '../../../engine/base';
import type { Chapter, Manga, Page, SearchResult } from '../../../engine/types';

interface SeriesChapter {
  id: string;
  title?: string | null;
  chapterNumber: number;
  publishedAt?: string | null;
}

interface SeriesItem {
  id: string;
  title: string;
  alternativeTitles?: string | null;
  staff?: string | null;
  description?: string | null;
  coverImage?: string | null;
  author?: string | null;
  artist?: string | null;
  publisher?: string | null;
  genre?: string | null;
  tags?: string | null;
  type?: string | null;
  status?: string | null;
  updateSchedule?: string | null;
  chapters?: SeriesChapter[];
  latestChapter?: { chapterNumber?: number; publishedAt?: string | null } | null;
  monthlyViews?: number | null;
}

interface SeriesListResponse {
  series: SeriesItem[];
}

interface SeriesDetailResponse {
  series: SeriesItem;
}

interface ReaderResponse {
  chapter: {
    pages?: Array<{
      reader?: {
        strips?: Array<{ url?: string }>;
      };
    }>;
  };
}

const LAST_FREE_CHAPTER = 3;

export class TsukiComicsScraper extends BaseScraper {
  readonly name = 'TsukiComics';
  readonly baseUrl = 'https://tsukicomics.com';
  readonly lang = 'en';

  private async fetchCatalogue(): Promise<SeriesItem[]> {
    const res = await this.get(`${this.baseUrl}/api/series`, {
      headers: { Accept: 'application/json' },
    });
    return (res.data as SeriesListResponse)?.series ?? [];
  }

  private toManga(item: SeriesItem): Manga {
    return {
      title: item.title.trim(),
      url: `${this.baseUrl}/series/${item.id}`,
      thumbnailUrl: item.coverImage ?? '',
      lang: this.lang,
      author: item.author?.trim() || undefined,
      artist: item.artist?.trim() || undefined,
      genre: [item.type, item.genre, item.tags]
        .flatMap(value => (value ?? '').split(','))
        .map(value => value.trim())
        .filter(Boolean)
        .join(', ') || undefined,
      status: this.mapStatus(item.status),
    };
  }

  private mapStatus(status?: string | null): Manga['status'] {
    switch (status?.toLowerCase()) {
      case 'ongoing':
        return 1;
      case 'completed':
        return 2;
      case 'hiatus':
        return 3;
      default:
        return 0;
    }
  }

  private matches(item: SeriesItem, query: string): boolean {
    const needle = query.trim().toLowerCase();
    if (!needle) return true;
    return [item.title, item.alternativeTitles, item.author, item.genre]
      .some(value => (value ?? '').toLowerCase().includes(needle));
  }

  private seriesIdFromUrl(mangaUrl: string): string {
    const match = new URL(mangaUrl).pathname.match(/\/series\/([^/]+)/);
    if (!match) throw new Error(`${this.name}: invalid series URL`);
    return match[1];
  }

  async getPopular(_page = 1): Promise<SearchResult> {
    const series = await this.fetchCatalogue();
    return {
      mangas: [...series].sort((a, b) => (b.monthlyViews ?? 0) - (a.monthlyViews ?? 0)).map(item => this.toManga(item)),
      hasNextPage: false,
    };
  }

  async getLatest(_page = 1): Promise<SearchResult> {
    const series = await this.fetchCatalogue();
    return {
      mangas: [...series].sort((a, b) => {
        const left = a.latestChapter?.publishedAt ? Date.parse(a.latestChapter.publishedAt) : 0;
        const right = b.latestChapter?.publishedAt ? Date.parse(b.latestChapter.publishedAt) : 0;
        return right - left;
      }).map(item => this.toManga(item)),
      hasNextPage: false,
    };
  }

  async getSearch(query: string, _page = 1): Promise<SearchResult> {
    const series = await this.fetchCatalogue();
    return {
      mangas: series.filter(item => this.matches(item, query)).map(item => this.toManga(item)),
      hasNextPage: false,
    };
  }

  async getMangaDetails(mangaUrl: string): Promise<Partial<Manga>> {
    const id = this.seriesIdFromUrl(mangaUrl);
    const res = await this.get(`${this.baseUrl}/api/series/${id}`, {
      headers: { Accept: 'application/json' },
    });
    const series = (res.data as SeriesDetailResponse)?.series;
    if (!series) return {};
    const details: string[] = [];
    if (series.description) details.push(series.description.trim());
    if (series.publisher) details.push(`Publisher: ${series.publisher.trim()}`);
    if (series.staff) details.push(`Staff: ${series.staff.trim()}`);
    if (series.updateSchedule) details.push(`Updates: ${series.updateSchedule.trim()}`);
    if (series.alternativeTitles) details.push(`Alternative titles: ${series.alternativeTitles.trim()}`);
    return {
      ...this.toManga(series),
      url: mangaUrl,
      description: details.join('\n\n') || undefined,
    };
  }

  async getChapterList(mangaUrl: string): Promise<Chapter[]> {
    const id = this.seriesIdFromUrl(mangaUrl);
    const res = await this.get(`${this.baseUrl}/api/series/${id}`, {
      headers: { Accept: 'application/json' },
    });
    const series = (res.data as SeriesDetailResponse)?.series;
    return [...(series?.chapters ?? [])].reverse().map(chapter => {
      const locked = chapter.chapterNumber > LAST_FREE_CHAPTER;
      const number = String(chapter.chapterNumber).replace(/\.0$/, '');
      return {
        name: `${locked ? '🔒 ' : ''}Chapter ${number}${chapter.title?.trim() ? `: ${chapter.title.trim()}` : ''}`,
        url: `${this.baseUrl}/series/${id}/chapters/${chapter.id}`,
        chapterNumber: chapter.chapterNumber,
        dateUpload: chapter.publishedAt ? Date.parse(chapter.publishedAt) : undefined,
      };
    });
  }

  async getPageList(chapterUrl: string): Promise<Page[]> {
    const match = new URL(chapterUrl).pathname.match(/\/series\/([^/]+)\/chapters\/([^/]+)/);
    if (!match) throw new Error(`${this.name}: invalid chapter URL`);
    const series = match[1];
    const chapter = match[2];
    if (!chapter) throw new Error(`${this.name}: missing chapter id`);
    const res = await this.get(`${this.baseUrl}/api/series/${series}/chapters/${chapter}`, {
      headers: { Accept: 'application/json' },
    });
    const reader = res.data as ReaderResponse;
    return (reader.chapter?.pages ?? [])
      .flatMap(page => page.reader?.strips ?? [])
      .map((strip, index) => ({ index, imageUrl: strip.url ?? '' }))
      .filter(page => Boolean(page.imageUrl));
  }
}
