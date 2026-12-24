import { MangaCatalogScraper } from '../../../engine/mangacatalog';

// Transcompilation of keiyoushi src/en/readchainsawmanmangaonline (MangaCatalog theme).
export class ReadchainsawmanmangaonlineScraper extends MangaCatalogScraper {
  constructor() {
    super('Read Chainsaw Man Manga Online', 'https://ww7.readchainsawman.com', 'en');
    this.sourceList = [
      { name: 'Chainsaw Man', slug: 'chainsaw-man' },
      { name: '17-21', slug: '17-21-fujimoto-tatsuki-tanpenshuu' },
      { name: 'Fire Punch', slug: 'fire-punch' },
      { name: 'Nayuta', slug: 'yogen-no-nayuta' },
      { name: 'Look Back', slug: 'look-back' },
      { name: 'Light Novel', slug: 'chainsaw-man-buddy-stories' },
      { name: 'Colored', slug: 'chainsaw-man-colored' },
      { name: 'Listen to Song', slug: 'futsuu-ni-kiite-kure' },
      { name: 'Goodbye, Eri', slug: 'sayonara-eri-goodbye-eri' },
      { name: '22-26', slug: '22-26-fujimoto-tatsuki-tanpenshuu' },
      { name: 'Chainsaw Man Colored', slug: 'chainsaw-man-colored' },
      { name: 'Chainsaw Man: Buddy Stories', slug: 'chainsaw-man-buddy-stories' },
    ];
  }
}
