import { BaseScraper } from '../../../engine/base';
import { extractNextJsHtml, isJsonObject, type Json } from '../../../engine/nextjs';
import type { Chapter, Manga, MangaStatus, Page, SearchResult } from '../../../engine/types';

interface SeriesEntryDto {
  slug: string;
  title: string;
  cover_url?: string;
  cover?: string;
  type?: string;
  status?: string;
  genres?: string[];
}

interface SeriesListDto {
  series?: SeriesEntryDto[];
  has_more?: boolean;
}

interface ImageDto {
  order: number;
  url: string;
}

interface NextChapterDto {
  number: number;
  title?: string;
  releaseDate?: string | null;
  type?: string;
  images: ImageDto[];
}

interface LatestEntryDto {
  slug: string;
  title: string;
  cover?: string;
  chapters?: NextChapterDto[];
  status?: string;
  genres?: string[];
}

interface ComicSeriesLd {
  name?: string;
  description?: string;
  image?: string;
  alternateName?: string[] | string;
  author?: { name?: string };
  illustrator?: { name?: string };
  genre?: string[] | string;
}

function isEntryLike(value: Json): value is Record<string, Json> & { slug: string; title: string; cover: string } {
  return isJsonObject(value)
    && typeof value.slug === 'string'
    && typeof value.title === 'string'
    && typeof value.cover === 'string';
}

function mapStatus(value: string | undefined): MangaStatus {
  switch (value?.toLowerCase()) {
    case 'en cours':
    case 'ongoing':
      return 1;
    case 'terminé':
    case 'termine':
    case 'completed':
      return 0;
    case 'en pause':
    case 'hiatus':
    case 'on hiatus':
      return 3;
    case 'annulé':
    case 'annule':
    case 'abandonné':
    case 'abandonne':
    case 'cancelled':
      return 2;
    default:
      return undefined;
  }
}

function toTypeLabel(value: string | undefined): string | undefined {
  switch (value?.toLowerCase()) {
    case 'webtoon':
    case 'manhwa':
      return 'Manhwa';
    case 'manhua':
      return 'Manhua';
    case 'manga':
      return 'Manga';
    default:
      return value;
  }
}

export class RimuScansScraper extends BaseScraper {
  readonly name = 'Rimu Scans';
  readonly baseUrl = 'https://rimucomics.com';
  readonly lang = 'fr';

  private seriesEntryToManga(entry: SeriesEntryDto): Manga {
    const cover = entry.cover_url ?? entry.cover ?? '';
    return {
      title: entry.title,
      url: `/manga/${entry.slug}`,
      thumbnailUrl: this.absUrl(cover),
      lang: this.lang,
      status: mapStatus(entry.status),
      genre: entry.genres?.join(', ') || undefined,
    };
  }

  private async fetchSeries(params: URLSearchParams): Promise<SearchResult> {
    const response = await this.get(`${this.baseUrl}/api/series?${params.toString()}`, {
      headers: { Accept: 'application/json' },
    });
    const data = response.data as SeriesListDto;
    const mangas = Array.isArray(data?.series)
      ? data.series.filter((entry) => entry && entry.slug && entry.title).map((entry) => this.seriesEntryToManga(entry))
      : [];
    return { mangas, hasNextPage: Boolean(data?.has_more) };
  }

  async getPopular(page = 1): Promise<SearchResult> {
    return this.fetchSeries(new URLSearchParams({ sort: 'popular', page: String(page) }));
  }

  async getLatest(page = 1): Promise<SearchResult> {
    if (page > 1) return { mangas: [], hasNextPage: false };
    const response = await this.get('/');
    const entries = extractNextJsHtml(String(response.data), (value: Json) =>
      Array.isArray(value)
      && value.length > 0
      && isEntryLike(value[0])
      && Array.isArray(value[0].chapters),
    ) as LatestEntryDto[] | null;
    if (!Array.isArray(entries)) return { mangas: [], hasNextPage: false };
    const lastRelease = (entry: LatestEntryDto): string => {
      let latest = '';
      for (const chapter of entry.chapters ?? []) {
        if (typeof chapter.releaseDate === 'string' && chapter.releaseDate > latest) latest = chapter.releaseDate;
      }
      return latest;
    };
    const mangas = entries
      .filter((entry) => entry && entry.slug && entry.title)
      .slice()
      .sort((a, b) => lastRelease(b).localeCompare(lastRelease(a)))
      .map((entry) => ({
        title: entry.title,
        url: `/manga/${entry.slug}`,
        thumbnailUrl: this.absUrl(entry.cover ?? ''),
        lang: this.lang,
        status: mapStatus(entry.status),
        genre: entry.genres?.join(', ') || undefined,
      }));
    return { mangas, hasNextPage: false };
  }

  async getSearch(query: string, page = 1): Promise<SearchResult> {
    const params = new URLSearchParams({ page: String(page) });
    if (query.trim()) params.set('search', query);
    else params.set('sort', 'popular');
    return this.fetchSeries(params);
  }

