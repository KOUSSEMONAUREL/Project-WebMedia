import { MadaraScraper } from '../../../engine/madara';
import type { Chapter } from '../../../engine/types';

export class GedecomixScraper extends MadaraScraper {
  constructor() { super('GEDEComix', 'https://gedecomix.com', 'en'); }

  protected override readonly mangaSubString = 'porncomic';
  protected override readonly useLoadMoreRequest = 'Always';
  protected override readonly popularMangaUrlSelector = 'div.post-title a:not(:empty)';
  protected override readonly mangaDetailsSelectorTitle = '.mc-hero__title';
  protected override readonly mangaDetailsSelectorAuthor = ".mc-terms a[href*='/comics-author/']";
  protected override readonly mangaDetailsSelectorArtist = ".mc-terms a[href*='/comics-artist/']";
  protected override readonly mangaDetailsSelectorStatus = '.mc-hero__chips .mc-tag--status';
  protected override readonly mangaDetailsSelectorDescription = '.mc-summary__text';
  protected override readonly mangaDetailsSelectorThumbnail = '.mc-hero__cover img';
  protected override readonly mangaDetailsSelectorGenre = ".mc-terms a[href*='/comics-genre/']";
  protected override readonly mangaDetailsSelectorTag = ".mc-terms a[href*='/comics-tag/']";
  protected override readonly altNameSelector = '.mc-hero__alt';
  protected override readonly chapterDateSelectorStr = 'span.chapter-release-date .timediff';
  protected override readonly pageListParseSelector = '.mc-rpage';

  async getChapterList(mangaUrl: string): Promise<Chapter[]> {
    const res = await this.post(
      `${mangaUrl.replace(/\/$/, '')}/ajax/chapters/`,
      null,
      { headers: { 'X-Requested-With': 'XMLHttpRequest' } },
    );
    const $ = this.$(String(res.data));
    const chapters = $(this.chapterListSelectorStr)
      .toArray()
      .map((el) => this.chapterFromElement($(el)));
    const names = new Set(chapters.map((chapter) => chapter.name));
    for (const chapter of chapters) {
      if (names.has(`${chapter.name} 2`)) chapter.chapterNumber = 1;
    }
    return chapters;
  }
}
