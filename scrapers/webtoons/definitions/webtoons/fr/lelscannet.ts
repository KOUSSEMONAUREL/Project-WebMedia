import { BaseScraper } from '../../../engine/base';
import type { Chapter, Manga, Page, SearchResult } from '../../../engine/types';

interface CatalogueDto {
  mangas: MangaDto[];
}

interface MangaDto {
  url: string;
  name: string;
  cover?: string | null;
  date?: number;
}

interface ReaderDto {
  pages: PageDto[];
}

interface PageDto {
  src: string;
}

export class LelscanNetScraper extends BaseScraper {
  readonly name = 'Lelscan.Net';
  readonly baseUrl = 'https://lelscan.net';
  readonly lang = 'fr';

  private async getCatalogue(): Promise<MangaDto[]> {
    const res = await this.get('/api/mangas.php', {
      headers: { Accept: 'application/json, text/plain, */*' },
    });
    return (res.data as CatalogueDto).mangas ?? [];
  }

  private toManga(dto: MangaDto): Manga {
    const path = dto.url.startsWith('/') ? dto.url : `/${dto.url}`;
    return {
      title: dto.name,
      url: this.absUrl(path.endsWith('/') ? path : `${path}/`),
      thumbnailUrl: dto.cover ? this.absUrl(dto.cover) : '',
      lang: this.lang,
    };
  }

  async getPopular(page = 1): Promise<SearchResult> {
    if (page > 1) return { mangas: [], hasNextPage: false };
    const catalogue = await this.getCatalogue();
    return { mangas: catalogue.map(dto => this.toManga(dto)), hasNextPage: false };
  }

  async getLatest(page = 1): Promise<SearchResult> {
    if (page > 1) return { mangas: [], hasNextPage: false };
    const catalogue = await this.getCatalogue();
    const sorted = [...catalogue].sort((a, b) => (b.date ?? 0) - (a.date ?? 0));
    return { mangas: sorted.map(dto => this.toManga(dto)), hasNextPage: false };
  }

  async getSearch(query: string, page = 1): Promise<SearchResult> {
    if (page > 1) return { mangas: [], hasNextPage: false };
    const term = query.trim().toLowerCase();
    const catalogue = await this.getCatalogue();
    return {
      mangas: catalogue
        .filter(dto => !term || dto.name.toLowerCase().includes(term))
        .map(dto => this.toManga(dto)),
      hasNextPage: false,
    };
  }

  async getMangaDetails(mangaUrl: string): Promise<Partial<Manga>> {
    const url = this.absUrl(mangaUrl);
    const res = await this.get(url);
    const $ = this.$(res.data);
    return {
      title: $('h1').first().text().trim(),
      url,
      thumbnailUrl: this.absUrl($('.hero-cover img').first().attr('src') ?? ''),
      lang: this.lang,
    };
  }

  async getChapterList(mangaUrl: string): Promise<Chapter[]> {
    const res = await this.get(this.absUrl(mangaUrl));
    const $ = this.$(res.data);
    const chapters: Chapter[] = [];
    $('li.chap').each((_index, element) => {
      const $chapter = $(element);
      const href = $chapter.find('a').first().attr('href');
      const name = $chapter.find('.chap-num').first().text().trim();
      if (!href || !name) return;
      const number = Number.parseFloat($chapter.attr('data-c') ?? '');
      const datetime = $chapter.find('time').first().attr('datetime');
      const parsedDate = datetime ? Date.parse(`${datetime}T00:00:00Z`) : Number.NaN;
      chapters.push({
        name,
        url: this.absUrl(href),
        chapterNumber: Number.isFinite(number) ? number : undefined,
        dateUpload: Number.isFinite(parsedDate) ? parsedDate : undefined,
      });
    });
    return chapters;
  }

  async getPageList(chapterUrl: string): Promise<Page[]> {
    const url = this.absUrl(chapterUrl);
    const res = await this.get(url);
    const $ = this.$(res.data);
    const raw = $('script#reader-data').first().html();
    if (!raw) return [];
    const reader = JSON.parse(raw) as ReaderDto;
    return (reader.pages ?? []).map((page, index) => ({
      index,
      imageUrl: this.absUrl(page.src),
    }));
  }
}
