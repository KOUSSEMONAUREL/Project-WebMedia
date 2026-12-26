import { BaseScraper } from '../../../engine/base';
import type { Chapter, Manga, Page, SearchResult } from '../../../engine/types';

const SLUG = 'reverend-insanity';
const LANG_ORDER = ['en', 'ar', 'tr', 'ru', 'vi'];

interface SeriesDto {
  slug: string;
  title: string;
  description?: string | null;
  coverUrl?: string | null;
}

interface ChapterEntryDto {
  chapterNumber: string;
  languageCode: string;
  available?: boolean;
  uploadedAt?: string | null;
  availableAt?: string | null;
}

interface ChapterDetailDto {
  images?: Array<{ sequence?: number; url: string }>;
}

export class KodokustudioScraper extends BaseScraper {
  readonly name = 'Kodoku Studio';
  readonly baseUrl = 'https://kodokustudio.com';
  readonly lang = 'all';

  private get apiHeaders(): Record<string, string> {
    return {
      Accept: 'application/json',
      'X-Requested-With': 'XMLHttpRequest',
    };
  }

  private toManga(series: SeriesDto, languageCode: string): Manga {
    return {
      title: `${series.title} [${languageCode.toUpperCase()}]`,
      url: `${series.slug}/${languageCode}`,
      thumbnailUrl: series.coverUrl ?? '',
      lang: languageCode,
      description: series.description ?? undefined,
      status: 3,
    };
  }

  private parseMangaUrl(mangaUrl: string): { slug: string; lang: string } {
    const segments = new URL(mangaUrl, this.baseUrl).pathname.split('/').filter(Boolean);
    return {
      slug: segments[0] || SLUG,
      lang: segments[1] || 'en',
    };
  }

  private async allMangas(): Promise<Manga[]> {
    const [seriesRes, chaptersRes] = await Promise.all([
      this.get('/api/series', { headers: this.apiHeaders }),
      this.get(`/api/series/${SLUG}/chapters`, { headers: this.apiHeaders }),
    ]);
    const seriesList = seriesRes.data as SeriesDto[];
    const series = seriesList.find(item => item.slug === SLUG);
    if (!series) return [];
    const chapters = chaptersRes.data as ChapterEntryDto[];
    return [...new Set(chapters.map(entry => entry.languageCode))]
      .sort((a, b) => {
        const ai = LANG_ORDER.indexOf(a);
        const bi = LANG_ORDER.indexOf(b);
        return (ai < 0 ? Number.MAX_SAFE_INTEGER : ai) - (bi < 0 ? Number.MAX_SAFE_INTEGER : bi);
      })
      .map(languageCode => this.toManga(series, languageCode));
  }

  override async getPopular(_page = 1): Promise<SearchResult> {
    return { mangas: await this.allMangas(), hasNextPage: false };
  }

  override async getLatest(page = 1): Promise<SearchResult> {
    return this.getPopular(page);
  }

  override async getSearch(query: string, _page = 1): Promise<SearchResult> {
    const needle = query.trim().toLowerCase();
    const mangas = await this.allMangas();
    return {
      mangas: needle ? mangas.filter(manga => manga.title.toLowerCase().includes(needle)) : mangas,
      hasNextPage: false,
    };
  }

  override async getMangaDetails(mangaUrl: string): Promise<Partial<Manga>> {
    const { slug, lang } = this.parseMangaUrl(mangaUrl);
    const res = await this.get(`/api/series/${encodeURIComponent(slug)}`, {
      headers: this.apiHeaders,
    });
    return this.toManga(res.data as SeriesDto, lang);
  }

  override async getChapterList(mangaUrl: string): Promise<Chapter[]> {
    const { slug, lang } = this.parseMangaUrl(mangaUrl);
    const res = await this.get(`/api/series/${encodeURIComponent(slug)}/chapters`, {
      headers: this.apiHeaders,
    });
    const entries = (res.data as ChapterEntryDto[])
      .filter(entry => entry.languageCode === lang && entry.available)
      .sort((a, b) => {
        const an = Number(a.chapterNumber);
        const bn = Number(b.chapterNumber);
        return (Number.isFinite(bn) ? bn : Number.NEGATIVE_INFINITY) -
          (Number.isFinite(an) ? an : Number.NEGATIVE_INFINITY);
      });
    return entries.map(entry => {
      const number = Number(entry.chapterNumber);
      const date = Date.parse(entry.availableAt || entry.uploadedAt || '');
      return {
        name: `Chapter ${entry.chapterNumber}`,
        url: `${entry.chapterNumber}/${entry.languageCode}`,
        chapterNumber: Number.isFinite(number) ? number : undefined,
        dateUpload: Number.isFinite(date) ? date : undefined,
      };
    });
  }

  override async getPageList(chapterUrl: string): Promise<Page[]> {
    const res = await this.get(`/api/series/${SLUG}/chapters/${chapterUrl}`, {
      headers: this.apiHeaders,
      validateStatus: () => true,
    });
    if (res.status === 403) return [];
    if (res.status < 200 || res.status >= 300) {
      throw new Error(`Kodoku Studio: HTTP ${res.status} on chapter endpoint`);
    }
    const detail = res.data as ChapterDetailDto;
    return (detail.images ?? [])
      .slice()
      .sort((a, b) => (a.sequence ?? 0) - (b.sequence ?? 0))
      .map((image, index) => ({ index, imageUrl: image.url }));
  }
}
