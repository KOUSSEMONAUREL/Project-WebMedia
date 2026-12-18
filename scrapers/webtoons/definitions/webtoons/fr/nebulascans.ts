import { BaseScraper } from '../../../engine/base';
import type { Manga, MangaStatus, Chapter, Page, SearchResult } from '../../../engine/types';

const API_KEY = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImJ1Y2xpaXpjdXBzdnllbHhyZHFyIiwicm9sZSI6ImFub24iLCJpYXQiOjE3ODI1NjY5NzYsImV4cCI6MjA5ODE0Mjk3Nn0.tGgsyGGMuNy31uKSbCkyzpTq-RUajNFB1UhbzGVWGOU';
const PAGE_SIZE = 24;

interface SeriesDto {
  id: string;
  slug: string;
  titre: string;
  type: string;
  cover_url?: string | null;
  statut?: string | null;
  synopsis?: string | null;
  note?: number | null;
  note_count?: number | null;
  annee?: number | null;
  genres?: GenreDto[] | null;
  total_count?: number | null;
}

interface GenreDto {
  id: string;
  nom: string;
}

interface SeriesDetailsDto {
  series: SeriesDto;
  chapters: ChapterDto[];
}

interface ChapterDto {
  id: string;
  titre?: string | null;
  numero: number;
  thumb_url?: string | null;
  created_at?: string | null;
}

interface SeriesTeamDto {
  team: { nom: string };
}

interface ReaderContextDto {
  chapter: {
    pages: string[];
    series: { slug: string };
  };
}

interface ListSeriesBody {
  p_q: string | null;
  p_type: string | null;
  p_statut: string | null;
  p_genre_ids: string[];
  p_exclude_genre_ids: string[] | null;
  p_min_chap: number | null;
  p_year_min: number | null;
  p_year_max: number | null;
  p_min_note: number | null;
  p_sort: string;
  p_limit: number;
  p_offset: number;
}

export class NebulaScansScraper extends BaseScraper {
  readonly name = 'Nebula Scans';
  readonly baseUrl = 'https://www.nebula-scans.kdns.fr';
  readonly lang = 'fr';

  private get apiUrl(): string {
    return `${this.baseUrl}/api/sb/rest/v1`;
  }

  private get apiHeaders(): Record<string, string> {
    return {
      apikey: API_KEY,
      Authorization: `Bearer ${API_KEY}`,
    };
  }

  private async rpc<T>(fn: string, body: unknown): Promise<T> {
    const res = await this.post(`${this.apiUrl}/rpc/${fn}`, body, {
      headers: {
        ...this.apiHeaders,
        Accept: 'application/json',
        'Content-Type': 'application/json',
      },
    });
    return res.data as T;
  }

  private toManga(series: SeriesDto): Manga {
    return {
      title: series.titre,
      url: this.absUrl(`/serie?slug=${encodeURIComponent(series.slug)}`),
      thumbnailUrl: series.cover_url ? this.absUrl(series.cover_url) : '',
      lang: this.lang,
    };
  }

  private mapStatus(status?: string | null): MangaStatus {
    switch (status) {
      case 'en_cours': return 1;
      case 'termine': return 0;
      case 'pause': return 3;
      case 'abandonne': return 2;
      default: return 3;
    }
  }

  private parseSeriesSlug(mangaUrl: string): string {
    try {
      const url = new URL(mangaUrl, this.baseUrl);
      const fromQuery = url.searchParams.get('slug');
      if (fromQuery) return fromQuery;
      const segments = url.pathname.split('/').filter(Boolean);
      if (segments[0] === 'serie' || segments[0] === 'serie.html') {
        return decodeURIComponent(segments[1] ?? '');
      }
    } catch {
      // Une valeur brute peut etre un slug.
    }
    return mangaUrl.trim();
  }

  private async listSeries(page: number, defaultSort: string, query = ''): Promise<SearchResult> {
    const trimmed = query.trim();
    const body: ListSeriesBody = {
      p_q: trimmed ? trimmed.replace(/[\\%_]/g, '\\$&') : null,
      p_type: null,
      p_statut: null,
      p_genre_ids: [],
      p_exclude_genre_ids: null,
      p_min_chap: null,
      p_year_min: null,
      p_year_max: null,
      p_min_note: null,
      p_sort: defaultSort,
      p_limit: PAGE_SIZE,
      p_offset: (page - 1) * PAGE_SIZE,
    };
    const rows = await this.rpc<SeriesDto[]>('list_series', body);
    const mangas = rows.filter(series => series.type !== 'novel').map(series => this.toManga(series));
    return {
      mangas,
      hasNextPage: page * PAGE_SIZE < (rows[0]?.total_count ?? 0),
    };
  }

