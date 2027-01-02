import { BaseScraper } from '../../../engine/base';
import type { Chapter, Manga, Page, SearchResult } from '../../../engine/types';

interface Rendered {
  rendered?: string;
}

interface PostDto {
  id: number;
  title?: Rendered;
  tags?: number[];
  date_gmt?: string;
  content?: Rendered;
  jetpack_featured_media_url?: string;
  _embedded?: Record<string, unknown>;
}

interface Download {
  name: string;
  links: string[];
}

const COMIC_CATEGORIES = '2,3,212';
const WEEKLY_PACK_TAG = 8622;
const PER_PAGE = 30;
const XHR_HEADERS = {
  Accept: 'application/json, text/plain, */*',
  'Sec-Fetch-Dest': 'empty',
  'Sec-Fetch-Mode': 'cors',
  'Sec-Fetch-Site': 'same-origin',
};
const READABLE_LINKS = ['DOWNLOAD NOW', 'MAIN SERVER', 'MIRROR DOWNLOAD', 'PIXELDRAIN'];
const ISSUE_REGEX = /#(\d+(?:\.\d+)?)(?![\d.,]| [–-] \d)/;
const SUMMARY_FIELDS = 'id,title,tags,jetpack_featured_media_url';
const FULL_FIELDS = 'id,title,tags,date_gmt,content,jetpack_featured_media_url,_links,_embedded';

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

export class GetComicsScraper extends BaseScraper {
  readonly name = 'GetComics';
  readonly baseUrl = 'https://getcomics.org';
  readonly lang = 'en';

  private async fetchPosts(params: Record<string, string | number>): Promise<{ posts: PostDto[]; totalPages: number }> {
    const res = await this.get(`${this.baseUrl}/wp-json/wp/v2/posts`, {
      params,
      headers: XHR_HEADERS,
    });
    const posts = Array.isArray(res.data) ? res.data as PostDto[] : [];
    const totalPages = Number(res.headers['x-wp-totalpages'] ?? 1);
    return { posts, totalPages: Number.isFinite(totalPages) ? totalPages : 1 };
  }

  private decode(value: string | undefined): string {
    if (!value) return '';
    return this.$(`<div>${value}</div>`).text().trim();
  }

  private cover(post: PostDto): string {
    return (post.jetpack_featured_media_url || '').split('?')[0] || '';
  }

  private toManga(post: PostDto): Manga | null {
    const title = this.decode(post.title?.rendered);
    if (!title || !Number.isFinite(post.id)) return null;
    return {
      title,
      url: String(post.id),
      thumbnailUrl: this.cover(post),
      lang: this.lang,
    };
  }

  private parseDate(value: string | undefined): number | undefined {
    if (!value) return undefined;
    const text = /(?:Z|[+-]\d\d:?\d\d)$/.test(value) ? value : `${value}Z`;
    const parsed = Date.parse(text);
    return Number.isFinite(parsed) ? parsed : undefined;
  }

  private postTerms(post: PostDto): string[] {
    const embedded = isRecord(post._embedded) ? post._embedded : {};
    const groups = Array.isArray(embedded['wp:term']) ? embedded['wp:term'] : [];
    const names: string[] = [];
    for (const group of groups) {
      if (!Array.isArray(group)) continue;
      for (const term of group) {
        if (!isRecord(term) || typeof term.name !== 'string') continue;
        const name = this.decode(term.name);
        if (name) names.push(name);
      }
    }
    return [...new Set(names)];
  }

  private descriptionFromContent(html: string): string {
    const $ = this.$(html);
    const parts: string[] = [];
    const heading = $('h2').first();
    if (heading.length > 0) {
      let current = heading.next();
      while (current.length > 0 && !current.is('h2')) {
        if (current.is('p')) {
          const text = current.text().replace(/\s+/g, ' ').trim();
          if (text && !/DOWNLOAD NOW|LANGUAGE\s*:|IMAGE FORMAT\s*:|SIZE\s*:/i.test(text)) parts.push(text);
        }
        current = current.next();
      }
    }
    if (parts.length === 0) {
      $('p').each((_, element) => {
        const text = $(element).text().replace(/\s+/g, ' ').trim();
        if (text && !/DOWNLOAD NOW|LANGUAGE\s*:|IMAGE FORMAT\s*:|SIZE\s*:/i.test(text)) parts.push(text);
      });
    }
    return parts.join('\n\n');
  }

