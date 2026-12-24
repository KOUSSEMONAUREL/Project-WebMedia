import { BaseScraper } from '../../../engine/base';
import type { Chapter, Manga, MangaStatus, Page, SearchResult } from '../../../engine/types';

interface Image {
  original_url?: string | null;
  medium_url?: string | null;
  thumbnail_url?: string | null;
  url?: string | null;
}

interface SeriesRun {
  id: number;
  title?: string;
  slug?: string;
  description?: string | null;
  cover?: Image | null;
  series?: { id: number } | null;
  end_date?: string | null;
}

interface SeriesRunList {
  pages_count: number;
  series_run: SeriesRun[];
}

interface SeriesRunResponse {
  series_run: SeriesRun;
}

interface Series {
  id: number;
  description?: string | null;
  series_category?: string | null;
  category?: string | null;
}

interface SeriesResponse {
  series: Series;
}

interface IssueRow {
  id: number;
  title?: string;
  full_title?: string;
  original_publication_date?: string | null;
}

interface IssueList {
  pages_count: number;
  issues: IssueRow[];
}

interface Credit {
  creator?: { display_name?: string };
  creator_role?: string;
}

interface Genre {
  name?: string;
}

interface Issue {
  description?: string | null;
  creators?: Credit[];
  genres?: Genre[];
  series_run: SeriesRun;
}

interface IssueResponse {
  issue: Issue;
}

interface ReaderPageImage {
  url: string;
}

interface ReaderResponse {
  issue?: {
    frameflow?: {
      cover_image?: ReaderPageImage;
      pages?: Array<{ image?: ReaderPageImage }>;
    };
  };
}

function parseJson<T>(data: unknown): T {
  return (typeof data === 'string' ? JSON.parse(data) : data) as T;
}

function imageUrl(image: Image | null | undefined): string {
  return image?.original_url || image?.medium_url || image?.thumbnail_url || image?.url || '';
}

function parseJsonArray(value: unknown): IssueRow[] {
  const data = parseJson<IssueList>(value);
  return Array.isArray(data.issues) ? data.issues : [];
}

export class NeonIchibanScraper extends BaseScraper {
  readonly name = 'Neon Ichiban';
  readonly baseUrl = 'https://neonichiban.com';
  readonly lang = 'en';

  private get apiUrl(): string {
    return `${this.baseUrl}/api/ni`;
  }

  private toManga(run: SeriesRun): Manga {
    return {
      title: run.title ?? '',
      url: `${this.baseUrl}/series-run/${run.id}`,
      thumbnailUrl: imageUrl(run.cover),
      lang: this.lang,
    };
  }

  private async getSeriesRun(id: string): Promise<SeriesRun> {
    const res = await this.get(`${this.apiUrl}/series_run/${encodeURIComponent(id)}`, {
      headers: { Accept: 'application/json', Referer: `${this.baseUrl}/` },
    });
    return parseJson<SeriesRunResponse>(res.data).series_run;
  }

  private async getSeries(id: number | string): Promise<Series> {
    const res = await this.get(`${this.apiUrl}/series/${encodeURIComponent(String(id))}`, {
      headers: { Accept: 'application/json', Referer: `${this.baseUrl}/` },
    });
    return parseJson<SeriesResponse>(res.data).series;
  }

  private async getIssue(id: number | string): Promise<Issue> {
    const res = await this.get(`${this.apiUrl}/issues/${encodeURIComponent(String(id))}`, {
      headers: { Accept: 'application/json', Referer: `${this.baseUrl}/` },
    });
    return parseJson<IssueResponse>(res.data).issue;
  }

  private async getIssues(seriesRunId: string, page: number, size: number, direction: string): Promise<IssueList> {
    const params = new URLSearchParams({
      page: String(page),
      per_page: String(size),
      'filter[series_run_id]': seriesRunId,
      order_by: 'original_publication_date',
      direction,
    });
    const res = await this.get(`${this.apiUrl}/issues?${params.toString()}`, {
      headers: { Accept: 'application/json', Referer: `${this.baseUrl}/` },
    });
    const data = parseJson<IssueList>(res.data);
    return {
      pages_count: Number(data.pages_count) || 1,
      issues: parseJsonArray(res.data),
    };
  }

  private async getSeriesRuns(page: number, query: string): Promise<SearchResult> {
    const params = new URLSearchParams({
      page: String(page),
      per_page: '50',
      order_by: 'updated_at',
      direction: 'DESC',
    });
    if (query.trim()) params.set('filter[title]', query.trim());
    const res = await this.get(`${this.apiUrl}/series_run?${params.toString()}`, {
      headers: { Accept: 'application/json', Referer: `${this.baseUrl}/` },
    });
    const data = parseJson<SeriesRunList>(res.data);
    const runs = Array.isArray(data.series_run) ? data.series_run : [];
    return {
      mangas: runs.map(run => this.toManga(run)),
      hasNextPage: page < (Number(data.pages_count) || 0),
    };
  }

