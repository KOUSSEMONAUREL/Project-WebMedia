import { MangaCatalogScraper } from '../../../engine/mangacatalog';

export class ReadsololevelingmangamanhwaonlineScraper extends MangaCatalogScraper {
  constructor() {
    super('Read Solo Leveling Manga Manhwa Online', 'https://ww4.readsololeveling.org', 'en');
  }

  protected override readonly sourceList = [
    { name: 'Solo Leveling Manhwa', slug: 'solo-leveling' },
    { name: 'Solo Leveling Light Novel', slug: 'solo-leveling-light-novel' },
    { name: 'Solo Leveling : Ragnarok', slug: 'solo-leveling-ragnarok' },
    { name: 'SL: Ragnarok Novel', slug: 'solo-leveling-ragnarok-novel' },
  ];
}