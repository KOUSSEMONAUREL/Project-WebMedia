import { MangaCatalogScraper } from '../../../engine/mangacatalog';

export class ReadbluelockmangaonlineScraper extends MangaCatalogScraper {
  constructor() {
    super('Read Blue Lock Manga Online', 'https://ww3.bluelockread.com', 'en');
    this.sourceList = [
      { name: 'Blue Lock', slug: 'blue-lock' },
      { name: 'Blue Lock: Episode Nagi', slug: 'blue-lock-episode-nagi' },
      { name: 'Another Blue Lock: Episode Omotesando', slug: 'another-blue-lock-episode-omotesando' },
      { name: 'Another Blue Lock: Episode Harajuku', slug: 'another-blue-lock-episode-harajuku' },
      { name: 'Blue Lock Full Color Selection', slug: 'blue-lock-full-color-selection' },
      { name: 'Blue Lock Character Book EGOIST BIBLE', slug: 'blue-lock-character-book-egoist-bible' },
      { name: 'Blue Lock Light Novel', slug: 'blue-lock-light-novel' },
      { name: 'Super Ball Girls', slug: 'super-ball-girls' },
      { name: 'Jagaaaaaan', slug: 'jagaaaaaan' },
      { name: 'Grashros', slug: 'grashros' },
      { name: 'We Did It', slug: 'bokutachi-ga-yarimashita' },
      { name: 'Billion Dogs', slug: 'billion-dogs' },
      { name: 'Like God Says', slug: 'kamisama-no-iutoori' },
      { name: 'As The Gods Will - The Second Series', slug: 'kamisama-no-iutoori-ii' },
      { name: 'As The Gods Will Zero', slug: 'kamisama-no-iutoori-0' },
      { name: 'Dolly Kill Kill', slug: 'dolly-kill-kill' },
      { name: 'Tesla Note', slug: 'tesla-note' },
      { name: 'Invisible Joe', slug: 'invisible-joe' },
      { name: 'Embers', slug: 'embers' },
      { name: 'Aoku Somero', slug: 'aoku-somero' },
    ];
  }
}
