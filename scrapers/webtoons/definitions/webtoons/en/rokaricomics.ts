import { MangaThemesiaScraper } from '../../../engine/mangathemesia';
import type { SearchResult } from '../../../engine/types';

export class RokariComicsScraper extends MangaThemesiaScraper {
  constructor() {
    super('Rokari Comics', 'https://rokaricomics.com', 'en', '/manga', 'MMMM d, yyyy');
  }

  protected override get seriesAuthorSelector(): string {
    return '.infotable tr:contains(Author) td:last-child';
  }

  protected override get seriesArtistSelector(): string {
    return '.infotable tr:contains(Artist) td:last-child';
  }

  async getSearch(query: string, page = 1): Promise<SearchResult> {
    const params = new URLSearchParams({ s: query.trim() });
    const res = await this.get(`/page/${page}/?${params.toString()}`);
    return this.searchMangaParse(res.data);
  }
}
