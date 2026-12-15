import { BaseScraper } from '../../../engine/base';
import type { Chapter, Manga, Page, SearchResult } from '../../../engine/types';

interface Rendered {
  rendered?: string;
}

interface Term {
  name?: string;
}

interface PostDto {
  id?: number;
  title?: Rendered;
  content?: Rendered;
  date_gmt?: string;
  _embedded?: {
    'wp:term'?: Term[][];
  };
}

const PAGE_SIZE = 30;

export class GaoqingpaoScraper extends BaseScraper {
  readonly name = 'Gaoqingpao';
  readonly baseUrl = 'https://www.gaoqingpao.com';
  readonly lang = 'all';

  private readonly imageBaseUrl = 'https://img.gaoqingpao.com/';
  private readonly apiBase = `${this.baseUrl}/wp-json/wp/v2`;

  private decodeTitle(html: string | undefined): string {
    if (!html) return '';
    return this.$(html).root().text().trim();
  }

  private resolveImage(source: string, base = this.imageBaseUrl): string {
    const trimmed = source.trim();
    if (!trimmed) return '';
    try {
      return new URL(trimmed, base).toString();
    } catch {
      return trimmed;
    }
  }

  private imageUrls(html: string | undefined): string[] {
    if (!html) return [];
    const $ = this.$(html);
    const urls: string[] = [];
    $('img[src]').each((_, node) => {
      const src = $(node).attr('src');
      if (src) urls.push(this.resolveImage(src));
    });
    return urls;
  }

  private postIdFromUrl(url: string): string {
    const path = new URL(url, this.baseUrl).pathname;
    const match = path.match(/^\/g(\d+)\.html\/?$/);
    if (match?.[1]) return match[1];
    return path.replace(/\/+$/, '').split('/').pop()?.replace(/\.html$/, '') ?? '';
  }

  private postUrl(id: string): string {
    return `${this.baseUrl}/g${id}.html`;
  }

  private genreNames(post: PostDto): string[] {
    return (post._embedded?.['wp:term']?.flat() ?? [])
      .map(term => term.name?.trim() ?? '')
      .filter(Boolean);
  }

  private toManga(post: PostDto): Manga | null {
    if (post.id === undefined || post.id === null) return null;
    const title = this.decodeTitle(post.title?.rendered);
    if (!title) return null;
    const images = this.imageUrls(post.content?.rendered);
    return {
      title,
      url: this.postUrl(String(post.id)),
      thumbnailUrl: images[0] ?? '',
      lang: this.lang,
      genre: this.genreNames(post).join(', ') || undefined,
      status: 0,
    };
  }

  private parseDate(value: string | undefined): number {
    if (!value) return 0;
    const date = new Date(`${value}Z`).getTime();
    return Number.isFinite(date) ? date : 0;
  }

  async getPopular(page = 1): Promise<SearchResult> {
    return this.getSearch('', page);
  }

  async getSearch(query: string, page = 1): Promise<SearchResult> {
    const url = new URL(`${this.apiBase}/posts`);
    url.searchParams.set('page', String(page));
    url.searchParams.set('per_page', String(PAGE_SIZE));
    url.searchParams.set('_fields', 'id,title,content');
    if (query) {
      url.searchParams.set('search', query);
      url.searchParams.set('search_columns', 'post_title');
    }
    const response = await this.get(url.toString(), {
      headers: { 'X-Requested-With': 'XMLHttpRequest' },
    });
    const posts = (Array.isArray(response.data) ? response.data : []) as PostDto[];
    const rawTotal = (response.headers as Record<string, string | undefined>)['x-wp-totalpages'];
    const totalPages = rawTotal ? Number(rawTotal) : page;
    const hasNextPage = posts.length === PAGE_SIZE && page < (Number.isFinite(totalPages) ? totalPages : page + 1);
    return {
      mangas: posts.map(post => this.toManga(post)).filter((manga): manga is Manga => manga !== null),
      hasNextPage,
    };
  }

  private async fetchPost(id: string, fields?: string): Promise<PostDto | null> {
    if (!id) return null;
    const url = new URL(`${this.apiBase}/posts/${id}`);
    if (fields) {
      url.searchParams.set('_fields', fields);
    } else {
      url.searchParams.set('_embed', 'wp:term');
      url.searchParams.set('_fields', 'id,title,content,date_gmt,_links.wp:term,_embedded');
    }
    const response = await this.get(url.toString(), {
      headers: { 'X-Requested-With': 'XMLHttpRequest' },
    });
    const data = response.data;
    if (!data || typeof data !== 'object' || Array.isArray(data)) return null;
    return data as PostDto;
  }

  async getMangaDetails(mangaUrl: string): Promise<Partial<Manga>> {
    const post = await this.fetchPost(this.postIdFromUrl(mangaUrl));
    if (!post) return {};
    const manga = this.toManga(post);
    return manga ?? {};
  }

  async getChapterList(mangaUrl: string): Promise<Chapter[]> {
    const absolute = this.absUrl(mangaUrl);
    const id = this.postIdFromUrl(absolute);
    if (!id) return [];
    const post = await this.fetchPost(id);
    return [
      {
        name: 'Gallery',
        url: this.postUrl(id),
        dateUpload: this.parseDate(post?.date_gmt),
      },
    ];
  }

  async getPageList(chapterUrl: string): Promise<Page[]> {
    const id = this.postIdFromUrl(this.absUrl(chapterUrl));
    if (!id) return [];
    const post = await this.fetchPost(id, 'content');
    if (!post) return [];
    return this.imageUrls(post.content?.rendered).map((imageUrl, index) => ({ index, imageUrl }));
  }
}

export default GaoqingpaoScraper;
