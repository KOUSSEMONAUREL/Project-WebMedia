import { MadaraScraper } from '../../../engine/madara';
import type { CheerioAPI } from 'cheerio';

/**
 * Port de keiyoushi `fr/mangascantrad` (MangaScantrad.kt).
 *
 * Madara classique. Les pages du lecteur exposent leur URL reelle dans
 * `data-mst-reader-src` au lieu de `src`/`data-src`. Verifie live le
 * 12/12/2026 : archive `/manga/?m_orderby=views` 200 avec 33 cartes
 * `div.page-item-detail`.
 */
export class MangaScantradScraper extends MadaraScraper {
  constructor() {
    super('Manga-Scantrad', 'https://manga-scantrad.com', 'fr');
  }

  protected override readonly useLoadMoreRequest = 'Never';

  protected override imageFromElement(el: ReturnType<CheerioAPI>): string | null {
    const readerSrc = (el.attr('data-mst-reader-src') || '').trim();
    if (readerSrc) return this.absUrl(readerSrc);
    return super.imageFromElement(el);
  }
}
