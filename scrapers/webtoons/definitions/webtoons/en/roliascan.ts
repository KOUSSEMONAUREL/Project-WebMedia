import { MangaTaroEngine } from '../../../engine/mangataro';
import type { Page } from '../../../engine/types';

export class RoliaScanScraper extends MangaTaroEngine {
  readonly name = 'Rolia Scan';
  readonly baseUrl = 'https://roliascan.com';
  readonly lang = 'en';

  override async getPageList(chapterUrl: string): Promise<Page[]> {
    if (chapterUrl.endsWith('/')) {
      throw new Error(`${this.name}: refresh manga to update chapter information`);
    }
    return super.getPageList(chapterUrl);
  }
}
