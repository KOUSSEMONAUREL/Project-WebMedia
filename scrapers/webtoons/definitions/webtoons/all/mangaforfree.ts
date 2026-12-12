import type { CheerioAPI } from 'cheerio';
import { MadaraScraper } from '../../../engine/madara';

/**
 * Port de keiyoushi `all/mangaforfree` (MangaForFree.kt).
 *
 * Upstream expose trois variantes `en`, `ko` et `all` sur le meme domaine. Ce
 * port couvre la variante `all`, qui inclut aussi les chapitres `Raw`.
 *
 * Verifie live le 12/12/2026 : archive `/manga/?m_orderby=views` 200 avec des
 * cartes `div.page-item-detail.manga` (24 par page), fiche avec
 * `#manga-chapters-holder` et endpoint POST `/manga/<slug>/ajax/chapters` 200
 * (125 chapitres pour `stop-smoking`). L'ancien `admin-ajax.php` repond 400.
 */
export class MangaForFreeScraper extends MadaraScraper {
  constructor() {
    super('MangaForFree.net', 'https://mangaforfree.net', 'all');
  }

  protected override readonly useLoadMoreRequest = 'Never';

  protected override mangaDetailsParse($: CheerioAPI, mangaUrl: string) {
    const details = super.mangaDetailsParse($, mangaUrl);
    const title = $(this.mangaDetailsSelectorTitle).first().clone()
      .find('.manga-title-badges').remove().end().text().trim();
    return { ...details, title };
  }
}
