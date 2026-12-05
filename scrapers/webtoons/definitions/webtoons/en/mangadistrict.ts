import type { AxiosRequestConfig } from 'axios';
import { MadaraScraper } from '../../../engine/madara';
export class MangadistrictScraper extends MadaraScraper {
  constructor() { super('Manga District', 'https://mangadistrict.com', 'en'); }
  protected override readonly mangaSubString = 'series';
  protected override searchMangaSelectorStr = "div.c-tabs-item__content , .manga__item , div.page-item-detail.manga";
  protected override popularMangaNextPageSelector(): string | null { return '.wp-pagenavi a.last'; }
  protected override searchMangaNextPageSelector(): string | null { return '.wp-pagenavi a.last'; }

  private readonly classicHeaders = { Cookie: 'mtp_view=classic' };

  protected override async get(pathOrUrl: string, config?: AxiosRequestConfig) {
    return super.get(pathOrUrl, { ...config, headers: { ...this.classicHeaders, ...config?.headers } });
  }

  protected override async post(pathOrUrl: string, data: unknown, config?: AxiosRequestConfig) {
    return super.post(pathOrUrl, data, { ...config, headers: { ...this.classicHeaders, ...config?.headers } });
  }
}
