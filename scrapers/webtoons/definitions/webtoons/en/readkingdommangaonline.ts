import { MangaCatalogScraper } from '../../../engine/mangacatalog';

// Transcompilation of keiyoushi src/en/readkingdommangaonline (MangaCatalog theme).
export class ReadkingdommangaonlineScraper extends MangaCatalogScraper {
  constructor() {
    super('Read Kingdom Manga Online', 'https://ww6.readkingdom.com', 'en');
    this.sourceList = [
      { name: 'Kingdom', slug: 'kingdom' },
      { name: 'Li Mu', slug: 'li-mu' },
      { name: 'Meng Wu & Chu Zi', slug: 'meng-wu-and-chu-zi-one-shot' },
    ];
  }
}