  private downloads(post: PostDto): Download[] {
    const $ = this.$(post.content?.rendered ?? '');
    const sections: Array<{ name: string; links: Map<string, string> }> = [];
    $('p:contains(Language :), li, a[href*=/dls/]').each((_, element) => {
      const node = $(element);
      if (node.is('p')) {
        const name = node.find('strong').first().text().trim() || 'Download';
        sections.push({ name, links: new Map() });
        return;
      }
      if (node.is('li')) {
        const firstLink = node.find('a').first();
        let label = node.text().replace(/\s+/g, ' ').trim();
        if (firstLink.length > 0) {
          const linkText = firstLink.text().trim();
          if (linkText) label = label.slice(0, label.indexOf(linkText)).trim();
        }
        label = label.replace(/[:\s]+$/, '');
        sections.push({ name: label || 'Download', links: new Map() });
        return;
      }
      const href = node.attr('href') || '';
      if (!href) return;
      const current = sections[sections.length - 1];
      if (!current) return;
      const key = (node.attr('title') || node.text()).trim().toUpperCase();
      current.links.set(key, href);
    });

    return sections.flatMap((section) => {
      const links = READABLE_LINKS
        .map((label) => section.links.get(label))
        .filter((link): link is string => typeof link === 'string' && link.length > 0);
      return links.length > 0 ? [{ name: section.name, links }] : [];
    });
  }

  private chaptersFromPost(post: PostDto): Chapter[] {
    const id = String(post.id);
    const downloads = this.downloads(post);
    const title = this.decode(post.title?.rendered);
    const date = this.parseDate(post.date_gmt);
    const chapters = downloads.map((download, index) => {
      const issueSource = downloads.length === 1 ? title : download.name;
      const issue = ISSUE_REGEX.exec(issueSource);
      const number = issue ? Number(issue[1]) : undefined;
      return {
        name: downloads.length === 1 ? 'Chapter' : download.name,
        url: `${id}/${index}`,
        chapterNumber: Number.isFinite(number) ? number : undefined,
        dateUpload: date,
      };
    });
    return chapters.reverse();
  }

  private postIdFromUrl(url: string): string | null {
    const trimmed = url.trim();
    if (/^\d+$/.test(trimmed)) return trimmed;
    try {
      const parsed = new URL(trimmed, this.baseUrl);
      const p = parsed.searchParams.get('p');
      if (p && /^\d+$/.test(p)) return p;
      const match = /\/(\d+)\/?$/.exec(parsed.pathname);
      return match ? match[1] : null;
    } catch {
      return null;
    }
  }

  private async fetchFullPost(id: string): Promise<PostDto | null> {
    const { posts } = await this.fetchPosts({
      include: id,
      per_page: 1,
      _embed: 'wp:term',
      _fields: FULL_FIELDS,
    });
    return posts.find((post) => String(post.id) === id) ?? posts[0] ?? null;
  }

  private async fetchPostList(page: number, query: string): Promise<SearchResult> {
    const params: Record<string, string | number> = {
      categories: COMIC_CATEGORIES,
      tags_exclude: WEEKLY_PACK_TAG,
      page,
      per_page: PER_PAGE,
      _fields: SUMMARY_FIELDS,
    };
    if (query) {
      params.search = query;
      params.orderby = 'relevance';
    }
    const { posts, totalPages } = await this.fetchPosts(params);
    const mangas = posts.map((post) => this.toManga(post)).filter((manga): manga is Manga => manga !== null);
    return { mangas, hasNextPage: page < totalPages };
  }

  async getPopular(page = 1): Promise<SearchResult> {
    return this.fetchPostList(page, '');
  }

  async getSearch(query: string, page = 1): Promise<SearchResult> {
    return this.fetchPostList(page, query.trim());
  }

  async getMangaDetails(mangaUrl: string): Promise<Partial<Manga>> {
    const id = this.postIdFromUrl(mangaUrl);
    if (!id) return { url: mangaUrl, lang: this.lang };
    const post = await this.fetchFullPost(id);
    if (!post) return { url: id, lang: this.lang };
    const title = this.decode(post.title?.rendered);
    const genres = this.postTerms(post);
    const description = this.descriptionFromContent(post.content?.rendered ?? '');
    return {
      title: title || undefined,
      url: id,
      thumbnailUrl: this.cover(post),
      description: description || undefined,
      genre: genres.length > 0 ? genres.join(', ') : undefined,
      status: 0,
      lang: this.lang,
    };
  }

  async getChapterList(mangaUrl: string): Promise<Chapter[]> {
    const id = this.postIdFromUrl(mangaUrl);
    if (!id) return [];
    const post = await this.fetchFullPost(id);
    if (!post) return [];
    return this.chaptersFromPost(post);
  }

  async getPageList(_chapterUrl: string): Promise<Page[]> {
    throw new Error(`${this.name}: CBZ and PDF page extraction is not implemented`);
  }
}

export default GetComicsScraper;
