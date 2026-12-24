import { MangaCatalogScraper } from '../../../engine/mangacatalog';

export class Readnanatsunotaizai7deadlysinsmangaonlineScraper extends MangaCatalogScraper {
  constructor() {
    super('Read Nanatsu no Taizai 7 Deadly Sins Manga Online', 'https://ww8.read7deadlysins.com', 'en');
    this.sourceList = [
      { name: 'Four Horsemen of the Apocalypse', slug: 'four-horsemen-of-the-apocalypse' },
      { name: '7DS: School', slug: 'mayoe-nanatsu-no-taizai-gakuen' },
      { name: '7DS:7 Days', slug: 'nanatsu-no-taizai-seven-days' },
      { name: '7DS:Vampires', slug: 'nanatsu-no-taizai-vampires-of-edinburgh' },
      { name: 'Queen of Altar', slug: 'the-queen-of-the-altar' },
      { name: '7DS: 7 Colors', slug: 'nanatsu-no-taizai-nanairo-no-tsuioku' },
      { name: '7DS x FT', slug: 'fairy-tail-x-nanatsu-no-taizai-christmas-special' },
      { name: 'Kongou Banchou', slug: 'kongou-banchou' },
      { name: '7DS:7 Scars', slug: 'nanatsu-no-taizai-the-seven-scars-which-they-left-behind' },
      { name: '7 Deadly Sins', slug: 'nanatsu-no-taizai' },
      { name: 'Mokushiroku no Yonkishi', slug: 'four-horsemen-of-the-apocalypse' },
    ];
  }
}