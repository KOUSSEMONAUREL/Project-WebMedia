import { MangaCatalogScraper } from '../../../engine/mangacatalog';

// Transcompilation of keiyoushi src/en/readtokyoghoulretokyoghoulmangaonline (MangaCatalog theme).
export class ReadtokyoghoulretokyoghoulmangaonlineScraper extends MangaCatalogScraper {
  constructor() {
    super('Read Tokyo Ghoul Re & Tokyo Ghoul Manga Online', 'https://ww12.tokyoghoulre.com', 'en');
    this.sourceList = [
      { name: 'Tokyo Ghoul', slug: 'tokyo-ghoul' },
      { name: 'Tokyo Ghoul Jack', slug: 'tokyo-ghoul-jack' },
      { name: 'Gorilla', slug: 'this-gorilla-will-die-in-1-day' },
      { name: 'Zakki', slug: 'tokyo-ghoul-zakki' },
      { name: 'Light Novel', slug: 'tokyo-ghoul-re-light-novels' },
      { name: 'Choujin X', slug: 'choujin-x' },
      { name: 'Tokyo Ghoul re', slug: 'tokyo-ghoulre' },
    ];
  }
}