  private parseDetails(html: string, mangaUrl: string): Partial<Manga> {
    const $ = this.$(html);
    let data: ComicSeriesLd | undefined;
    $('script[type="application/ld+json"]').each((_, element) => {
      if (data) return false;
      const raw = $(element).html() ?? '';
      if (!raw.includes('"ComicSeries"')) return undefined;
      try {
        data = JSON.parse(raw) as ComicSeriesLd;
      } catch {
        data = undefined;
      }
      return false;
    });
    if (!data) return {};
    const ld = data;
    const badges = $('h1').first().prev().find('span').map((_, element) => $(element).text().trim()).get();
    const typeLabel = toTypeLabel(badges[0]);
    const statusLabel = badges[1];
    const altTitles = Array.isArray(ld.alternateName)
      ? ld.alternateName.filter((item) => item && item.trim())
      : (typeof ld.alternateName === 'string' && ld.alternateName.trim() ? [ld.alternateName] : []);
    const descriptionParts: string[] = [];
    if (ld.description?.trim()) descriptionParts.push(ld.description.trim());
    if (altTitles.length > 0) descriptionParts.push(`Titres alternatifs : ${altTitles.join(', ')}`);
    const ldGenres = Array.isArray(ld.genre) ? ld.genre : (typeof ld.genre === 'string' ? [ld.genre] : []);
    const genres = [typeLabel, ...ldGenres].filter((item): item is string => Boolean(item));
    return {
      title: ld.name ?? '',
      url: mangaUrl,
      thumbnailUrl: ld.image ? this.absUrl(ld.image) : '',
      lang: this.lang,
      author: ld.author?.name?.trim() || undefined,
      artist: ld.illustrator?.name?.trim() || undefined,
      status: mapStatus(statusLabel),
      genre: genres.join(', ') || undefined,
      description: descriptionParts.join('\n\n') || undefined,
    };
  }

  async getMangaDetails(mangaUrl: string): Promise<Partial<Manga>> {
    const response = await this.get(mangaUrl);
    return this.parseDetails(String(response.data), mangaUrl);
  }

  private collectChapters(html: string): NextChapterDto[] {
    const collected: NextChapterDto[] = [];
    extractNextJsHtml(html, (value: Json) => {
      if (isJsonObject(value) && typeof value.number === 'number' && typeof value.type === 'string') {
        const rawImages = Array.isArray(value.images) ? value.images : [];
        const images: ImageDto[] = [];
        for (const image of rawImages) {
          if (!isJsonObject(image)) continue;
          if (typeof image.order !== 'number' || typeof image.url !== 'string') continue;
          images.push({ order: image.order, url: image.url });
        }
        collected.push({
          number: value.number,
          title: typeof value.title === 'string' ? value.title : '',
          releaseDate: typeof value.releaseDate === 'string' ? value.releaseDate : undefined,
          type: value.type,
          images,
        });
      }
      return false;
    });
    return collected;
  }

  private slugFromUrl(url: string): string {
    const path = new URL(url, `${this.baseUrl}/`).pathname;
    const segments = path.split('/').filter(Boolean);
    return decodeURIComponent(segments[segments.length - 1] ?? '');
  }

  private chapterToResult(chapter: NextChapterDto, slug: string): Chapter {
    const numberString = String(chapter.number);
    const base = `Chapitre ${numberString}`;
    const cleanTitle = (chapter.title ?? '').trim();
    let name: string;
    if (!cleanTitle || cleanTitle === base) name = base;
    else if (/chapitre|chapter/i.test(cleanTitle)) name = cleanTitle;
    else name = `${base} : ${cleanTitle}`;
    if ((chapter.type ?? '').toUpperCase() === 'PREMIUM') name = `🔒 ${name}`;
    const parsedDate = chapter.releaseDate ? Date.parse(chapter.releaseDate) : NaN;
    return {
      name,
      url: `/read/${slug}/${numberString}`,
      chapterNumber: chapter.number,
      scanlator: 'Rimu Scans',
      dateUpload: Number.isNaN(parsedDate) ? undefined : parsedDate,
    };
  }

  async getChapterList(mangaUrl: string): Promise<Chapter[]> {
    const response = await this.get(mangaUrl);
    const slug = this.slugFromUrl(mangaUrl);
    const chapters = this.collectChapters(String(response.data));
    const seen = new Set<number>();
    const unique: NextChapterDto[] = [];
    for (const chapter of chapters) {
      if (seen.has(chapter.number)) continue;
      if ((chapter.type ?? '').toUpperCase() === 'PREMIUM') continue;
      seen.add(chapter.number);
      unique.push(chapter);
    }
    unique.sort((a, b) => b.number - a.number);
    return unique.map((chapter) => this.chapterToResult(chapter, slug));
  }

  async getPageList(chapterUrl: string): Promise<Page[]> {
    const path = new URL(chapterUrl, `${this.baseUrl}/`).pathname;
    const numberString = path.split('/').filter(Boolean).pop() ?? '';
    const chapterNumber = Number.parseFloat(numberString);
    if (Number.isNaN(chapterNumber)) throw new Error('Numéro de chapitre absent de la requête');
    const response = await this.get(chapterUrl);
    const chapters = this.collectChapters(String(response.data));
    const target = chapters.find((chapter) => chapter.number === chapterNumber && chapter.images.length > 0);
    if (!target) throw new Error('Aucune image trouvée pour ce chapitre');
    return target.images
      .slice()
      .sort((a, b) => a.order - b.order)
      .map((image, index) => ({ imageUrl: this.absUrl(image.url), index }));
  }
}

export default RimuScansScraper;
