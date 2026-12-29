import { BaseScraper } from '../../../engine/base';
import type { Manga, Chapter, Page, SearchResult } from '../../../engine/types';

const SERIES_QUERY = `query FetchHomeSection($slug: String!, $mangaAfter: String) {
  homeSection(slug: $slug) {
    mangaConn(first: 40, after: $mangaAfter) {
      edges {
        node {
          comic {
            comicId
            slug
            title
            cover { url }
          }
        }
      }
      pageInfo { hasNextPage endCursor }
    }
  }
}`;

const SEARCH_QUERY = `query SearchResultComics($input: SearchInput!) {
  searchComics(input: $input) {
    comics {
      comicId
      slug
      title
      cover { url }
    }
    hasNextPage
  }
}`;

export class EmaqiScraper extends BaseScraper {
  readonly name = 'emaqi';
  readonly baseUrl = 'https://emaqi.com';
  readonly lang = 'en';

  private cursor: string | null = null;

  private async fetchSection(slug: string, page: number): Promise<SearchResult> {
    if (page === 1) this.cursor = null;
    const res = await this.post('https://api.emaqi.com/graphql', {
      query: SERIES_QUERY,
      operationName: 'FetchHomeSection',
      variables: { slug, mangaAfter: this.cursor },
    });
    const data: any = res.data;
    const conn = data?.data?.homeSection?.mangaConn;
    const edges: any[] = conn?.edges ?? [];
    const mangas: Manga[] = edges.map((e: any) => ({
      title: e?.node?.comic?.title ?? '',
      url: this.absUrl(`/manga/${e?.node?.comic?.slug ?? ''}`),
      thumbnailUrl: e?.node?.comic?.cover?.url ?? '',
      lang: this.lang,
    })).filter(m => m.title);
    this.cursor = conn?.pageInfo?.endCursor ?? null;
    return { mangas, hasNextPage: conn?.pageInfo?.hasNextPage === true };
  }

  async getPopular(page = 1): Promise<SearchResult> {
    return this.fetchSection('this-week-s-bestsellers', page);
  }

  async getLatest(page = 1): Promise<SearchResult> {
    return this.fetchSection('hot-release', page);
  }

  async getSearch(query: string, page = 1): Promise<SearchResult> {
    const res = await this.post('https://api.emaqi.com/graphql', {
      query: SEARCH_QUERY,
      operationName: 'SearchResultComics',
      variables: { input: { keyword: query, tagSlugGroups: [], page, limit: 40 } },
    });
    const data: any = res.data;
    const result = data?.data?.searchComics;
    const items: any[] = result?.comics ?? [];
    const mangas: Manga[] = items.map((it: any) => ({
      title: it?.title ?? '',
      url: this.absUrl(`/manga/${it?.slug ?? ''}`),
      thumbnailUrl: it?.cover?.url ?? '',
      lang: this.lang,
    })).filter(m => m.title);
    return { mangas, hasNextPage: result?.hasNextPage === true };
  }

  async getMangaDetails(mangaUrl: string): Promise<Partial<Manga>> {
    return { url: mangaUrl, lang: this.lang };
  }

  async getChapterList(_mangaUrl: string): Promise<Chapter[]> {
    return [];
  }

  async getPageList(_chapterUrl: string): Promise<Page[]> {
    return [];
  }
}
