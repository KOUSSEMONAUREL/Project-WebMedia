import { BaseScraper } from '../../../engine/base';
import type { Chapter, Manga, MangaStatus, Page, SearchResult } from '../../../engine/types';

type CatalogueEntry = [
  number,
  string,
  string,
  string,
  string,
  number,
  number[],
  number,
  number,
  number,
  number,
  number,
  number,
  string,
];

interface CatalogueDto {
  base?: string;
  types: string[];
  genres: Array<[string, string, ...unknown[]]>;
  s: CatalogueEntry[];
}

interface GenreDto {
  nom: string;
  slug: string;
}

interface ChapterDto {
  nom: string;
  ext?: string;
  slug: string;
  date: number;
  vig?: string;
}

interface SeriesDto {
  t: string;
  slug?: string;
  couv: string;
  type: string;
  genres?: GenreDto[];
  auteurs?: string[];
  artistes?: string[];
  statut?: string;
  note?: number;
  annee?: string;
  synopsis?: string;
  autres?: string;
  chapitres?: ChapterDto[];
}

interface SeriesResponseDto {
  s: SeriesDto;
}

interface ReaderDto {
  pages?: Array<{ u: string }>;
}

const PAGE_SIZE = 36;
const WEB_NOVEL = 'webnovel';
const OLD_PATHS = new Set(['manga', 'oeuvre', 'catalogues']);
const XHR_HEADERS = { Accept: 'application/json', 'X-Requested-With': 'XMLHttpRequest' };

