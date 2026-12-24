import { MangaCatalogScraper } from '../../../engine/mangacatalog';
import type { Chapter, Manga } from '../../../engine/types';

export class ReadblackclovermangaonlineScraper extends MangaCatalogScraper {
  constructor() {
    super('Read Black Clover Manga Online', 'https://readblackclover.com', 'en');
    this.sourceList = [
      { name: 'Black Clover', slug: 'black-clover' },
      { name: 'Fan Colored', slug: 'black-clover-colored' },
      { name: 'Hungry Joker', slug: 'hungry-joker' },
      { name: 'Gaiden', slug: 'black-clover-gaiden-quartet-knights' },
    ];
  }

  override async getMangaDetails(mangaUrl: string): Promise<Partial<Manga>> {
    if (this.mangaSlug(mangaUrl) !== 'black-clover') return super.getMangaDetails(mangaUrl);
    const entry = this.sourceList.find(item => item.slug === 'black-clover');
    return {
      title: entry?.name || 'Black Clover',
      url: this.mangaUrl(mangaUrl),
      thumbnailUrl: '',
      lang: this.lang,
    };
  }

  override async getChapterList(mangaUrl: string): Promise<Chapter[]> {
    if (this.mangaSlug(mangaUrl) !== 'black-clover') return super.getChapterList(mangaUrl);
    const res = await this.get(`${this.baseUrl}/chapter/black-clover-chapter-one-shot/`);
    const $ = this.$(res.data);
    return $('select option[value*="/chapter/"]').toArray().map(el => ({
      name: $(el).text().replace(/CH#/g, 'Chapter').trim(),
      url: this.absUrl(($(el).attr('value') || '').replace(/\/$/, '') + '/'),
    }));
  }
}
