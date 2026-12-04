import { KeyoappScraper } from '../../../engine/keyoapp';
import type { SearchResult } from '../../../engine/types';

export class NyanukafeScraper extends KeyoappScraper {
  constructor() { super('Nyanu Kafe', 'https://nyanukafe.com', 'en'); }

  async getPopular(_page = 1): Promise<SearchResult> {
    const res = await this.get(this.baseUrl);
    const $ = this.$(res.data);
    const mangas = $('.series-splide .splide__slide:not(.splide__slide--clone)').toArray()
      .map(el => this.popularMangaFromElement($(el)))
      .filter(manga => manga.url.length > 0);
    return { mangas, hasNextPage: false };
  }
}
