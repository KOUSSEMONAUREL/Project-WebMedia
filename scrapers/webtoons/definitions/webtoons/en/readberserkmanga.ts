import { MangaCatalogScraper } from '../../../engine/mangacatalog';
import type { Chapter, Manga, Page } from '../../../engine/types';

export class ReadberserkmangaScraper extends MangaCatalogScraper {
  constructor() {
    super('Read Berserk Manga', 'https://readberserk.com', 'en');
    this.sourceList = [
      { name: 'Berserk', slug: 'berserk' },
      { name: 'Guidebook', slug: 'berserk-official-guidebook' },
      { name: 'Colored', slug: 'berserk-colored' },
      { name: 'Duranki', slug: 'duranki' },
      { name: 'Gigantomakhia', slug: 'gigantomakhia' },
      { name: 'Futatabi', slug: 'futatabi' },
      { name: 'Berserk Spoilers & RAW', slug: 'berserk-spoilers-raw' },
    ];
  }

  override async getMangaDetails(mangaUrl: string): Promise<Partial<Manga>> {
    const url = this.mangaUrl(mangaUrl);
    const res = await this.get(url);
    const $ = this.$(res.data);
    return {
      title: $('h2 > span').first().text().trim(),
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
      const url = this.absUrl($el.find('a.btn-primary').first().attr('href') || '');
      const dateText = $el.find('td:nth-child(2)').first().text().trim();
      const parsed = dateText ? Date.parse(dateText) : NaN;
      return {
        name,
        url,
        dateUpload: Number.isNaN(parsed) ? undefined : parsed,
      };
    });
  }

  override async getPageList(chapterUrl: string): Promise<Page[]> {
    const res = await this.get(this.chapterUrl(chapterUrl));
    const $ = this.$(res.data);
    return $('div.pages img.pages__img').toArray().map((el, index) => ({
      index,
      imageUrl: this.absUrl($(el).attr('src') || ''),
    }));
  }
}
