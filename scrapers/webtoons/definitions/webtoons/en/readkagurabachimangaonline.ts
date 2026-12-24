import { MangaCatalogScraper } from '../../../engine/mangacatalog';

export class ReadkagurabachimangaonlineScraper extends MangaCatalogScraper {
  constructor() {
    super('Read Kagurabachi Manga Online', 'https://ww2.readkagurabachimanga.com', 'en');
    this.sourceList = [
      { name: 'Kagurabachi', slug: 'kagurabachi' },
      { name: 'Enten', slug: 'enten' },
      { name: 'Chain', slug: 'chain' },
      { name: 'Roku no Meiyaku', slug: 'roks-death-testament' },
      { name: 'Madogiwa de Amu', slug: 'knitting-by-the-window' },
      { name: 'Farewell! Cherry Boy!', slug: 'farewell-cherry-boy' },
    ];
  }
}