function toSearchKey(value: string): string {
  return value
    .toLowerCase()
    .normalize('NFD')
    .replace(/\p{Mn}+/gu, '')
    .replace(/[’']/g, ' ');
}

function mapStatus(status: string | undefined): MangaStatus {
  switch (status) {
    case 'on-going':
      return 1;
    case 'end':
    case 'completed':
      return 0;
    case 'canceled':
      return 2;
    case 'on-hold':
      return 3;
    default:
      return undefined;
  }
}

function capitalize(value: string): string {
  return value ? value.charAt(0).toUpperCase() + value.slice(1) : value;
}

function pathSegments(input: string): string[] {
  let path = input;
  if (/^https?:\/\//i.test(input)) {
    try {
      path = new URL(input).pathname;
    } catch {
      path = input;
    }
  }
  return path
    .split('?')[0]
    .split('#')[0]
    .split('/')
    .filter((segment) => segment.length > 0 && !OLD_PATHS.has(segment));
}

export class MangasOriginesFrScraper extends BaseScraper {
  readonly name = 'Mangas Kaï';
  readonly baseUrl = 'https://mangaskai.com';
  readonly lang = 'fr';

  private resolveUrl(pathOrUrl: string, base?: string): string {
    if (!pathOrUrl) return '';
    if (/^https?:\/\//i.test(pathOrUrl)) return pathOrUrl;
    if (pathOrUrl.startsWith('//')) return `https:${pathOrUrl}`;
    try {
      return new URL(pathOrUrl, base ?? `${this.baseUrl}/`).toString();
    } catch {
      return this.absUrl(pathOrUrl);
    }
  }

  private async getCatalogue(): Promise<CatalogueDto> {
    const response = await this.get(`${this.baseUrl}/wp/oeuvres`, { headers: XHR_HEADERS });
    return response.data as CatalogueDto;
  }

  private comicEntries(catalogue: CatalogueDto): CatalogueEntry[] {
    return (catalogue.s ?? []).filter((entry) => catalogue.types?.[entry[5]] !== WEB_NOVEL);
  }

  private entryToManga(entry: CatalogueEntry, catalogue: CatalogueDto): Manga {
    const genreNames = (entry[6] ?? [])
      .map((index) => catalogue.genres?.[index]?.[0])
      .filter((name): name is string => Boolean(name));
    const type = catalogue.types?.[entry[5]];
    if (type) genreNames.push(capitalize(type));
    return {
      title: entry[1],
      url: entry[2],
      thumbnailUrl: this.resolveUrl(entry[3], catalogue.base),
      lang: this.lang,
      status: entry[10] === 1 ? 0 : 1,
      genre: genreNames.length > 0 ? Array.from(new Set(genreNames)).join(', ') : undefined,
    };
  }

  private cataloguePage(
    catalogue: CatalogueDto,
    page: number,
    sort: string,
    entries: CatalogueEntry[],
  ): SearchResult {
    const sorted = entries.slice().sort((a, b) => {
      switch (sort) {
        case 'populaire':
          return (b[7] - a[7]) || (b[8] - a[8]);
        case 'notes':
          return (b[9] - a[9]) || (b[8] - a[8]);
        case 'az':
          return a[1].localeCompare(b[1], 'fr', { sensitivity: 'base' });
        default:
          return b[12] - a[12];
      }
    });
    const start = (Math.max(page, 1) - 1) * PAGE_SIZE;
    return {
      mangas: sorted.slice(start, start + PAGE_SIZE).map((entry) => this.entryToManga(entry, catalogue)),
      hasNextPage: sorted.length > page * PAGE_SIZE,
    };
  }

  async getPopular(page = 1): Promise<SearchResult> {
    const catalogue = await this.getCatalogue();
    return this.cataloguePage(catalogue, page, 'populaire', this.comicEntries(catalogue));
  }

  async getLatest(page = 1): Promise<SearchResult> {
    const catalogue = await this.getCatalogue();
    return this.cataloguePage(catalogue, page, 'recents', this.comicEntries(catalogue));
  }

  async getSearch(query: string, page = 1): Promise<SearchResult> {
    const catalogue = await this.getCatalogue();
    const words = toSearchKey(query).split(/\s+/).filter(Boolean);
    const entries = this.comicEntries(catalogue).filter((entry) => {
      const key = toSearchKey(`${entry[1]} ${entry[13] ?? ''}`);
      return words.every((word) => key.includes(word));
    });
    return this.cataloguePage(catalogue, page, 'recents', entries);
  }

  private slugFromMangaUrl(mangaUrl: string): string {
    return pathSegments(mangaUrl)[0] ?? '';
  }

  private async getSeries(slug: string): Promise<SeriesDto> {
    const response = await this.get(`${this.baseUrl}/wp/fiche/${slug}`, { headers: XHR_HEADERS });
    const data = response.data as SeriesResponseDto;
    return data.s;
  }

  private seriesToManga(series: SeriesDto, slug: string): Partial<Manga> {
    const descriptionParts: string[] = [];
    if (typeof series.note === 'number' && series.note > 0) descriptionParts.push(`Note : ${series.note}/5`);
    if (series.annee?.trim()) descriptionParts.push(`Année : ${series.annee.trim()}`);
    if (series.synopsis?.trim()) descriptionParts.push(series.synopsis.replace(/\r\n/g, '\n').trim());
    const altTitles = (series.autres ?? '')
      .split(/[|;]/)
      .map((title) => title.trim())
      .filter(Boolean);
    if (altTitles.length > 0) descriptionParts.push(`Autres titres : ${altTitles.join(', ')}`);
    const genreNames = (series.genres ?? []).map((genre) => genre.nom).filter(Boolean);
    if (series.type?.trim()) genreNames.push(capitalize(series.type.trim()));
    return {
      title: series.t,
      url: slug,
      thumbnailUrl: this.resolveUrl(series.couv),
      lang: this.lang,
      author: (series.auteurs ?? []).filter(Boolean).join(', ') || undefined,
      artist: (series.artistes ?? []).filter(Boolean).join(', ') || undefined,
      status: mapStatus(series.statut),
      description: descriptionParts.join('\n\n') || undefined,
      genre: Array.from(new Set(genreNames)).join(', ') || undefined,
    };
  }

  async getMangaDetails(mangaUrl: string): Promise<Partial<Manga>> {
    const slug = this.slugFromMangaUrl(mangaUrl);
    const series = await this.getSeries(slug);
    return this.seriesToManga(series, slug);
  }

  async getChapterList(mangaUrl: string): Promise<Chapter[]> {
    const slug = this.slugFromMangaUrl(mangaUrl);
    const series = await this.getSeries(slug);
    return (series.chapitres ?? []).map((chapter) => {
      const subtitle = chapter.ext?.trim();
      return {
        name: subtitle ? `${chapter.nom} - ${subtitle}` : chapter.nom,
        url: `${slug}/${chapter.slug}`,
        dateUpload: chapter.date ? chapter.date * 1000 : undefined,
      };
    });
  }

  async getPageList(chapterUrl: string): Promise<Page[]> {
    const target = pathSegments(chapterUrl).slice(0, 2).join('/');
    const response = await this.get(`${this.baseUrl}/wp/chapitre/${target}`, { headers: XHR_HEADERS });
    const data = response.data as ReaderDto;
    return (data.pages ?? [])
      .filter((page) => page && typeof page.u === 'string' && page.u.length > 0)
      .map((page, index) => ({ imageUrl: this.resolveUrl(page.u), index }));
  }
}

export default MangasOriginesFrScraper;
