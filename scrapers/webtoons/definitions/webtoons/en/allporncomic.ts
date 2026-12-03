import type { CheerioAPI } from 'cheerio';
import { MadaraScraper } from '../../../engine/madara';
import type { Chapter, Manga } from '../../../engine/types';

export class AllporncomicScraper extends MadaraScraper {
  protected override readonly mangaSubString = 'porncomic';
  protected override readonly popularMangaUrlSelector = '.mdr-cg-title a, div.post-title a';
  protected override readonly mangaDetailsSelectorTitle =
    'h1.mdr-ci-title, div.post-title h3, div.post-title h1, #manga-title > h1';
  protected override readonly mangaDetailsSelectorThumbnail = '.mdr-ci-cover img';
  protected override readonly mangaDetailsSelectorGenre = '.mdr-ci-details dt:contains(Genre) + dd a';
  protected override readonly mangaDetailsSelectorArtist = '.mdr-ci-details dt:contains(Artist) + dd a';
  protected override readonly mangaDetailsSelectorAuthor =
    '.mdr-ci-details dt:contains(Author) + dd a, div.author-content > a, div.manga-authors > a';

  constructor() { super('AllPornComic', 'https://allporncomic.com', 'en'); }

  protected override mangaDetailsParse($: CheerioAPI, mangaUrl: string): Partial<Manga> {
    const manga = super.mangaDetailsParse($, mangaUrl);
    const statusText = $('.mdr-ci-pill[class*=status-]').first().text().trim().toLowerCase();
    if (statusText.includes('ongoing') || statusText.includes('on-going')) manga.status = 1;
    else if (statusText.includes('completed')) manga.status = 0;
    else if (statusText.includes('dropped') || statusText.includes('cancelled') || statusText.includes('canceled')) manga.status = 2;
    else if (statusText.includes('paused') || statusText.includes('hiatus') || statusText.includes('on hold')) manga.status = 3;
    return manga;
  }

  protected override chapterFromElement($el: ReturnType<CheerioAPI>): Chapter {
    const chapter = super.chapterFromElement($el);
    const name = $el.find('.mdr-ct-name').first().text().trim();
    if (name) chapter.name = name;
    return chapter;
  }
}
