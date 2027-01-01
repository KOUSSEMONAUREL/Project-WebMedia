import { BaseScraper } from '../../../engine/base';
import { extractNextJsHtml, isJsonObject } from '../../../engine/nextjs';
import type { Chapter, Manga, Page, SearchResult } from '../../../engine/types';

interface SeriesDto {
  title: string;
  slug: string;
  poster_url: string;
  author_list: string;
  date: string;
  year: number;
}

interface CatalogueDto {
  series: SeriesDto[];
}

interface PreviewDto {
  label: string;
  volume_id: number | null;
}

interface SeriesDetailsDto extends SeriesDto {
  synopsis: string;
  scenariste: string;
  dessinateur: string;
  collection: string;
  status: number;
  volumes_fr: number;
  volumes_jp: number;
  previews: PreviewDto[];
}

interface SeriesPageDto {
  serie: SeriesDetailsDto;
}

interface ImageDto {
  image: string;
}

interface ReaderDto {
  images: ImageDto[];
}

const API_URL = 'https://api.ki-oon.com';

export class KiOonScraper extends BaseScraper {
  readonly name = 'Ki-oon';
  readonly baseUrl = 'https://ki-oon.com';
  readonly lang = 'fr';

  private async getCatalogue(): Promise<SeriesDto[]> {
    const res = await this.get(`${API_URL}/catalogue/`, {
      headers: {
        Accept: 'application/json',
        'X-Requested-With': 'XMLHttpRequest',
      },
    });
    const data = res.data as CatalogueDto;
    return Array.isArray(data?.series) ? data.series : [];
  }

  private async getSeries(slug: string): Promise<SeriesDetailsDto | undefined> {
    if (!slug) return undefined;
    const res = await this.get(`/series/${slug}`);
    const payload = extractNextJsHtml(String(res.data), (value) =>
      isJsonObject(value) && isJsonObject(value.serie),
    );
    if (!payload || !isJsonObject(payload) || !isJsonObject(payload.serie)) return undefined;
    return payload.serie as unknown as SeriesDetailsDto;
  }

  private slugFromUrl(value: string): string {
    let pathname = value;
    if (value.startsWith('http')) {
      try {
        pathname = new URL(value).pathname;
      } catch {
        return '';
      }
    }
    const segments = pathname.split(/[?#]/)[0].split('/').filter(Boolean);
    if (segments[0] === 'series' || segments[0] === 'lecture-en-ligne') {
      return segments[1] ?? '';
    }
    return segments[segments.length - 1] ?? '';
  }

  private toManga(series: SeriesDto): Manga {
    return {
      title: series.title,
      url: `/series/${series.slug}`,
      thumbnailUrl: series.poster_url,
      lang: this.lang,
    };
  }

  override async getPopular(_page = 1): Promise<SearchResult> {
    const series = await this.getCatalogue();
    return { mangas: series.map((item) => this.toManga(item)), hasNextPage: false };
  }

  override async getLatest(_page = 1): Promise<SearchResult> {
    const series = (await this.getCatalogue()).slice().sort((a, b) =>
      (b.date ?? '').localeCompare(a.date ?? ''),
    );
    return { mangas: series.map((item) => this.toManga(item)), hasNextPage: false };
  }

  override async getSearch(query: string, _page = 1): Promise<SearchResult> {
    const needle = query.trim().toLowerCase();
    const series = (await this.getCatalogue()).filter((item) => {
      if (!needle) return true;
      return (
        item.title.toLowerCase().includes(needle) ||
        (item.author_list ?? '').toLowerCase().includes(needle)
      );
    });
    return { mangas: series.map((item) => this.toManga(item)), hasNextPage: false };
  }

  override async getMangaDetails(mangaUrl: string): Promise<Partial<Manga>> {
    const series = await this.getSeries(this.slugFromUrl(mangaUrl));
    if (!series) return { url: mangaUrl, lang: this.lang };
    const author = (series.scenariste ?? '').trim() || (series.author_list ?? '').trim();
    const artist = (series.dessinateur ?? '').trim() || (series.author_list ?? '').trim();
    const description = (series.synopsis ?? '').trim();
    return {
      title: series.title,
      url: `/series/${series.slug}`,
      thumbnailUrl: series.poster_url,
      author: author || undefined,
      artist: artist || undefined,
      description: description ? this.$(description).text().trim() : undefined,
      genre: (series.collection ?? '').trim() || undefined,
      status: series.status === 0 ? 1 : 0,
      lang: this.lang,
    };
  }

  override async getChapterList(mangaUrl: string): Promise<Chapter[]> {
    const slug = this.slugFromUrl(mangaUrl);
    const series = await this.getSeries(slug);
    if (!series) return [];
    return (series.previews ?? []).slice().reverse().map((preview) => {
      const query = preview.volume_id != null ? `?volume=${preview.volume_id}` : '';
      return {
        name: preview.volume_id == null ? 'Extrait' : `Extrait — ${preview.label}`,
        url: `/lecture-en-ligne/${slug}/chapitre/1${query}`,
      };
    });
  }

  override async getPageList(chapterUrl: string): Promise<Page[]> {
    const res = await this.get(chapterUrl);
    const payload = extractNextJsHtml(String(res.data), (value) =>
      isJsonObject(value) &&
      Array.isArray(value.images) &&
      value.images.every((image) => isJsonObject(image) && typeof image.image === 'string'),
    );
    if (!payload || !isJsonObject(payload) || !Array.isArray(payload.images)) return [];
    const reader = payload as unknown as ReaderDto;
    return reader.images
      .map((image, index) => ({ imageUrl: image.image, index }))
      .filter((page) => Boolean(page.imageUrl));
  }
}

export default KiOonScraper;
