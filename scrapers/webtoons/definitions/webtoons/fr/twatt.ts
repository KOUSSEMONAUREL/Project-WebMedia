import { BaseScraper } from '../../../engine/base';
import type { Manga, MangaStatus, Chapter, Page, SearchResult } from '../../../engine/types';

interface TwattProject {
  id: string;
  type: string;
  status: string;
  readCount: number | string;
  title: string;
  originalTitle?: string | null;
  genre?: string | null;
  description?: string | null;
  coverImage?: string | null;
}

interface TwattChapter {
  id: string;
  projectId: string;
  number: number;
  title?: string | null;
  releasedAt?: string | null;
}

interface TwattSeries {
  project: TwattProject;
  mainTeam?: { name?: string | null } | null;
  chapters?: TwattChapter[];
}

interface TwattReader {
  success: boolean;
  chapter: {
    id: string;
    projectId: string;
    number: number;
    images?: string[];
  };
}

export class TwattScraper extends BaseScraper {
  readonly name = 'Twatt';
  readonly baseUrl = 'https://twatt.fr';
  readonly lang = 'fr';

  private projectsCache: TwattProject[] | null = null;

  async getPopular(): Promise<SearchResult> {
    const projects = await this.fetchProjects();
    const mangas = projects
      .filter(project => project.type !== 'light-novel')
      .sort((a, b) => Number(b.readCount) - Number(a.readCount))
      .map(project => this.projectToManga(project));
    return { mangas, hasNextPage: false };
  }

  async getLatest(): Promise<SearchResult> {
    const res = await this.get(`${this.baseUrl}/api/chapters/latest`);
    const data = res.data as { chapters?: Array<{ project?: TwattProject }> };
    const seen = new Set<string>();
    const mangas: Manga[] = [];
    for (const chapter of data.chapters ?? []) {
      const project = chapter.project;
      if (!project || project.type === 'light-novel' || seen.has(project.id)) continue;
      seen.add(project.id);
      mangas.push(this.projectToManga(project));
    }
    return { mangas, hasNextPage: false };
  }

  async getSearch(query: string, _page = 1): Promise<SearchResult> {
    const trimmed = query.trim();
    if (/^https?:\/\//i.test(trimmed)) {
      try {
        const url = new URL(trimmed);
        const segments = url.pathname.split('/').filter(Boolean);
        if (segments[0] === 'serie' && segments[1]) {
          const series = await this.fetchSeries(segments[1]);
          return { mangas: [this.projectToManga(series.project)], hasNextPage: false };
        }
        if (segments[0] === 'chapitre' && segments[1]) {
          const chapter = await this.fetchChapter(segments[1]);
          const series = await this.fetchSeries(chapter.chapter.projectId);
          return { mangas: [this.projectToManga(series.project)], hasNextPage: false };
        }
      } catch {
        return { mangas: [], hasNextPage: false };
      }
    }

    const needle = trimmed.toLowerCase();
    const projects = await this.fetchProjects();
    const mangas = projects
      .filter(project => project.type !== 'light-novel')
      .filter(project => [project.title, project.originalTitle, project.description]
        .some(value => typeof value === 'string' && value.toLowerCase().includes(needle)))
      .map(project => this.projectToManga(project));
    return { mangas, hasNextPage: false };
  }

  async getMangaDetails(mangaUrl: string): Promise<Partial<Manga>> {
    const id = this.idFromUrl(mangaUrl, 'serie');
    const series = await this.fetchSeries(id);
    return {
      ...this.projectToManga(series.project),
      description: series.project.description?.trim() || undefined,
    };
  }

  async getChapterList(mangaUrl: string): Promise<Chapter[]> {
    const id = this.idFromUrl(mangaUrl, 'serie');
    const series = await this.fetchSeries(id);
    return (series.chapters ?? []).map(chapter => {
      const number = String(chapter.number).replace(/\.0$/, '');
      const title = chapter.title?.trim();
      const name = [`Chapitre ${number}`, title && !/^(?:Chapitre|Episode) [\d.]+$/i.test(title) ? title : '']
        .filter(Boolean)
        .join(' - ');
      return {
        name,
        url: `${this.baseUrl}/chapitre/${chapter.id}`,
        chapterNumber: Number(chapter.number),
        scanlator: series.mainTeam?.name?.trim() || undefined,
        dateUpload: chapter.releasedAt ? new Date(chapter.releasedAt).getTime() || undefined : undefined,
      };
    });
  }

  async getPageList(chapterUrl: string): Promise<Page[]> {
    const id = this.idFromUrl(chapterUrl, 'chapitre');
    const reader = await this.fetchChapter(id);
    return (reader.chapter.images ?? [])
      .map((image, index) => ({ index, imageUrl: this.imageUrl(image) }))
      .filter(page => Boolean(page.imageUrl))
      .map((page, index) => ({ ...page, index }));
  }

  private async fetchProjects(): Promise<TwattProject[]> {
    if (this.projectsCache) return this.projectsCache;
    const res = await this.get(`${this.baseUrl}/api/projects`);
    const data = res.data as { projects?: TwattProject[] };
    this.projectsCache = data.projects ?? [];
    return this.projectsCache;
  }

  private async fetchSeries(id: string): Promise<TwattSeries> {
    const res = await this.get(`${this.baseUrl}/api/series/${encodeURIComponent(id)}`);
    return res.data as TwattSeries;
  }

  private async fetchChapter(id: string): Promise<TwattReader> {
    const res = await this.get(`${this.baseUrl}/api/chapters/${encodeURIComponent(id)}`);
    return res.data as TwattReader;
  }

  private idFromUrl(url: string, segment: string): string {
    const parsed = new URL(this.absUrl(url));
    const parts = parsed.pathname.split('/').filter(Boolean);
    const index = parts.indexOf(segment);
    return (index >= 0 ? parts[index + 1] : parts[parts.length - 1]) ?? '';
  }

  private projectToManga(project: TwattProject): Manga {
    const statusMap: Record<string, MangaStatus> = {
      ongoing: 1,
      completed: 0,
      paused: 3,
    };
    const cover = project.coverImage ?? '';
    return {
      title: project.title,
      url: `${this.baseUrl}/serie/${project.id}`,
      thumbnailUrl: cover && !cover.startsWith('data:') ? this.imageUrl(cover) : '',
      lang: this.lang,
      description: project.description?.trim() || undefined,
      genre: [project.genre, project.type.replace(/^./, c => c.toUpperCase())].filter(Boolean).join(', ') || undefined,
      status: statusMap[project.status.toLowerCase()] ?? 3,
    };
  }

  private imageUrl(image: string): string {
    if (!image || image.startsWith('data:')) return '';
    if (/^https?:\/\//i.test(image)) return image;
    return this.absUrl(image);
  }
}