  async getPopular(page = 1): Promise<SearchResult> {
    return this.listSeries(page, 'popular');
  }

  async getLatest(page = 1): Promise<SearchResult> {
    return this.listSeries(page, 'recent');
  }

  async getSearch(query: string, page = 1): Promise<SearchResult> {
    return this.listSeries(page, 'recent', query);
  }

  private async fetchSeriesDetails(slug: string): Promise<SeriesDetailsDto | null> {
    const rows = await this.rpc<SeriesDetailsDto[]>('series_details', { p_slug: slug });
    return rows[0] ?? null;
  }

  private async fetchTeams(seriesId: string): Promise<string[]> {
    const params = new URLSearchParams({
      select: 'team:teams(nom)',
      series_id: `eq.${seriesId}`,
    });
    const res = await this.get(`${this.apiUrl}/series_teams?${params.toString()}`, {
      headers: { ...this.apiHeaders, Accept: 'application/json' },
    });
    return (res.data as SeriesTeamDto[]).map(entry => entry.team.nom);
  }

  async getMangaDetails(mangaUrl: string): Promise<Partial<Manga>> {
    const slug = this.parseSeriesSlug(mangaUrl);
    const details = await this.fetchSeriesDetails(slug);
    if (!details) return {};
    const series = details.series;
    if (series.type === 'novel') return { title: series.titre, url: mangaUrl, thumbnailUrl: '', lang: this.lang };
    const teams = await this.fetchTeams(series.id);
    const info = [
      series.type ? `Type : ${series.type.charAt(0).toUpperCase()}${series.type.slice(1)}` : '',
      series.annee ? `Année : ${series.annee}` : '',
      teams.length ? `Équipe : ${teams.join(', ')}` : '',
    ].filter(Boolean);
    return {
      title: series.titre,
      url: mangaUrl,
      thumbnailUrl: series.cover_url ? this.absUrl(series.cover_url) : '',
      description: [series.synopsis?.trim(), ...info].filter(Boolean).join('\n\n') || undefined,
      genre: (series.genres ?? []).map(genre => genre.nom).join(', ') || undefined,
      status: this.mapStatus(series.statut),
      lang: this.lang,
    };
  }

  async getChapterList(mangaUrl: string): Promise<Chapter[]> {
    const slug = this.parseSeriesSlug(mangaUrl);
    const details = await this.fetchSeriesDetails(slug);
    if (!details || details.series.type === 'novel') return [];
    return details.chapters.map(chapter => {
      const number = chapter.numero.toString().replace(/\.0+$/, '');
      const title = chapter.titre
        ?.replace(/^\s*ch(?:apitre|\.)?\s*[\d.,]+\s*[-:]?/i, '')
        .replace(/\s+/g, ' ')
        .trim();
      const uploaded = chapter.created_at ? Date.parse(chapter.created_at) : NaN;
      return {
        name: [`Chapitre ${number}`, title || undefined].filter(Boolean).join(' - '),
        url: this.absUrl(`/lecture?c=${encodeURIComponent(chapter.id)}`),
        chapterNumber: chapter.numero,
        dateUpload: Number.isFinite(uploaded) ? uploaded : undefined,
      };
    });
  }

  private parseChapterId(chapterUrl: string): string {
    try {
      const url = new URL(chapterUrl, this.baseUrl);
      return url.searchParams.get('c') ?? chapterUrl.trim();
    } catch {
      return chapterUrl.trim();
    }
  }

  async getPageList(chapterUrl: string): Promise<Page[]> {
    const chapterId = this.parseChapterId(chapterUrl);
    const rows = await this.rpc<ReaderContextDto[]>('reader_context_v2', { p_chapter_id: chapterId });
    const pages = rows[0]?.chapter?.pages ?? [];
    return pages.map((imageUrl, index) => ({ index, imageUrl }));
  }
}
