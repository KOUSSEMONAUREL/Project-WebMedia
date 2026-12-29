import type { CheerioAPI } from 'cheerio';
import { MadaraScraper } from '../../../engine/madara';
import type { Manga, MangaStatus, SearchResult } from '../../../engine/types';

const PAGE_SIZE = 25;

export class ManhwatoonsScraper extends MadaraScraper {
  protected override readonly useLoadMoreRequest = 'Always';
  protected override readonly useNewChapterEndpoint = true;
  protected override readonly mangaSubString = 'webtoon';
  protected override readonly filterNonMangaItems = true;

  protected override readonly mangaDetailsSelectorTitle = '.mt-detail-info h1';
  protected override readonly mangaDetailsSelectorThumbnail = '.mt-detail-cover img';
  protected override readonly mangaDetailsSelectorAuthor = '.mt-creators a[href*="/webtoon-author/"]';
  protected override readonly mangaDetailsSelectorArtist = '.mt-creators a[href*="/webtoon-artist/"]';
  protected override readonly mangaDetailsSelectorGenre = '.mt-detail-genres a';
  protected override readonly seriesTypeSelector = '.mt-information dt:contains(Type) + dd:not(:contains(Updating))';
  protected override readonly altNameSelector = '.mt-alternative p';
  protected override readonly altName = 'Alternative :';
  protected override readonly pageListParseSelector = 'div.page-break:has(img[data-src*="/WP-manga/data/"])';

  constructor() {
    super('Manhwa Toons', 'https://www.manhwatoons.com', 'en');
  }

  protected override async loadMoreRequest(page: number, popular: boolean): Promise<string> {
    const formData = new URLSearchParams();
    formData.append('action', 'madara_load_more');
    formData.append('page', String(page - 1));
    formData.append('template', 'madara-core/content/content-archive');
    formData.append('vars[paged]', '1');
    formData.append('vars[template]', 'archive');
    formData.append('vars[posts_per_page]', String(PAGE_SIZE));
    formData.append('vars[post_type]', 'wp-manga');
    formData.append('vars[post_status]', 'publish');
    formData.append('vars[sidebar]', 'right');
    formData.append('vars[manga_archives_item_layout]', 'big_thumbnail');
    formData.append('vars[meta_query][0][key]', '_wp_manga_chapter_type');
    formData.append('vars[meta_query][0][value]', 'manga');
    formData.append('vars[orderby]', 'meta_value_num');
    formData.append('vars[meta_key]', popular ? '_wp_manga_views' : '_latest_update');
    formData.append('vars[order]', 'DESC');

    const res = await this.post(
      `${this.baseUrl}/wp-admin/admin-ajax.php`,
      formData,
      { headers: { 'X-Requested-With': 'XMLHttpRequest' } },
    );
    return res.data;
  }

  protected override async searchLoadMoreRequest(query: string, page: number): Promise<string> {
    const formData = new URLSearchParams();
    formData.append('action', 'madara_load_more');
    formData.append('page', String(page - 1));
    formData.append('template', 'madara-core/content/content-search');
    formData.append('vars[paged]', '1');
    formData.append('vars[template]', 'archive');
    formData.append('vars[sidebar]', 'right');
    formData.append('vars[posts_per_page]', String(PAGE_SIZE));
    formData.append('vars[post_type]', 'wp-manga');
    formData.append('vars[post_status]', 'publish');
    formData.append('vars[manga_archives_item_layout]', 'big_thumbnail');
    formData.append('vars[meta_query][0][key]', '_wp_manga_chapter_type');
    formData.append('vars[meta_query][0][value]', 'manga');
    formData.append('vars[s]', query);

    const res = await this.post(
      `${this.baseUrl}/wp-admin/admin-ajax.php`,
      formData,
      { headers: { 'X-Requested-With': 'XMLHttpRequest' } },
    );
    return res.data;
  }

  protected override popularMangaParse(html: string): SearchResult {
    const result = super.popularMangaParse(html);
    return { ...result, hasNextPage: result.mangas.length >= PAGE_SIZE };
  }

  protected override searchMangaParse(html: string): SearchResult {
    const result = super.searchMangaParse(html);
    return { ...result, hasNextPage: result.mangas.length >= PAGE_SIZE };
  }

  protected override processThumbnail(url: string | null, _fromSearch = false): string | null {
    if (!url) return null;
    return url.replace(/-\d+x\d+(\.(?:jpe?g|png|webp|gif))$/i, '$1');
  }

  protected override mangaDetailsParse($: CheerioAPI, mangaUrl: string): Partial<Manga> {
    const manga = super.mangaDetailsParse($, mangaUrl);
    const statusText = $('.mt-information dt:contains(Status) + dd').first().text().trim();
    const statusMap: Record<string, MangaStatus> = {
      ongoing: 1,
      updating: 1,
      completed: 0,
      complete: 0,
      'on hold': 3,
      hiatus: 3,
      canceled: 2,
      cancelled: 2,
    };
    const artist = $('.mt-creators a[href*="/webtoon-artist/"]').toArray()
      .map(el => $(el).text().trim())
      .filter(Boolean)
      .join(', ');
    if (artist) manga.artist = artist;
    if (statusText) manga.status = statusMap[statusText.toLowerCase()] ?? 3;
    return manga;
  }
}
