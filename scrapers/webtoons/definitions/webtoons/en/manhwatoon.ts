import { MadaraScraper } from '../../../engine/madara';
import type { Chapter } from '../../../engine/types';

/**
 * Transcompilation of keiyoushi `en/manhwatoon` (ManhwaToon.kt).
 *
 * Upstream rewrote the site on a new (non-WordPress) theme (2026-12):
 * `mangaSubString = "manhwa"`, `genreDirectory = "manhwa-genre"`, chapter
 * mode `MangaAjax` via `/manhwa/<slug>/ajax/chapters`. The live markup uses
 * `article.mt-card` cards (upstream still declares `article.ember-card`) with
 * `h3 a` links and `div.mt-pagination a.next`. Details:
 * `.mt-detail-info h1`, `.mt-detail-cover img`,
 * `.mt-creators a[href*=/manhwa-author/]`, `.mt-detail-genres a`,
 * `.mt-information dt Status/Type`, `details.mt-alternative p`, and the
 * `#manga-chapters-holder` id.
 *
 * Verified live 2026-12-10 (`curl -4`): archive `/manhwa/?m_orderby=views`
 * 200 with 28 cards, search 200 with 28 cards (page 2 too), details OK,
 * POST `/manhwa/one-piece/ajax/chapters` 200 with 1208 chapters.
 */

export class ManhwatoonScraper extends MadaraScraper {
  constructor() {
    super('ManhwaToon', 'https://www.manhwatoon.com', 'en');
  }

  protected override readonly filterNonMangaItems = false;
  protected override readonly useLoadMoreRequest = 'Never';
  protected override readonly mangaSubString = 'manhwa';

  protected override readonly popularMangaSelectorStr = 'article.mt-card, article.ember-card';
  protected override readonly popularMangaUrlSelector = 'h3 a';
  protected override readonly searchMangaSelectorStr = 'article.mt-card, article.ember-card';
  protected override readonly searchMangaUrlSelector = 'h3 a';

  protected override readonly mangaDetailsSelectorTitle = '.mt-detail-info h1';
  protected override readonly mangaDetailsSelectorThumbnail = '.mt-detail-cover img';
  protected override readonly mangaDetailsSelectorAuthor =
    '.mt-creators a[href*="/manhwa-author/"]';
  protected override readonly mangaDetailsSelectorArtist =
    '.mt-creators a[href*="/manhwa-artist/"]';
  protected override readonly mangaDetailsSelectorStatus =
    '.mt-information dt:contains(Status) + dd';
  protected override readonly mangaDetailsSelectorGenre = '.mt-detail-genres a';
  protected override readonly seriesTypeSelector = '.mt-information dt:contains(Type) + dd';
  protected override readonly altNameSelector = 'details.mt-alternative p';

  protected override popularMangaNextPageSelector(): string | null {
    return 'div.mt-pagination a.next, a.next.page-numbers';
  }

  // La page serie contient un unique modele `li.wp-manga-chapter` ; la vraie
  // liste (1208 chapitres) n'est servie que par l'endpoint AJAX. On evite donc
  // le premier passage du moteur sur le markup de la page.
  override async getChapterList(mangaUrl: string): Promise<Chapter[]> {
    try {
      const res = await this.post(
        `${this.absUrl(mangaUrl).replace(/\/$/, '')}/ajax/chapters`,
        null,
        { headers: { 'X-Requested-With': 'XMLHttpRequest' } },
      );
      const $ = this.$(String(res.data));
      const chapters = $(this.chapterListSelectorStr).toArray()
        .map((element) => this.chapterFromElement($(element)));
      if (chapters.length > 0) return chapters;
    } catch {
      // Retombe sur le comportement standard du moteur.
    }
    return super.getChapterList(mangaUrl);
  }
}
