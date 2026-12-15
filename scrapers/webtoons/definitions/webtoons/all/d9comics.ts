import { BaseScraper } from '../../../engine/base';
import type { Chapter, Manga, MangaStatus, Page, SearchResult } from '../../../engine/types';

interface SeriesDto {
  id: string;
  titles?: Record<string, string | null>;
  descriptions?: Record<string, string | null>;
  cover?: string | null;
  authors?: string[];
  tags?: string[];
  status?: string | null;
  displayOrder?: number;
}

interface ComicDto {
  lang: string;
  title: string;
  cover?: string | null;
  date: string;
  url: string;
  authors?: string[];
  tags?: string[];
  private?: boolean;
  hidden?: boolean;
  seriesId?: string | null;
  issueNumber?: number | null;
}

interface ReaderComicDto {
  pages: string[];
}

function localized(values: Record<string, string | null> | undefined, lang: string): string | undefined {
  if (!values) return undefined;
  const candidates = [values[lang], values.es, ...Object.values(values)];
  return candidates.find((value): value is string => typeof value === 'string' && value.trim().length > 0);
}

function parseStatus(value: string | null | undefined): MangaStatus {
  if (value === 'ongoing') return 1;
  if (value === 'completed') return 0;
  return undefined;
}

function parseDate(value: string | undefined): number | undefined {
  if (!value) return undefined;
  const timestamp = Date.parse(value);
  return Number.isNaN(timestamp) ? undefined : timestamp;
}

export class D9ComicsScraper extends BaseScraper {
  readonly name = 'D9 Comics';
  readonly baseUrl = 'https://d9comics.com';
  readonly lang = 'es';

  private series: SeriesDto[] = [];
  private catalogueComics: ComicDto[] = [];

  private get siteLang(): string {
    return this.lang.split('-')[0];
  }

  private async fetchCatalogue(): Promise<{ series: SeriesDto[]; comics: ComicDto[] }> {
    const [seriesResponse, comicsResponse] = await Promise.all([
      this.get('/api/series', { headers: { Accept: 'application/json' } }),
      this.get('/api/comics', { headers: { Accept: 'application/json' } }),
    ]);
    const series = (seriesResponse.data as { series?: SeriesDto[] }).series ?? [];
    const comics = ((comicsResponse.data as { comics?: ComicDto[] }).comics ?? []).filter(
      (comic) => comic.lang === this.siteLang && !comic.hidden,
    );
    return { series, comics };
  }

  private seriesUrl(id: string): string {
    return `/series/${id}.html?lang=${this.siteLang}`;
  }

  private seriesToManga(series: SeriesDto): Manga {
    return {
      title: localized(series.titles, this.siteLang) ?? series.id,
      url: this.seriesUrl(series.id),
      thumbnailUrl: series.cover ? this.absUrl(series.cover) : '',
      lang: this.siteLang,
      author: series.authors?.join(', ') || undefined,
      genre: series.tags?.join(', ') || undefined,
      description: localized(series.descriptions, this.siteLang),
      status: parseStatus(series.status),
    };
  }

  private comicToManga(comic: ComicDto): Manga {
    return {
      title: comic.title,
      url: comic.url,
      thumbnailUrl: comic.cover ? this.absUrl(comic.cover) : '',
      lang: this.siteLang,
      author: comic.authors?.join(', ') || undefined,
      genre: comic.tags?.join(', ') || undefined,
      status: 0,
    };
  }

  private comicToChapter(comic: ComicDto): Chapter {
    return {
      name: comic.private ? `🔒 ${comic.title}` : comic.title,
      url: comic.url,
      chapterNumber: comic.issueNumber ?? undefined,
      dateUpload: parseDate(comic.date),
    };
  }

  private entries(): Array<{ manga: Manga; date: string }> {
    const seriesIds = new Set(this.series.map((series) => series.id));
    const inSeries = [...this.series]
      .sort((a, b) => (a.displayOrder ?? 0) - (b.displayOrder ?? 0))
      .flatMap((series) => {
        const issues = this.catalogueComics.filter((comic) => comic.seriesId === series.id);
        if (issues.length === 0) return [];
        const newest = issues.reduce((latest, comic) => (comic.date > latest ? comic.date : latest), '');
        return [{ manga: this.seriesToManga(series), date: newest }];
      });
    const standalone = this.catalogueComics
      .filter((comic) => !comic.seriesId || !seriesIds.has(comic.seriesId))
      .map((comic) => ({ manga: this.comicToManga(comic), date: comic.date }));
    return [...inSeries, ...standalone];
  }

  private async loadCatalogue(): Promise<void> {
    const catalogue = await this.fetchCatalogue();
    this.series = catalogue.series;
    this.catalogueComics = catalogue.comics;
  }

  async getPopular(_page = 1): Promise<SearchResult> {
    await this.loadCatalogue();
    return { mangas: this.entries().map((entry) => entry.manga), hasNextPage: false };
  }

  async getLatest(_page = 1): Promise<SearchResult> {
    await this.loadCatalogue();
    const mangas = this.entries()
      .sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : 0))
      .map((entry) => entry.manga);
    return { mangas, hasNextPage: false };
  }

  async getSearch(query: string, _page = 1): Promise<SearchResult> {
    await this.loadCatalogue();
    const needle = query.trim().toLowerCase();
    const mangas = this.entries()
      .map((entry) => entry.manga)
      .filter((manga) => manga.title.toLowerCase().includes(needle));
    return { mangas, hasNextPage: false };
  }

  async getMangaDetails(mangaUrl: string): Promise<Partial<Manga>> {
    await this.loadCatalogue();
    if (mangaUrl.startsWith('/series/')) {
      const id = mangaUrl.slice('/series/'.length).split('.html')[0];
      const series = this.series.find((item) => item.id === id);
      return series ? this.seriesToManga(series) : {};
    }
    const comic = this.catalogueComics.find((item) => item.url === mangaUrl);
    return comic ? this.comicToManga(comic) : {};
  }

  async getChapterList(mangaUrl: string): Promise<Chapter[]> {
    await this.loadCatalogue();
    if (!mangaUrl.startsWith('/series/')) {
      const comic = this.catalogueComics.find((item) => item.url === mangaUrl);
      return comic ? [this.comicToChapter(comic)] : [];
    }
    const id = mangaUrl.slice('/series/'.length).split('.html')[0];
    return this.catalogueComics
      .filter((comic) => comic.seriesId === id)
      .sort((a, b) => (b.issueNumber ?? 0) - (a.issueNumber ?? 0))
      .map((comic) => this.comicToChapter(comic));
  }

  async getPageList(chapterUrl: string): Promise<Page[]> {
    if (chapterUrl.startsWith('/private/')) return [];
    const response = await this.get(chapterUrl);
    const html = String(response.data);
    const match = /window\.DB=\{Comic:(.+)\};/.exec(html);
    if (!match) throw new Error('D9 Comics: reader data not found');
    const data = JSON.parse(match[1]) as ReaderComicDto;
    return (data.pages ?? []).map((path, index) => ({
      imageUrl: this.absUrl(path),
      index,
    }));
  }
}

export default D9ComicsScraper;
