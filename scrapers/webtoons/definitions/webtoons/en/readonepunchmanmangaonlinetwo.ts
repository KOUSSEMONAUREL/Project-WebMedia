import { MangaCatalogScraper } from '../../../engine/mangacatalog';
import type { Chapter, Manga } from '../../../engine/types';

export class ReadonepunchmanmangaonlinetwoScraper extends MangaCatalogScraper {
  constructor() {
    super('Read One-Punch Man Manga Online', 'https://ww7.readopm.com', 'en');
    this.sourceList = [
      { name: 'Bug Ego', slug: 'bug-ego' },
      { name: 'Colored', slug: 'one-punch-man-colored' },
      { name: 'Eyeshield 21', slug: 'eyeshield-21' },
      { name: 'Mob Psycho 100', slug: 'mob-psycho-100' },
      { name: 'Official', slug: 'one-punch-man-official' },
      { name: 'One Punch Man', slug: 'one-punch-man' },
      { name: 'Onepunch-Man (ONE)', slug: 'onepunch-man-one' },
      { name: 'Reigen', slug: 'reigen' },
      { name: 'Versus (ONE)', slug: 'versus' },
    ];
  }

  override async getMangaDetails(mangaUrl: string): Promise<Partial<Manga>> {
    const url = this.mangaUrl(mangaUrl);
    const res = await this.get(url);
    const $ = this.$(res.data);
    const rawTitle = $('h2 > span').first().text().trim();
    const marker = 'Manga: ';
    const title = rawTitle.includes(marker)
      ? rawTitle.substring(rawTitle.indexOf(marker) + marker.length).trim()
      : rawTitle;
    return {
      title,
      url,
      thumbnailUrl: this.absUrl($('.card-img-right').first().attr('src') || ''),
      description: $('div.card-body > p').first().text().trim() || undefined,
      lang: this.lang,
    };
  }

  override async getChapterList(mangaUrl: string): Promise<Chapter[]> {
    const res = await this.get(this.mangaUrl(mangaUrl));
    const $ = this.$(res.data);
    return $('tbody > tr').toArray().map(el => {
      const $el = $(el);
      const name = $el.find('td:first-child').first().text().trim();
      const url = this.absUrl($el.find('a').first().attr('href') || '');
      const dateText = $el.find('td:nth-child(2)').first().text().trim();
      const parsed = dateText ? Date.parse(dateText) : NaN;
      return {
        name,
        url,
        dateUpload: Number.isNaN(parsed) ? undefined : parsed,
      };
    });
  }
}
