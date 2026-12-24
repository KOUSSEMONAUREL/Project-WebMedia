import { MangaCatalogScraper } from '../../../engine/mangacatalog';

export class ReadbleachmangaonlineScraper extends MangaCatalogScraper {
  constructor() {
    super('Read Bleach Manga Online', 'https://ww8.readbleachmanga.com', 'en');
    this.sourceList = [
      { name: 'Bleach', slug: 'bleach' },
      { name: 'Bleach Digital Colored Comics', slug: 'bleach-digital-colored-comics' },
      { name: 'Bleach: The Unforgivens', slug: 'bleach-the-unforgivens' },
      { name: "Bleach: Can't Fear Your Own World", slug: 'bleach-cant-fear-your-own-world' },
      { name: 'Bleach Unmasked Short Stories', slug: 'bleach-unmasked-short-stories' },
      { name: 'Bleach One Shot: Burn the Witch', slug: 'bleach-one-shot-burn-the-witch' },
      { name: 'Zombie Powder', slug: 'zombie-powder' },
    ];
  }
}
