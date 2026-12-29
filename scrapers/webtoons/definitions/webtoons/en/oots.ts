import { BaseScraper } from '../../../engine/base';
import type { Manga, Chapter, Page, SearchResult } from '../../../engine/types';

const ARCHIVE_PATH = '/comics/oots.html';
const OOTS_TITLE = 'The Order Of The Stick';
const OOTS_THUMBNAIL = 'https://i.giantitp.com/redesign/Icon_Comics_OOTS.gif';

export class OotsScraper extends BaseScraper {
  readonly name = 'The Order Of The Stick (OOTS)';
  readonly baseUrl = 'https://www.giantitp.com';
  readonly lang = 'en';

  private createManga(): Manga {
    return {
      title: OOTS_TITLE,
      url: ARCHIVE_PATH,
      thumbnailUrl: OOTS_THUMBNAIL,
      lang: this.lang,
      author: 'Rich Burlew',
      artist: 'Rich Burlew',
      description: 'Having fun with games.',
      status: 1,
    };
  }

  override async getPopular(): Promise<SearchResult> {
    return { mangas: [this.createManga()], hasNextPage: false };
  }

  override async getSearch(query = ''): Promise<SearchResult> {
    const trimmed = query.trim();
    const isUrl = /^https?:\/\//i.test(trimmed);
    if (isUrl || trimmed.toLowerCase().includes('order of the stick')) {
      return { mangas: [this.createManga()], hasNextPage: false };
    }
    return { mangas: [], hasNextPage: false };
  }

  override async getMangaDetails(): Promise<Partial<Manga>> {
    return this.createManga();
  }

  override async getChapterList(): Promise<Chapter[]> {
    const res = await this.get(ARCHIVE_PATH);
    const $ = this.$(String(res.data));
    const chapters: Chapter[] = [];
    const seen = new Set<string>();
    $('p.ComicList a').each((_index, element) => {
      const $link = $(element);
      const href = $link.attr('href')?.trim() ?? '';
      if (!href || seen.has(href)) return;
      const match = href.match(/oots(\d+)\.html/i);
      if (!match) return;
      seen.add(href);
      chapters.push({
        name: $link.text().trim(),
        url: this.absUrl(href),
        chapterNumber: Number(match[1]),
      });
    });
    return chapters.reverse();
  }

  override async getPageList(chapterUrl: string): Promise<Page[]> {
    const res = await this.get(chapterUrl);
    const $ = this.$(String(res.data));
    const image = $('td[align="center"] > img').first();
    const src = image.attr('src')?.trim();
    if (!src) return [];
    return [{ index: 0, imageUrl: this.absUrl(src) }];
  }
}
