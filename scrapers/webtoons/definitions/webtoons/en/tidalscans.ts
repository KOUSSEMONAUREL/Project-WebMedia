import { BaseScraper } from '../../../engine/base';
import type { Chapter, Manga, MangaStatus, Page, SearchResult } from '../../../engine/types';

/**
 * Transcompilation of keiyoushi `en/tidalscans` (TidalScans.kt + Dto.kt),
 * catalogue, series page, chapters and page URLs.
 *
 * The whole catalogue is one JSON file (`/api/v1/series.json`), the series page
 * is `/series/<slug>/` and its payload is `/api/v1/series/<slug>.json`.
 * Pages are strips whose source map is keyed by width.
 */

interface CoverDto {
  webp: string;
}

interface AltTitleDto {
  text: string;
}

interface CreatorDto {
  name: string;
  native: string | null;
  role: string;
}

interface SeriesDto {
  slug: string;
  title: string;
  cover: CoverDto;
  altTitles: AltTitleDto[];
  creators: CreatorDto[];
  updated: string | null;
}

interface SeriesListDto {
  series: SeriesDto[];
}

interface LatestSeriesDto {
  slug: string;
  title: string;
  cover: CoverDto;
}

interface LatestChapterDto {
  series: LatestSeriesDto;
}

interface LatestDto {
  chapters: LatestChapterDto[];
}

interface LinkDto {
  label: string;
  url: string;
}

interface ChapterDto {
  number: string;
  title: string | null;
  published: string;
  groups: string[];
}

interface SeriesDetailsDto {
  slug: string;
  title: string;
  cover: CoverDto;
  altTitles: AltTitleDto[];
  creators: CreatorDto[];
  status: string;
  genres: string[];
  synopsis: string;
  official: LinkDto[];
  chapterList: ChapterDto[];
}

interface ImageSourcesDto {
  webp: Record<string, string>;
}

interface ImageDto {
  src: ImageSourcesDto;
}

interface PagesDto {
  images: ImageDto[];
}

function parseStatus(value: string | null | undefined): MangaStatus {
  switch (value) {
    case 'ongoing': return 1;
    case 'completed': return 0;
    case 'hiatus': return 3;
    case 'dropped':
    case 'cancelled':
    case 'canceled': return 2;
    default: return undefined;
  }
}

export class TidalscansScraper extends BaseScraper {
  readonly name = 'Tidal Scans';
  readonly baseUrl = 'https://tidalscans.com';
  readonly lang = 'en';

