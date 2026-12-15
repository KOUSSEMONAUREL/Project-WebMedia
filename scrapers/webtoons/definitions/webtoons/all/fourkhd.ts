import type { Cheerio, CheerioAPI } from 'cheerio';
import { BaseScraper } from '../../../engine/base';
import type { Chapter, Manga, Page, SearchResult } from '../../../engine/types';

interface RenderedString {
  rendered?: string;
}

interface TermDto {
  name?: string;
}

interface PostDto {
  id?: number;
  date?: string;
  link?: string;
  title?: RenderedString;
  content?: RenderedString;
  jetpack_featured_media_url?: string;
  _embedded?: {
    'wp:featuredmedia'?: Array<{ source_url?: string }>;
    'wp:term'?: TermDto[][];
  };
}

const IMAGE_URL_REGEX = /\.(?:jpe?g|png|webp|gif|avif)(?:$|\?)/i;

export class FourKHDScraper extends BaseScraper {
  readonly name = '4KHD';
  readonly baseUrl = 'https://www.4khd.com';
  readonly lang = 'all';

  private apiUrl(params: Record<string, string>): string {
    const url = new URL(`${this.baseUrl}/index.php`);
    url.searchParams.set('rest_route', '/wp/v2/posts');
    for (const [key, value] of Object.entries(params)) url.searchParams.set(key, value);
    return url.toString();
  }

  private htmlToText(html: string | undefined): string {
    if (!html) return '';
    return this.$(html).root().text().trim();
  }

  private imageCanonicalKey(url: string): string {
    try {
      const parsed = new URL(url);
      parsed.search = '';
      return parsed.toString();
    } catch {
      return url;
    }
  }

  private imageUrlFromElement(element: ReturnType<CheerioAPI>): string | undefined {
    for (const attribute of ['data-src', 'data-lazy-src', 'src']) {
      const raw = element.attr(attribute)?.trim();
      if (!raw) continue;
      const absolute = this.absUrl(raw).trim();
      if (IMAGE_URL_REGEX.test(absolute)) return absolute;
    }
    return undefined;
  }

  private extractImageUrls(html: string | undefined): string[] {
    if (!html) return [];
    const $ = this.$(html);
    const root = $('.entry-content.wp-block-post-content, .entry-content').first();
    const container: Cheerio<any> = root.length > 0 ? root : $.root();
    const images: string[] = [];
    container.find('img[data-src], img[data-lazy-src], img[src]').each((_, node) => {
      const url = this.imageUrlFromElement($(node));
      if (url) images.push(url);
    });
    if (images.length > 0) {
      const seen = new Set<string>();
      return images.filter(url => {
        const key = this.imageCanonicalKey(url);
        if (seen.has(key)) return false;
        seen.add(key);
        return true;
      });
    }
    const anchors: string[] = [];
    container.find('a[href]').each((_, node) => {
      const raw = $(node).attr('href')?.trim();
      if (!raw) return;
      const absolute = this.absUrl(raw).trim();
      if (IMAGE_URL_REGEX.test(absolute)) anchors.push(absolute);
    });
    const seen = new Set<string>();
    return anchors.filter(url => {
      const key = this.imageCanonicalKey(url);
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    });
  }

  private linkPath(link: string | undefined): string {
    if (!link) return '/';
    try {
      return new URL(link).pathname || '/';
    } catch {
      return '/';
    }
  }

  private slugFromPath(path: string): string {
    const match = path.match(/\/([^/]+)\.html(?:\/\d+)?\/?$/);
    if (match?.[1]) return match[1];
    const lastSegment = path.replace(/\/+$/, '').split('/').pop() ?? '';
    return lastSegment.split('.html')[0] ?? '';
  }

  private thumbnailUrl(post: PostDto): string {
    const media = post.jetpack_featured_media_url || post._embedded?.['wp:featuredmedia']?.[0]?.source_url;
    if (media) return this.absUrl(media);
    return this.extractImageUrls(post.content?.rendered)[0] ?? '';
  }

