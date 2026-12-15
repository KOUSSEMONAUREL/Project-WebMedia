import type { Cheerio, CheerioAPI } from 'cheerio';
import { BaseScraper } from '../../../engine/base';
import { extractNextJsHtml, isJsonObject } from '../../../engine/nextjs';
import type { Json } from '../../../engine/nextjs';
import type { Chapter, Manga, Page, SearchResult } from '../../../engine/types';

interface CoserDto {
  name?: string;
  nameEnglish?: string;
}

interface CharacterDto {
  character?: string;
  characterEnglish?: string;
  parody?: { parody?: string; parodyEnglish?: string } | null;
}

interface CosplayDto {
  createdAt?: string;
  cover?: string;
  images?: string[];
  charactersAndCosers?: Array<{ coser?: CoserDto; character?: CharacterDto }>;
}

interface AlbumDto {
  createdAt?: string;
  cover?: string;
  images?: string[];
  title?: string;
  titleEnglish?: string;
  serie?: { serie?: string; serieEnglish?: string } | null;
  models?: Array<{ model?: { name?: string; nameEnglish?: string } }>;
}

const IMAGE_CDN = 'https://static.galleryepic.xyz/image';

export class GalleryEpicScraper extends BaseScraper {
  readonly name = 'Gallery Epic';
  readonly baseUrl = 'https://galleryepic.com';
  readonly lang: string = 'en';

  private ownText(element: Cheerio<any>): string {
    return element.clone().children().remove().end().text().trim();
  }

  private hasNextPage($: CheerioAPI, page: number): boolean {
    let found = false;
    $('a[data-slot="pagination-link"]').each((_, node) => {
      const href = $(node).attr('href');
      if (!href) return;
      const number = Number(new URL(this.absUrl(href)).pathname.replace(/\/+$/, '').split('/').pop());
      if (Number.isFinite(number) && number > page) found = true;
    });
    return found;
  }

  private async cosplayPage(page: number, path?: string): Promise<SearchResult> {
    const response = await this.get(`${this.baseUrl}${path ?? `/${this.lang}/cosplays/${page}`}`);
    const $ = this.$(String(response.data));
    const mangas: Manga[] = [];
    $(`a[href^="/${this.lang}/cosplay/"]`).each((_, node) => {
      const anchor = $(node);
      const cover = anchor.find('img').first();
      if (cover.length === 0) return;
      const href = anchor.attr('href');
      if (!href) return;
      const title = (cover.attr('alt') ?? '').trim();
      if (!title) return;
      mangas.push({
        title,
        url: this.absUrl(href),
        thumbnailUrl: this.absUrl(cover.attr('src') ?? ''),
        lang: this.lang,
      });
    });
    return { mangas, hasNextPage: this.hasNextPage($, page) };
  }

  private async coserPage(query: string, page: number): Promise<SearchResult> {
    const url = new URL(`${this.baseUrl}/${this.lang}/cosers/1`);
    url.searchParams.set('coserName', query);
    const response = await this.get(url.toString());
    const $ = this.$(String(response.data));
    const cards = $(`a[href^="/${this.lang}/coser/"]`);
    let match: Cheerio<any> | null = null;
    cards.each((_, node) => {
      if (match) return;
      const anchor = $(node);
      const heading = anchor.find('h3').first();
      if (heading.length > 0 && this.ownText(heading) === query) match = anchor;
    });
    if (!match) {
      if (cards.length === 0) return { mangas: [], hasNextPage: false };
      match = cards.first();
    }
    const href = (match as Cheerio<any> | null)?.attr('href');
    if (!href) return { mangas: [], hasNextPage: false };
    const pathname = new URL(this.absUrl(href)).pathname.replace(/\/+$/, '');
    const path = pathname.slice(0, pathname.lastIndexOf('/'));
    return this.cosplayPage(page, `${path}/${page}`);
  }

  async getPopular(page = 1): Promise<SearchResult> {
    return this.cosplayPage(page);
  }

  async getLatest(page = 1): Promise<SearchResult> {
    return this.cosplayPage(page);
  }

  async getSearch(query: string, page = 1): Promise<SearchResult> {
    const keyword = query.trim();
    if (keyword) return this.coserPage(keyword, page);
    return this.cosplayPage(page);
  }

  private galleryDto(html: string): CosplayDto | AlbumDto | null {
    const result = extractNextJsHtml(html, (value: Json): boolean => isJsonObject(value) && 'images' in value);
    return (result as CosplayDto | AlbumDto | null) ?? null;
  }

