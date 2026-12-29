import { BaseScraper } from '../../../engine/base';
import type { Manga, Chapter, Page, SearchResult } from '../../../engine/types';

const SEARCH_PATH = '/search/?search=';
const MANGA_TITLE = 'Patch Friday';
const MANGA_THUMBNAIL = 'https://patchfriday.com/patches/68.png';

interface StripDto {
  id: number;
  title: string;
}

export class PatchfridayScraper extends BaseScraper {
  readonly name = 'Patch Friday';
  readonly baseUrl = 'https://patchfriday.com';
  readonly lang = 'en';

  private createManga(): Manga {
    return {
      title: MANGA_TITLE,
      url: '/',
      thumbnailUrl: MANGA_THUMBNAIL,
      lang: this.lang,
      author: 'Patch Friday',
      artist: 'Patch Friday',
      description: 'The IT security webcomic',
      status: 1,
    };
  }

  private parseStrips(html: string): StripDto[] {
    const $ = this.$(html);
    const strips: StripDto[] = [];
    const seen = new Set<number>();
    $('#gallery_item a[href]').each((_index, element) => {
      const $link = $(element);
      const match = ($link.attr('href') ?? '').match(/^\/(\d+)\/$/);
      if (!match) return;
      const id = Number(match[1]);
      if (!Number.isFinite(id) || seen.has(id)) return;
      seen.add(id);
      strips.push({ id, title: $link.text().trim() });
    });
    return strips;
  }

  override async getPopular(): Promise<SearchResult> {
    return { mangas: [this.createManga()], hasNextPage: false };
  }

  override async getSearch(query = ''): Promise<SearchResult> {
    const trimmed = query.trim().toLowerCase();
    if (
      !trimmed ||
      /^https?:\/\//i.test(trimmed) ||
      trimmed.includes('patch') ||
      trimmed.includes('friday')
    ) {
      return { mangas: [this.createManga()], hasNextPage: false };
    }
    return { mangas: [], hasNextPage: false };
  }

  override async getMangaDetails(): Promise<Partial<Manga>> {
    return this.createManga();
  }

  override async getChapterList(): Promise<Chapter[]> {
    const first = await this.get(SEARCH_PATH);
    const firstPage = this.parseStrips(String(first.data));
    if (!firstPage.length) return [];
    const strips = new Map<number, StripDto>();
    for (const strip of firstPage) strips.set(strip.id, strip);
    const maxId = Math.max(...firstPage.map(strip => strip.id));
    for (let offset = maxId - 10; offset > 0; offset -= 10) {
      const res = await this.get(`/search/?search=&id=${offset}`);
      for (const strip of this.parseStrips(String(res.data))) strips.set(strip.id, strip);
    }
    if (!strips.has(1)) {
      try {
        const res = await this.get('/1/');
        const $ = this.$(String(res.data));
        const image = $('#strip_image img').first();
        if (image.length) strips.set(1, { id: 1, title: 'The One' });
      } catch {
        return [...strips.values()]
          .sort((a, b) => b.id - a.id)
          .map(strip => this.toChapter(strip));
      }
    }
    return [...strips.values()]
      .sort((a, b) => b.id - a.id)
      .map(strip => this.toChapter(strip));
  }

  private toChapter(strip: StripDto): Chapter {
    return {
      name: `#${strip.id} - ${strip.title}`,
      url: this.absUrl(`/${strip.id}/`),
      chapterNumber: strip.id,
    };
  }

  override async getPageList(chapterUrl: string): Promise<Page[]> {
    const res = await this.get(chapterUrl);
    const $ = this.$(String(res.data));
    const image = $('#strip_image img').first();
    const src = image.attr('src')?.trim();
    if (!src) return [];
    return [{ index: 0, imageUrl: this.absUrl(src) }];
  }
}
