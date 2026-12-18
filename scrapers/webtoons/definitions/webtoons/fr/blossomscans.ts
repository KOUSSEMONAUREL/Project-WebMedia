import { BaseScraper } from '../../../engine/base';
import type { Manga, MangaStatus, Chapter, Page, SearchResult } from '../../../engine/types';

interface SeriesListResponse {
  data: SeriesSummary[];
  pagination: { page: number; totalPages: number };
}

interface SeriesSummary {
  id?: string;
  slug: string;
  title: string;
  cover?: string | null;
}

interface SeriesDetails extends SeriesSummary {
  id?: string;
  synopsis?: string | null;
  altTitle?: string | null;
  originalName?: string | null;
  status?: string | null;
  author?: string | null;
  artist?: string | null;
  adultContent?: boolean;
  team?: string[] | null;
  genres?: { name: string }[];
  chapters: SeriesChapter[];
}

interface SeriesChapter {
  number: number;
  chapterId: string;
  title?: string | null;
  pages: string;
  isPremium?: boolean;
  freeAt?: string | null;
  publishedAt?: string | null;
}

/**
 * Port de keiyoushi `fr/blossomscans` (BlossomScans.kt + Dto.kt).
 *
 * API JSON : `/api/series` (listes, pagination 36) et `/api/series/<slug>`
 * (fiche + chapitres + URLs de pages). Les chapitres premium verrouilles
 * (`isPremium` avec `freeAt` futur) sont masques comme le defaut upstream.
 */
export class BlossomScansScraper extends BaseScraper {
  readonly name = 'Blossom Scans' as string;
  readonly baseUrl = 'https://blossom-scans.fr' as string;
  readonly lang = 'fr' as string;

  private static readonly PAGE_SIZE = 36;

  async getPopular(page = 1): Promise<SearchResult> {
    return this.seriesPage(page, 'popularity');
  }

  async getLatest(page = 1): Promise<SearchResult> {
    return this.seriesPage(page, 'recent');
  }

  async getSearch(query: string, page = 1): Promise<SearchResult> {
    return this.seriesPage(page, 'popularity', query.trim());
  }

  async getMangaDetails(mangaUrl: string): Promise<Partial<Manga>> {
    const details = await this.fetchDetails(this.seriesSlug(mangaUrl));
    const altTitles = [
      details.originalName,
      ...(details.altTitle?.split(/[,•·]/) ?? []),
    ].map(title => title?.trim()).filter((title): title is string => Boolean(title));
    const uniqueAltTitles = Array.from(new Set(altTitles)).filter(title => title.toLowerCase() !== details.title.trim().toLowerCase());
    const description = [
      details.synopsis?.trim(),
      uniqueAltTitles.length ? `Titres alternatifs : ${uniqueAltTitles.join(', ')}` : '',
    ].filter(Boolean).join('\n\n');
    return {
      title: details.title.trim(),
      thumbnailUrl: this.imageUrl(details.cover),
      description: description || undefined,
      author: details.author ?? undefined,
      artist: details.artist ?? undefined,
      genre: (details.genres ?? []).map(genre => genre.name).join(', ') || undefined,
      status: this.mapStatus(details.status),
    };
  }

  async getChapterList(mangaUrl: string): Promise<Chapter[]> {
    const slug = this.seriesSlug(mangaUrl);
    const details = await this.fetchDetails(slug);
    return details.chapters
      .filter(chapter => !this.isLocked(chapter))
      .map(chapter => {
        const number = this.chapterNumber(chapter);
        const title = chapter.title?.trim();
        return {
          name: title ? `Chapitre ${number} - ${title}` : `Chapitre ${number}`,
          url: this.absUrl(`/serie/${slug}/chapitre/${encodeURIComponent(number)}`),
          chapterNumber: chapter.number,
          scanlator: (details.team ?? []).join(', ') || undefined,
          dateUpload: this.parseDate(chapter.publishedAt),
        };
      });
  }

  async getPageList(chapterUrl: string): Promise<Page[]> {
    const { slug, number } = this.parseChapterUrl(chapterUrl);
    const details = await this.fetchDetails(slug);
    const entry = details.chapters.find(chapter => String(this.chapterNumber(chapter)) === number);
    if (!entry) return [];
    let sources: unknown;
    try {
      sources = JSON.parse(entry.pages);
    } catch {
      return [];
    }
    if (!Array.isArray(sources)) return [];
    return sources
      .filter((source): source is string => typeof source === 'string' && Boolean(source))
      .map((source, index) => ({ index, imageUrl: this.imageUrl(source) }));
  }

  private async seriesPage(page: number, sort: string, search = ''): Promise<SearchResult> {
    const params = new URLSearchParams({
      page: String(page),
      limit: String(BlossomScansScraper.PAGE_SIZE),
      sort,
    });
    if (search) params.set('search', search);
    const res = await this.get(`/api/series?${params.toString()}`);
    const payload = res.data as SeriesListResponse;
    const mangas: Manga[] = (payload.data ?? []).map(series => ({
      title: series.title,
      url: this.absUrl(`/serie/${series.slug}`),
      thumbnailUrl: this.imageUrl(series.cover),
      lang: this.lang,
    }));
    const pagination = payload.pagination;
    return {
      mangas,
      hasNextPage: Boolean(pagination && pagination.page < pagination.totalPages),
    };
  }

  private async fetchDetails(slug: string): Promise<SeriesDetails> {
    const res = await this.get(`/api/series/${encodeURIComponent(slug)}`);
    return res.data as SeriesDetails;
  }

  private seriesSlug(mangaUrl: string): string {
    const path = new URL(mangaUrl, this.baseUrl).pathname;
    const match = /\/serie\/([^/]+)/.exec(path);
    return match ? decodeURIComponent(match[1]) : path.split('/').filter(Boolean).pop() ?? '';
  }

  private parseChapterUrl(chapterUrl: string): { slug: string; number: string } {
    const path = new URL(chapterUrl, this.baseUrl).pathname;
    const match = /\/serie\/([^/]+)\/chapitre\/([^/]+)/.exec(path);
    return {
      slug: match ? decodeURIComponent(match[1]) : '',
      number: match ? decodeURIComponent(match[2]) : '',
    };
  }

  private chapterNumber(chapter: SeriesChapter): string {
    return String(chapter.number).replace(/\.0$/, '');
  }

  private isLocked(chapter: SeriesChapter): boolean {
    if (!chapter.isPremium) return false;
    if (!chapter.freeAt) return true;
    const freeAt = Date.parse(chapter.freeAt);
    if (!Number.isFinite(freeAt)) return true;
    return Date.now() <= freeAt;
  }

  private mapStatus(status?: string | null): MangaStatus {
    switch (status?.toLowerCase()) {
      case 'ongoing': return 1;
      case 'completed': return 0;
      case 'hiatus': return 3;
      default: return 3;
    }
  }

  private parseDate(value?: string | null): number | undefined {
    if (!value) return undefined;
    const time = Date.parse(value);
    return Number.isFinite(time) ? time : undefined;
  }

  private imageUrl(source?: string | null): string {
    if (!source) return '';
    return this.absUrl(source);
  }
}

export default BlossomScansScraper;
