import { MangaCatalogScraper } from '../../../engine/mangacatalog';

export class ReadfairytailedenszeromangaonlineScraper extends MangaCatalogScraper {
  constructor() {
    super('Read Fairy Tail & Edens Zero Manga Online', 'https://ww9.readfairytail.com', 'en');
    this.sourceList = [
      { name: "Eden's Zero", slug: 'edens-zero' },
      { name: 'Fairy Tail', slug: 'fairy-tail' },
      { name: 'FT Zero', slug: 'fairy-tail-zero' },
      { name: 'FT City Hero', slug: 'fairy-tail-city-hero' },
      { name: 'Hero’s', slug: 'heros' },
      { name: 'FT Happy Adv', slug: 'fairy-tail-happys-grand-adventure' },
      { name: 'FT 100 Year', slug: 'fairy-tail-100-years-quest' },
      { name: 'FT Ice Trail', slug: 'fairy-tail-ice-trail' },
      { name: 'FT x Taizai', slug: 'fairy-tail-x-nanatsu-no-taizai-christmas-special' },
      { name: 'Parasyte x FT', slug: 'parasyte-x-fairy-tail' },
      { name: 'Gaiden 1', slug: 'fairy-tail-gaiden-raigo-issen' },
      { name: 'FT x Rave', slug: 'fairy-tail-x-rave' },
      { name: 'Monster Hunter', slug: 'monster-hunter-orage' },
      { name: 'Rave Master', slug: 'rave-master' },
      { name: 'Dead Rock', slug: 'dead-rock' },
      { name: 'Fairy Girls', slug: 'fairy-girls' },
      { name: 'Gaiden 4', slug: 'fairy-tail-gaiden-raigo-issen' },
      { name: 'Gaiden 2', slug: 'fairy-tail-gaiden-kengami-no-souryuu' },
      { name: 'Gaiden 3', slug: 'fairy-tail-gaiden-road-knight' },
      { name: 'FT x 7DS', slug: 'fairy-tail-x-nanatsu-no-taizai-christmas-special' },
    ];
  }
}