  private genreNames(post: PostDto): string[] {
    const terms = post._embedded?.['wp:term']?.flat() ?? [];
    return Array.from(new Set(terms.map(term => term.name?.trim() ?? '').filter(Boolean)));
  }

  private toManga(post: PostDto): Manga | null {
    const path = this.linkPath(post.link);
    if (path === '/' || !post.title?.rendered) return null;
    return {
      title: this.htmlToText(post.title.rendered),
      url: this.absUrl(path),
      thumbnailUrl: this.thumbnailUrl(post),
      lang: this.lang,
      genre: this.genreNames(post).join(', ') || undefined,
      status: 0,
    };
  }

  private async parsePosts(params: Record<string, string>): Promise<PostDto[]> {
    const response = await this.get(this.apiUrl(params));
    return this.normalizePosts(response.data);
  }

  private normalizePosts(data: unknown): PostDto[] {
    let value: unknown = data;
    if (typeof value === 'string') {
      try {
        value = JSON.parse(value) as unknown;
      } catch {
        return [];
      }
    }
    if (Array.isArray(value)) return value as PostDto[];
    if (value && typeof value === 'object') return [value as PostDto];
    return [];
  }

  private async postPage(params: Record<string, string>, page: number): Promise<SearchResult> {
    const response = await this.get(this.apiUrl({ ...params, page: String(page), per_page: '20', _embed: '1' }));
    const posts = this.normalizePosts(response.data);
    const headers = response.headers as Record<string, string | undefined>;
    const totalPages = Number(headers['x-wp-totalpages'] ?? page);
    const hasNextPage = page < (Number.isFinite(totalPages) ? totalPages : page);
    return {
      mangas: posts.map(post => this.toManga(post)).filter((manga): manga is Manga => manga !== null),
      hasNextPage,
    };
  }

  async getPopular(page = 1): Promise<SearchResult> {
    return this.postPage({ orderby: 'modified' }, page);
  }

  async getLatest(page = 1): Promise<SearchResult> {
    return this.postPage({ orderby: 'date' }, page);
  }

  async getSearch(query: string, page = 1): Promise<SearchResult> {
    const params: Record<string, string> = { orderby: 'date' };
    if (query.trim()) params.search = query.trim();
    return this.postPage(params, page);
  }

  private async fetchPost(mangaUrl: string): Promise<PostDto | null> {
    const full = new URL(this.absUrl(mangaUrl));
    const postId = full.searchParams.get('post_id');
    if (postId) {
      const response = await this.get(this.apiUrl({ rest_route: `/wp/v2/posts/${postId}`, _embed: '1' }));
      return this.normalizePosts(response.data)[0] ?? null;
    }
    const slug = this.slugFromPath(full.pathname);
    if (!slug) return null;
    const posts = await this.parsePosts({ _embed: '1', slug });
    return posts[0] ?? null;
  }

  async getMangaDetails(mangaUrl: string): Promise<Partial<Manga>> {
    const post = await this.fetchPost(mangaUrl);
    if (!post?.title?.rendered) return {};
    const manga = this.toManga(post);
    if (!manga) return {};
    return { ...manga, description: this.htmlToText(post.content?.rendered) || undefined };
  }

  async getChapterList(mangaUrl: string): Promise<Chapter[]> {
    const post = await this.fetchPost(mangaUrl);
    if (!post) return [];
    const path = this.linkPath(post.link);
    if (path === '/') return [];
    const parsedDate = post.date ? new Date(`${post.date}Z`).getTime() : 0;
    return [
      {
        name: 'Gallery',
        url: this.absUrl(path),
        chapterNumber: 1,
        dateUpload: Number.isFinite(parsedDate) ? parsedDate : 0,
      },
    ];
  }

  async getPageList(chapterUrl: string): Promise<Page[]> {
    const post = await this.fetchPost(chapterUrl);
    if (!post) return [];
    return this.extractImageUrls(post.content?.rendered).map((imageUrl, index) => ({ index, imageUrl }));
  }
}

export default FourKHDScraper;
