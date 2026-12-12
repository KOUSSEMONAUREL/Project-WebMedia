import { MadaraScraper } from '../../../engine/madara';

/**
 * Port de keiyoushi `en/octopusmanga` (OctopusManga.kt).
 *
 * Madara classique, chapitres servis par `/ajax/chapters`. Verifie live le
 * 12/12/2026 : archive `/manga/?m_orderby=views` 200 avec 30 cartes
 * `div.page-item-detail` et 12 `manga__item`.
 */
export class OctopusMangaScraper extends MadaraScraper {
  constructor() {
    super('OctopusManga', 'https://octopusmanga.com', 'en');
  }

  protected override readonly useLoadMoreRequest = 'Never';
}
