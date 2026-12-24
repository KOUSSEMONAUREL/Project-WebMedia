import { MangaCatalogScraper } from '../../../engine/mangacatalog';

export class ReadichithewitchmangaonlineScraper extends MangaCatalogScraper {
  constructor() {
    super('Read Ichi the Witch Manga Online', 'https://ww2.readichithewitch.com', 'en');
    this.sourceList = [
      { name: 'Ichi the Witch', slug: 'ichi-the-witch' },
    ];
  }
}
