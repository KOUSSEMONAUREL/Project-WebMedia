import { BaseScraper } from '../../../engine/base';
import type { Manga, Chapter, Page, SearchResult } from '../../../engine/types';

interface Project {
  projectId: string;
  name: string;
  chapterNumber?: number | null;
  chapterTitle?: string | null;
  description?: string | null;
  thumbnailImage?: string | null;
  thumbnailImages?: string[];
  comicPages?: string[];
  allImages?: string[];
  author?: string | null;
  publisher?: string | null;
  tags?: string[];
  subtags?: string[];
  license?: string | null;
  licenseUrl?: string | null;
  originalSource?: string | null;
  views?: number;
  createdAt: string;
}

interface Series {
  projects: Project[];
}

const SERIES_SEPARATOR = ' - ';
const CHAPTER_NUMBER = /(?:Chapter|Episode|Issue)\s+(\d+)/i;

/**
 * Port de keiyoushi `all/zealplane` (ZealPlane.kt + Dto.kt).
 *
 * Catalogue unique `/api/projects` : chaque projet est un chapitre publie,
 * regroupe par `name.substringBefore(" - ")` en series. Popular/latest/search
 * sont calcules localement, sans pagination. Les pages viennent de
 * `allImages`, sinon `thumbnailImages + comicPages`.
 */
export class ZealPlaneScraper extends BaseScraper {
  readonly name = 'ZealPlane';
  readonly baseUrl = 'https://www.zealplane.com';
  readonly lang = 'all';

  private static readonly CACHE_TTL_MS = 120_000;

  private cache: { at: number; projects: Project[] } | null = null;

  async getPopular(): Promise<SearchResult> {
    const series = await this.series();
    series.sort((a, b) => this.views(b) - this.views(a));
    return { mangas: series.map(entry => this.toManga(entry)), hasNextPage: false };
  }

  async getLatest(): Promise<SearchResult> {
    const series = await this.series();
    series.sort((a, b) => this.newest(b) - this.newest(a));
    return { mangas: series.map(entry => this.toManga(entry)), hasNextPage: false };
  }

  async getSearch(query: string): Promise<SearchResult> {
    const term = query.trim();
    if (!term) return this.getPopular();
    const projects = (await this.projects()).filter(project =>
      project.name.toLowerCase().includes(term.toLowerCase()),
    );
    return {
      mangas: groupSeries(projects).map(entry => this.toManga(entry)),
      hasNextPage: false,
    };
  }

  async getMangaDetails(mangaUrl: string): Promise<Partial<Manga>> {
    const series = await this.findSeries(mangaUrl);
    if (!series) return {};
    const first = series.projects[0];
    const genres = [...(first.tags ?? []), ...(first.subtags ?? [])]
      .filter(tag => !CHAPTER_NUMBER.test(tag))
      .filter((tag, index, list) => list.findIndex(other => other.toLowerCase() === tag.toLowerCase()) === index);
    const description = [
      this.stripHtml(first.description ?? ''),
      first.publisher ? `Publisher: ${first.publisher}` : '',
    ].filter(Boolean).join('\n\n');

    return {
      title: seriesTitle(first),
      thumbnailUrl: this.image(first.thumbnailImage || first.thumbnailImages?.[0]),
      author: first.author ?? undefined,
      genre: genres.join(', ') || undefined,
      description: description || undefined,
    };
  }

  async getChapterList(mangaUrl: string): Promise<Chapter[]> {
    const series = await this.findSeries(mangaUrl);
    if (!series) return [];
    const single = series.projects.length === 1;
    return series.projects
      .map(project => {
        const part = project.name.split(SERIES_SEPARATOR)[1]?.trim() ?? '';
        const name = [part, project.chapterTitle?.trim()].filter(Boolean).join(': ') || 'Chapter';
        const parsedNumber = CHAPTER_NUMBER.exec(part)?.[1];
        const number = project.chapterNumber ?? (parsedNumber ? Number.parseFloat(parsedNumber) : (single ? 1 : -1));
        return {
          name,
          url: this.absUrl(`/viewer/${project.projectId}`),
          chapterNumber: Number.isFinite(number) ? number : (single ? 1 : -1),
          dateUpload: this.parseDate(project.createdAt),
        };
      })
      .sort((a, b) => (b.chapterNumber ?? -1) - (a.chapterNumber ?? -1)
        || (b.dateUpload ?? 0) - (a.dateUpload ?? 0));
  }

  async getPageList(chapterUrl: string): Promise<Page[]> {
    const id = chapterUrl.replace(/\/$/, '').split('/').pop() ?? '';
    const project = (await this.projects()).find(entry => entry.projectId === id);
    if (!project) return [];
    const sources = project.allImages && project.allImages.length > 0
      ? project.allImages
      : [...(project.thumbnailImages ?? []), ...(project.comicPages ?? [])];
    return sources
      .filter(source => typeof source === 'string' && Boolean(source))
      .map((source, index) => ({ index, imageUrl: this.image(source) }));
  }

  private async findSeries(mangaUrl: string): Promise<Series | null> {
    const id = mangaUrl.replace(/\/$/, '').split('/').pop() ?? '';
    return (await this.series()).find(entry =>
      entry.projects.some(project => project.projectId === id),
    ) ?? null;
  }

  private async series(): Promise<Series[]> {
    return groupSeries(await this.projects());
  }

  private async projects(): Promise<Project[]> {
    if (this.cache && Date.now() - this.cache.at < ZealPlaneScraper.CACHE_TTL_MS) {
      return this.cache.projects;
    }
    const apiUrl = this.baseUrl.replace('://www.', '://api.') + '/api';
    const res = await this.get(`${apiUrl}/projects`, { headers: { Accept: 'application/json' } });
    const projects = Array.isArray(res.data) ? res.data as Project[] : [];
    this.cache = { at: Date.now(), projects };
    return projects;
  }

  private toManga(series: Series): Manga {
    const first = series.projects[0];
    return {
      title: seriesTitle(first),
      url: this.absUrl(`/details/${first.projectId}`),
      thumbnailUrl: this.image(first.thumbnailImage || first.thumbnailImages?.[0]),
      lang: this.lang,
    };
  }

  private views(series: Series): number {
    return series.projects.reduce((total, project) => total + (project.views ?? 0), 0);
  }

  private newest(series: Series): number {
    return Math.max(...series.projects.map(project => this.parseDate(project.createdAt) ?? 0));
  }

  private parseDate(value?: string): number | undefined {
    if (!value) return undefined;
    const time = Date.parse(value);
    return Number.isFinite(time) ? Math.floor(time / 1000) : undefined;
  }

  private image(source?: string | null): string {
    if (!source) return '';
    return this.absUrl(source);
  }

  private stripHtml(html: string): string {
    return html.replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim();
  }
}

function seriesTitle(project: Project): string {
  return project.name.split(SERIES_SEPARATOR)[0].trim();
}

function groupSeries(projects: Project[]): Series[] {
  const sorted = [...projects].sort((a, b) =>
    a.createdAt.localeCompare(b.createdAt) || a.projectId.localeCompare(b.projectId),
  );
  const groups = new Map<string, Project[]>();
  for (const project of sorted) {
    const key = seriesTitle(project).toLowerCase();
    const group = groups.get(key);
    if (group) group.push(project);
    else groups.set(key, [project]);
  }
  return [...groups.values()].map(group => ({ projects: group }));
}

export default ZealPlaneScraper;