  private isCosplayDto(dto: CosplayDto | AlbumDto): dto is CosplayDto {
    return Array.isArray((dto as CosplayDto).charactersAndCosers);
  }

  private parseDate(value: string | undefined): number {
    if (!value) return 0;
    const parsed = new Date(value).getTime();
    return Number.isFinite(parsed) ? parsed : 0;
  }

  private cosplayDetails(dto: CosplayDto): Partial<Manga> {
    const link = dto.charactersAndCosers?.[0];
    if (!link) return {};
    const coser = (this.lang === 'zh' ? link.coser?.name : link.coser?.nameEnglish)?.trim() ?? '';
    const character = (this.lang === 'zh' ? link.character?.character : link.character?.characterEnglish)?.trim() ?? '';
    const parodyRaw = link.character?.parody;
    const parody = (this.lang === 'zh' ? parodyRaw?.parody : parodyRaw?.parodyEnglish)?.trim() ?? '';
    const title = `${coser} – ${character} Cosplay${parody ? ` (${parody})` : ''}`;
    const cover = dto.cover && dto.cover !== '-' ? dto.cover : dto.images?.[0] ?? '';
    const parts = [
      `Cosplayer: ${coser}`,
      `Character: ${character}`,
      `Published: ${(dto.createdAt ?? '').split('T')[0]}`,
    ];
    return {
      title,
      thumbnailUrl: cover ? `${IMAGE_CDN}/${cover}` : '',
      author: coser,
      genre: [parody, character].filter(Boolean).join(', ') || undefined,
      status: 0,
      description: parts.join('\n\n'),
    };
  }

  private albumDetails(dto: AlbumDto): Partial<Manga> {
    const title = (this.lang === 'zh' ? dto.title : dto.titleEnglish)?.trim() ?? '';
    if (!title) return {};
    const models = (dto.models ?? [])
      .map(item => (this.lang === 'zh' ? item.model?.name : item.model?.nameEnglish)?.trim() ?? '')
      .filter(name => name && name !== '-');
    const seriesRaw = dto.serie;
    const series = (this.lang === 'zh' ? seriesRaw?.serie : seriesRaw?.serieEnglish)?.trim() ?? '';
    const cover = dto.cover && dto.cover !== '-' ? dto.cover : dto.images?.[0] ?? '';
    const parts: string[] = [];
    if (models.length > 0) parts.push(`Model: ${models.join(', ')}`);
    if (series && series !== '-') parts.push(`Series: ${series}`);
    parts.push(`Published: ${(dto.createdAt ?? '').split('T')[0]}`);
    return {
      title,
      thumbnailUrl: cover ? `${IMAGE_CDN}/${cover}` : '',
      author: models.join(', ') || undefined,
      genre: series && series !== '-' ? series : undefined,
      status: 0,
      description: parts.join('\n\n'),
    };
  }

  private async fetchDto(url: string): Promise<{ dto: CosplayDto | AlbumDto; html: string } | null> {
    const response = await this.get(url);
    const html = String(response.data);
    const dto = this.galleryDto(html);
    if (!dto) return null;
    return { dto, html };
  }

  async getMangaDetails(mangaUrl: string): Promise<Partial<Manga>> {
    const url = this.absUrl(mangaUrl);
    const fetched = await this.fetchDto(url);
    if (!fetched) return {};
    return url.includes('/cosplay/') && this.isCosplayDto(fetched.dto)
      ? this.cosplayDetails(fetched.dto)
      : this.albumDetails(fetched.dto as AlbumDto);
  }

  async getChapterList(mangaUrl: string): Promise<Chapter[]> {
    const url = this.absUrl(mangaUrl);
    const fetched = await this.fetchDto(url);
    if (!fetched) return [];
    return [
      {
        name: 'Chapter',
        url,
        chapterNumber: 1,
        dateUpload: this.parseDate(fetched.dto.createdAt),
      },
    ];
  }

  async getPageList(chapterUrl: string): Promise<Page[]> {
    const fetched = await this.fetchDto(this.absUrl(chapterUrl));
    if (!fetched) return [];
    return (fetched.dto.images ?? []).map((uuid, index) => ({
      index,
      imageUrl: `${IMAGE_CDN}/${uuid}`,
    }));
  }
}

export default GalleryEpicScraper;
