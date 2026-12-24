import { MangaCatalogScraper } from '../../../engine/mangacatalog';

export class ReadattackontitanshingekinokyojinmangaScraper extends MangaCatalogScraper {
  constructor() {
    super('Read Attack on Titan Shingeki no Kyojin Manga', 'https://ww13.readsnk.com', 'en');
    this.sourceList = [
      { name: 'Shingeki No Kyojin', slug: 'shingeki-no-kyojin' },
      { name: 'Colored', slug: 'shingeki-no-kyojin-colored' },
      { name: 'Before the Fall', slug: 'shingeki-no-kyojin-before-the-fall' },
      { name: 'Lost Girls', slug: 'shingeki-no-kyojin-lost-girls' },
      { name: 'No Regrets', slug: 'attack-on-titan-no-regrets' },
      { name: 'Junior High', slug: 'attack-on-titan-junior-high' },
      { name: 'Guidebook', slug: 'attack-on-titan-guidebook-inside-outside' },
      { name: 'Harsh Mistress', slug: 'attack-on-titan-harsh-mistress-of-the-city' },
      { name: 'Anthology', slug: 'attack-on-titan-anthology' },
      { name: 'Art Book', slug: 'attack-on-titan-exclusive-art-book' },
      { name: 'Spoof', slug: 'spoof-on-titan' },
      { name: 'No Regrets Colored', slug: 'attack-on-titan-no-regrets-colored' },
      { name: 'BTF Light Novel', slug: 'attack-on-titan-before-the-fall-light-novel' },
      { name: 'Best of SNK', slug: 'the-best-of-attack-on-titan-in-color' },
    ];
  }
}