  private slugFrom(mangaUrl: string): string {
    const after = mangaUrl.split('/series/')[1];
    const raw = after ?? mangaUrl.split('/').filter(Boolean).pop() ?? '';
    return raw.split(/[/#?]/)[0] ?? '';
  }

  private seriesUrl(slug: string): string {
    return `/series/${slug}/`;
  }

  private toManga(series: SeriesDto | LatestSeriesDto): Manga {
    return {
      title: series.title,
      url: this.seriesUrl(series.slug),
      thumbnailUrl: series.cover?.webp ?? '',
      lang: this.lang,
    };
  }

  private async fetchSeriesList(): Promise<SeriesDto[]> {
    const res = await this.get('/api/v1/series.json', { headers: { Accept: 'application/json' } });
    const data = res.data as SeriesListDto;
    return Array.isArray(data.series) ? data.series : [];
  }

  private async fetchDetails(slug: string): Promise<SeriesDetailsDto | null> {
    if (!slug) return null;
    const res = await this.get(`/api/v1/series/${encodeURIComponent(slug)}.json`, {
      headers: { Accept: 'application/json' },
    });
    return res.data as SeriesDetailsDto;
  }

  async getPopular(): Promise<SearchResult> {
    const series = await this.fetchSeriesList();
    const mangas = series
      .slice()
      .sort((a, b) => (b.updated ?? '').localeCompare(a.updated ?? ''))
      .map(item => this.toManga(item));
    return { mangas, hasNextPage: false };
  }

  async getLatest(): Promise<SearchResult> {
    const res = await this.get('/api/v1/latest.json', { headers: { Accept: 'application/json' } });
    const data = res.data as LatestDto;
    const seen = new Set<string>();
    const mangas: Manga[] = [];
    for (const chapter of data.chapters ?? []) {
      const series = chapter.series;
      if (!series?.slug || seen.has(series.slug)) continue;
      seen.add(series.slug);
      mangas.push(this.toManga(series));
    }
    return { mangas, hasNextPage: false };
  }

  async getSearch(query: string): Promise<SearchResult> {
    const term = query.trim();
    const series = await this.fetchSeriesList();
    const mangas = series
      .filter(item => this.matches(item, term))
      .map(item => this.toManga(item));
    return { mangas, hasNextPage: false };
  }

  private matches(item: SeriesDto, term: string): boolean {
    if (!term) return true;
    const needle = term.toLowerCase();
    const names = [
      item.title,
      ...(item.altTitles ?? []).map(alt => alt.text),
      ...(item.creators ?? []).flatMap(creator => [creator.name, creator.native]).filter((name): name is string => Boolean(name)),
    ];
    return names.some(name => name.toLowerCase().includes(needle));
  }

  async getMangaDetails(mangaUrl: string): Promise<Partial<Manga>> {
    const details = await this.fetchDetails(this.slugFrom(mangaUrl));
    if (!details) return { url: this.absUrl(mangaUrl), lang: this.lang };
    return {
      title: details.title,
      url: this.absUrl(this.seriesUrl(details.slug)),
      thumbnailUrl: details.cover?.webp ?? '',
      author: details.creators?.filter(creator => creator.role !== 'art').map(creator => creator.name).join(', ') || undefined,
      artist: details.creators?.filter(creator => creator.role === 'art').map(creator => creator.name).join(', ') || undefined,
      description: details.synopsis || undefined,
      genre: (details.genres ?? [])
        .map(key => key.replace(/-/g, ' ').replace(/^./, char => char.toUpperCase()))
        .join(', ') || undefined,
      status: parseStatus(details.status),
      lang: this.lang,
    };
  }

  async getChapterList(mangaUrl: string): Promise<Chapter[]> {
    const details = await this.fetchDetails(this.slugFrom(mangaUrl));
    if (!details) return [];
    return (details.chapterList ?? []).map(chapter => {
      const number = chapter.number;
      const parsed = Number.parseFloat(number);
      const published = Date.parse(chapter.published);
      return {
        name: chapter.title ? `Chapter ${number}: ${chapter.title}` : `Chapter ${number}`,
        url: `/series/${details.slug}/chapter-${number.replace(/\./g, '-')}/`,
        chapterNumber: Number.isNaN(parsed) ? undefined : parsed,
        scanlator: (chapter.groups ?? []).join(', ') || undefined,
        dateUpload: Number.isNaN(published) ? undefined : published,
      };
    });
  }

  async getPageList(chapterUrl: string): Promise<Page[]> {
    const match = /\/series\/([^/]+)\/chapter-([^/?#]+)/.exec(chapterUrl);
    if (!match) throw new Error('Tidal Scans: chapter URL not recognised');
    const slug = match[1];
    const number = match[2].replace(/-/g, '.');
    const res = await this.get(`/api/v1/series/${encodeURIComponent(slug)}/chapters/${encodeURIComponent(number)}.json`, {
      headers: { Accept: 'application/json' },
    });
    const data = res.data as PagesDto;
    return (data.images ?? [])
      .map(image => {
        const sources = image.src?.webp ?? {};
        const widest = Object.keys(sources)
          .filter(key => Number.isFinite(Number.parseInt(key, 10)))
          .sort((a, b) => Number.parseInt(b, 10) - Number.parseInt(a, 10))[0];
        return widest ? sources[widest] : '';
      })
      .filter((imageUrl): imageUrl is string => Boolean(imageUrl))
      .map((imageUrl, index) => ({ index, imageUrl }));
  }
}

export default TidalscansScraper;
