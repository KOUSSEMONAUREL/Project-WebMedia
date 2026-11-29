import { MadaraScraper } from '../../../engine/madara';

/**
 * Transcompilation of keiyoushi `en/mangahot` (MangaHot.kt + Dto.kt).
 *
 * The upstream class only adds a status filter and a thumbnail helper on top
 * of the shared Madara engine. The catalogue, search and series page all match
 * the engine's default selectors, so only the thumbnail suffix is overridden.
 */
export class MangahotScraper extends MadaraScraper {
  constructor() {
    super('MangaHot', 'https://mangahot.org', 'en');
  }

  protected override processThumbnail(url: string | null, _fromSearch = false): string | null {
    return url ? url.replace(/-\d+x\d+(\.\w+)$/, '$1') : null;
  }
}

export default MangahotScraper;
