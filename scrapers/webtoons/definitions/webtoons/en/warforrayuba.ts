import { BaseScraper } from '../../../engine/base';
import type { Chapter, Manga, Page, SearchResult } from '../../../engine/types';

const TOOLS_API = 'https://api.github.com/repos/xrabohrok/WarMap/contents/tools';
const RAW_BASE = 'https://raw.githubusercontent.com/xrabohrok/WarMap/main/tools/';
const CUBARI_BASE = 'https://cubari.moe';

interface GithubFileDto {
  name: string;
  download_url?: string | null;
}

interface RoundChapterDto {
  title: string;
  volume?: string | number | null;
  groups?: { primary?: string | null } | null;
  last_updated?: string | number | null;
}

interface RoundDto {
  title?: string;
  description?: string;
  artist?: string;
  author?: string;
  cover?: string;
  chapters?: Record<string, RoundChapterDto>;
}

interface PageDto {
  description?: string;
  src: string;
}

export class WarForRayubaScraper extends BaseScraper {
  readonly name = 'War For Rayuba';
  readonly baseUrl = 'https://xrabohrok.github.io/WarMap/';
  readonly lang = 'en';

  private async fetchFiles(): Promise<GithubFileDto[]> {
    const res = await this.get(TOOLS_API, {
      headers: {
        Accept: 'application/vnd.github+json',
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:86.0) Gecko/20100101 Firefox/86.0',
      },
    });
    return Array.isArray(res.data) ? (res.data as GithubFileDto[]) : [];
  }

  private roundNameFromUrl(mangaUrl: string): string {
    try {
      const parsed = new URL(mangaUrl);
      const queryRound = parsed.searchParams.get('round');
      if (queryRound) return queryRound;
      const segment = parsed.pathname.split('/').filter(Boolean).pop() || '';
      if (segment.endsWith('.json')) return decodeURIComponent(segment);
    } catch {
      return '';
    }
    throw new Error(`${this.name}: invalid round URL`);
  }

  private roundUrl(filename: string): string {
    return `${this.baseUrl}?round=${encodeURIComponent(filename)}`;
  }

  private async fetchRound(filename: string): Promise<RoundDto> {
    const res = await this.get(`${RAW_BASE}${encodeURIComponent(filename)}`, {
      headers: {
        Accept: 'application/json',
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:86.0) Gecko/20100101 Firefox/86.0',
      },
    });
    return res.data as RoundDto;
  }

  override async getPopular(_page = 1): Promise<SearchResult> {
    const files = await this.fetchFiles();
    return {
      mangas: files
        .filter(file => file.name.endsWith('.json'))
        .map(file => ({
          title: file.name,
          url: this.roundUrl(file.name),
          thumbnailUrl: '',
          lang: this.lang,
        })),
      hasNextPage: false,
    };
  }

  override async getSearch(query: string, _page = 1): Promise<SearchResult> {
    const files = await this.fetchFiles();
    const needle = query.trim().toLowerCase();
    return {
      mangas: files
        .filter(file => file.name.endsWith('.json'))
        .filter(file => !needle || file.name.toLowerCase().includes(needle))
        .map(file => ({
          title: file.name,
          url: this.roundUrl(file.name),
          thumbnailUrl: '',
          lang: this.lang,
        })),
      hasNextPage: false,
    };
  }

  override async getMangaDetails(mangaUrl: string): Promise<Partial<Manga>> {
    const filename = this.roundNameFromUrl(mangaUrl);
    const round = await this.fetchRound(filename);
    return {
      title: round.title || filename,
      url: mangaUrl,
      thumbnailUrl: round.cover || '',
      lang: this.lang,
      author: round.author,
      artist: round.artist,
      description: round.description,
    };
  }

  override async getChapterList(mangaUrl: string): Promise<Chapter[]> {
    const filename = this.roundNameFromUrl(mangaUrl);
    const round = await this.fetchRound(filename);
    const entries = Object.entries(round.chapters ?? {});
    entries.sort((a, b) => Number(a[0]) - Number(b[0]));
    return entries.reverse().map(([numberText, chapter]) => {
      const primary = chapter.groups?.primary ?? '';
      const url = primary.startsWith('http') ? primary : `${CUBARI_BASE}${primary}`;
      const rawTime = Number(chapter.last_updated);
      const dateUpload = Number.isFinite(rawTime) && rawTime > 0
        ? (rawTime < 1_000_000_000_000 ? rawTime * 1000 : rawTime)
        : undefined;
      return {
        name: `${numberText} ${chapter.title || ''}`.trim(),
        url,
        chapterNumber: Number(numberText),
        dateUpload,
      };
    });
  }

  override async getPageList(chapterUrl: string): Promise<Page[]> {
    const res = await this.get(chapterUrl, {
      headers: {
        Accept: 'application/json',
        'User-Agent': '(Android 14; Google Pixel 8) Tachiyomi/1.4.0 1',
      },
    });
    const pages = Array.isArray(res.data) ? (res.data as PageDto[]) : [];
    return pages
      .filter(page => Boolean(page?.src))
      .map((page, index) => ({ index, imageUrl: page.src }));
  }
}
