import { MangaCatalogScraper } from '../../../engine/mangacatalog';

export class ReadonepiecemangaonlineScraper extends MangaCatalogScraper {
  constructor() {
    super('Read One Piece Manga Online', 'https://ww13.readonepiece.com', 'en');
  }

  protected override readonly sourceList = [
    { name: 'One Piece', slug: 'one-piece' },
    { name: 'Colored', slug: 'one-piece-digital-colored-comics' },
    { name: "Soma x Sanji", slug: 'shokugeki-no-sanji-one-shot' },
    { name: 'OP x Toriko', slug: 'one-piece-x-toriko' },
    { name: 'Party', slug: 'one-piece-party' },
    { name: 'DB x OP', slug: 'dragon-ball-x-one-piece' },
    { name: 'Wanted!', slug: 'wanted-one-piece' },
    { name: "Ace's Story", slug: 'one-piece-ace-s-story' },
    { name: 'Omake', slug: 'one-piece-omake' },
    { name: 'Vivre Card', slug: 'vivre-card-databook' },
    { name: 'Pirate Recipes', slug: 'one-piece-pirate-recipes' },
    { name: 'Databook', slug: 'one-piece-databook' },
    { name: "Ace's Story Manga", slug: 'one-piece-ace-story-manga' },
    { name: 'OP Academy', slug: 'one-piece-academy' },
    { name: 'MONSTERS', slug: 'monsters' },
    { name: 'Zoro Novel', slug: 'one-piece-novel-zoro' },
    { name: 'OP in Love', slug: 'one-piece-in-love' },
    { name: 'Heroines', slug: 'one-piece-novel-heroines' },
  ];
}