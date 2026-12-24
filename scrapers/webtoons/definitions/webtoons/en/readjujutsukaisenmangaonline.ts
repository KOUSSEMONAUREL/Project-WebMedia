import { MangaCatalogScraper } from '../../../engine/mangacatalog';

// Transcompilation of keiyoushi src/en/readjujutsukaisenmangaonline (MangaCatalog theme).
export class ReadjujutsukaisenmangaonlineScraper extends MangaCatalogScraper {
  constructor() {
    super('Read Jujutsu Kaisen Manga Online', 'https://ww7.readjujutsukaisen.com', 'en');
    this.sourceList = [
      { name: 'Jujutsu Kaisen', slug: 'jujutsu-kaisen' },
      { name: 'Jujutsu Kaisen 0', slug: 'jujutsu-kaisen-0' },
      { name: 'JJK Colored', slug: 'jujutsu-kaisen-colored' },
      { name: 'Fan Scan', slug: 'jujutsu-kaisen-fan-scan' },
      { name: 'JJK Light Novel', slug: 'jujutsu-kaisen-first-light-novel' },
      { name: '2nd Light Novel', slug: 'jujutsu-kaisen-second-light-novel' },
      { name: 'No.9', slug: 'no-9' },
      { name: 'Fanbook', slug: 'jujutsu-kaisen-official-fanbook' },
    ];
  }
}
