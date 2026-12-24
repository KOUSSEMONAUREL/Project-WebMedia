import { MangaCatalogScraper } from '../../../engine/mangacatalog';

export class ReadsakamotodaysmangaonlineScraper extends MangaCatalogScraper {
  constructor() {
    super('Read Sakamoto Days Manga Online', 'https://ww3.readsakadays.com', 'en');
    this.sourceList = [
      { name: 'Sakamoto Days', slug: 'sakamoto-days' },
      { name: 'Sakamoto Days Digital Colored Comics', slug: 'sakamoto-days-digital-colored-comics' },
      { name: "Sakamoto Days: Assassin's Method", slug: 'sakamoto-days-assassins-method' },
      { name: 'Sakamoto Days Official Fan Book', slug: 'sakamoto-days-official-fan-book' },
      { name: 'Sakamoto Holidays', slug: 'sakamoto-holidays' },
      { name: 'Garaku', slug: 'garaku' },
      { name: 'Locker Room', slug: 'locker-room' },
    ];
  }
}