  override async getPopular(page = 1): Promise<SearchResult> {
    return this.getSeriesRuns(page, '');
  }

  override async getSearch(query: string, page = 1): Promise<SearchResult> {
    return this.getSeriesRuns(page, query);
  }

  override async getMangaDetails(mangaUrl: string): Promise<Partial<Manga>> {
    const id = this.seriesRunIdFromUrl(mangaUrl);
    if (!id) return {};
    const run = await this.getSeriesRun(id);
    const firstPage = await this.getIssues(id, 1, 1, 'ASC');
    const firstIssue = firstPage.issues[0] ? await this.getIssue(firstPage.issues[0].id) : undefined;
    const series = run.series?.id ? await this.getSeries(run.series.id) : undefined;
    const description = [run.description, series?.description, firstIssue?.description]
      .find(value => Boolean(value && value.trim()))?.trim();
    const credits = (roles: string[]) => {
      const names = (firstIssue?.creators ?? [])
        .filter(credit => credit.creator_role && roles.includes(credit.creator_role))
        .map(credit => credit.creator?.display_name?.trim())
        .filter((name): name is string => Boolean(name));
      return [...new Set(names)].join(', ') || undefined;
    };
    const category = series?.series_category || series?.category || '';
    const genres = [
      category ? category.charAt(0).toUpperCase() + category.slice(1) : '',
      ...(firstIssue?.genres ?? []).map(genre => genre.name || ''),
    ].filter(Boolean);
    const status: MangaStatus = run.end_date ? 0 : 1;
    return {
      title: run.title ?? '',
      url: mangaUrl,
      thumbnailUrl: imageUrl(run.cover),
      lang: this.lang,
      description,
      author: credits(['Writer']),
      artist: credits(['Artist', 'Penciller']),
      genre: genres.length ? genres.join(', ') : undefined,
      status,
    };
  }

  private seriesRunIdFromUrl(url: string): string | undefined {
    try {
      const parts = new URL(url, this.baseUrl).pathname.split('/').filter(Boolean);
      if (parts[0] !== 'series-run' && parts[0] !== 'item') return undefined;
      if (parts[0] === 'item') return undefined;
      return parts[1];
    } catch {
      return undefined;
    }
  }

  override async getChapterList(mangaUrl: string): Promise<Chapter[]> {
    const id = this.seriesRunIdFromUrl(mangaUrl);
    if (!id) return [];
    const issues: IssueRow[] = [];
    let page = 1;
    let pagesCount = 1;
    do {
      const data = await this.getIssues(id, page, 100, 'DESC');
      issues.push(...data.issues);
      pagesCount = data.pages_count;
      page += 1;
    } while (page <= pagesCount);

    return issues.map(issue => {
      const name = issue.full_title || issue.title || `Issue ${issue.id}`;
      const numberMatch = /#\s*(\d+(?:\.\d+)?)/.exec(name);
      const number = numberMatch ? Number.parseFloat(numberMatch[1]) : Number.NaN;
      const published = issue.original_publication_date ? Date.parse(issue.original_publication_date) : Number.NaN;
      return {
        name,
        url: `${this.baseUrl}/item/${issue.id}`,
        chapterNumber: Number.isFinite(number) ? number : undefined,
        dateUpload: Number.isFinite(published) ? published : undefined,
      };
    });
  }

  override async getPageList(chapterUrl: string): Promise<Page[]> {
    let issueId = '';
    try {
      issueId = new URL(chapterUrl, this.baseUrl).pathname.split('/').filter(Boolean).pop() ?? '';
    } catch {
      issueId = '';
    }
    if (!issueId) throw new Error(`${this.name}: missing issue id in ${chapterUrl}`);
    const res = await this.get(`${this.baseUrl}/api/reader/frameflow/${encodeURIComponent(issueId)}/preview`, {
      headers: { Accept: 'application/json', Referer: `${this.baseUrl}/` },
    });
    const data = parseJson<ReaderResponse>(res.data);
    const frameflow = data.issue?.frameflow;
    const urls = [
      frameflow?.cover_image?.url ?? '',
      ...(frameflow?.pages ?? []).map(item => item.image?.url ?? ''),
    ].filter(Boolean);
    if (!urls.length) throw new Error(`${this.name}: empty reader response for issue ${issueId}`);
    return urls.map((imageUrl, index) => ({ index, imageUrl }));
  }
}
