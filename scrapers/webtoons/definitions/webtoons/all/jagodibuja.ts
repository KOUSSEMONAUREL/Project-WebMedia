import * as cheerio from 'cheerio';
import type { Cheerio } from 'cheerio';
import type { Element } from 'domhandler';
import { BaseScraper } from '../../../engine/base';
import type { Chapter, Manga, Page, SearchResult } from '../../../engine/types';

interface Rendered {
  rendered: string;
}

interface Post {
  date_gmt: string;
  modified: string;
  link: string;
  title: Rendered;
  content?: Rendered;
}

interface Comic {
  url: string;
  title: string;
  cover: string;
  lang: 'en' | 'es';
  category?: number;
  post?: string;
  strips?: boolean;
}

const COMICS: Comic[] = [
  {
    url: '/web-comic-living-with-hipstergirl-and-gamergirl-en/',
    title: 'Living with Hipstergirl and Gamergirl',
    cover: '2022/09/seccion-living-with-Hipster-1.png',
    lang: 'en',
    category: 28,
    strips: true,
  },
  {
    url: '/comic-lwhg-pag-1-english/',
    title: 'Living with Erika and Sophie',
    cover: '2026/10/fpface.webp',
    lang: 'en',
    post: 'comic-lwhg-pag-1-english',
  },
  {
    url: '/living-with-hipster-and-gamer-girl-es/',
    title: 'Living with Hipstergirl and Gamergirl',
    cover: '2022/09/seccion-living-with-Hipster.png',
    lang: 'es',
    category: 7,
    strips: true,
  },
  {
    url: '/comic-lwhg/',
    title: 'Living with Erika and Sophie',
    cover: '2026/10/fpface.webp',
    lang: 'es',
    post: 'comic-lwhg',
  },
  {
    url: '/diario-magico/',
    title: 'Diario mágico',
    cover: '2022/09/seccion-diario-magico.png',
    lang: 'es',
    category: 27,
  },
];

const STRIP_IMAGE = /^(\d+)(en)?(?:-\d+(?:x\d+)?)*\.\w+$/i;
const IMAGE_LINK = /\.(?:jpe?g|png|webp)(?:[?#]|$)/i;

function decodeEntities(value: string): string {
  return cheerio.load(value).text();
}

function parseGmtDate(value: string | undefined): number | undefined {
  if (!value) return undefined;
  const parsed = Date.parse(/(?:Z|[+-]\d{2}:?\d{2})$/.test(value) ? value : `${value}Z`);
  return Number.isFinite(parsed) ? parsed : undefined;
}

export class JagoDibujaScraper extends BaseScraper {
  readonly name = 'Jago Dibuja';
  readonly baseUrl = 'https://jagodibuja.com';
  readonly lang = 'all';

  private toManga(comic: Comic): Manga {
    return {
      title: comic.title,
      url: comic.url,
      thumbnailUrl: `${this.baseUrl}/wp-content/uploads/${comic.cover}`,
      author: 'Jago',
      artist: 'Jago',
      lang: comic.lang,
    };
  }

  private findComic(mangaUrl: string): Comic | undefined {
    try {
      const pathname = new URL(mangaUrl, this.baseUrl).pathname;
      return COMICS.find(comic => comic.url === pathname);
    } catch {
      return undefined;
    }
  }

  private async getJson(url: string): Promise<{ posts: Post[]; totalPages: number }> {
    const response = await this.get(url, {
      headers: {
        Accept: 'application/json',
        'X-Requested-With': 'XMLHttpRequest',
      },
    });
    if (typeof response.data === 'string') {
      throw new Error(`${this.name}: site returned an HTML check page instead of JSON`);
    }
    const totalPages = Number(response.headers['x-wp-totalpages'] ?? 1);
    return {
      posts: response.data as Post[],
      totalPages: Number.isFinite(totalPages) && totalPages > 0 ? totalPages : 1,
    };
  }

  private async posts(
    query: Array<[string, string]>,
    fields = 'date_gmt,modified,link,title',
  ): Promise<Post[]> {
    const posts: Post[] = [];
    let page = 1;
    let totalPages = 1;
    do {
      const params = new URLSearchParams();
      for (const [name, value] of query) params.append(name, value);
      params.append('_fields', fields);
      params.append('per_page', '100');
      params.append('page', String(page));
      const result = await this.getJson(`${this.baseUrl}/wp-json/wp/v2/posts?${params.toString()}`);
      totalPages = result.totalPages;
      posts.push(...result.posts);
      page += 1;
    } while (page <= totalPages);
    return posts;
  }

  private toChapter(post: Post, name?: string): Chapter {
    return {
      name: name ?? decodeEntities(post.title.rendered),
      url: new URL(post.link).pathname,
      dateUpload: parseGmtDate(post.date_gmt),
    };
  }

  private async newStrips(after: string, lang: 'en' | 'es'): Promise<Chapter[]> {
    const numbers = new Set<string>();
    const posts = await this.posts(
      [['search', 'LWHG'], ['after', after]],
      'date_gmt,modified,link,title,content',
    );
    const result: Chapter[] = [];
    for (const post of posts) {
      const $ = cheerio.load(post.content?.rendered ?? '');
      const image = $('img').first().attr('src') ?? '';
      const match = STRIP_IMAGE.exec(image.substring(image.lastIndexOf('/') + 1));
      if (!match) continue;
      const number = match[1];
      const english = Boolean(match[2]);
      if (english !== (lang === 'en') || numbers.has(number)) continue;
      numbers.add(number);
      result.push(this.toChapter(post, lang === 'en' ? `LWHG comic #${number}` : `LWHG tira #${number}`));
    }
    return result;
  }

  private async chaptersFor(comic: Comic): Promise<Chapter[]> {
    if (comic.post) {
      const posts = await this.posts([['slug', comic.post]]);
      return posts.map(post => this.toChapter(post));
    }
    if (comic.category === undefined) return [];
    const parts = await this.posts([
      ['categories[terms]', String(comic.category)],
      ['categories[include_children]', 'true'],
    ]);
    const strips = comic.strips && parts.length > 0
      ? await this.newStrips(parts.reduce((latest, post) => post.modified > latest ? post.modified : latest, ''), comic.lang)
      : [];
    const chapters = [...strips, ...parts.map(post => this.toChapter(post))].reverse();
    chapters.forEach((chapter, index) => {
      chapter.chapterNumber = index + 1;
    });
    return chapters;
  }

  private largestImage(img: Cheerio<Element>): string {
    const srcset = img.attr('srcset') ?? '';
    const anchor = img.closest('a[href]');
    const href = anchor.attr('href');
    if (href && IMAGE_LINK.test(href)) {
      const filename = href.substring(href.lastIndexOf('/') + 1);
      if (!srcset.includes(filename)) return new URL(href, this.baseUrl).href;
    }
    const candidates = srcset.split(',')
      .map(entry => entry.trim().split(/\s+/))
      .filter(parts => parts.length === 2)
      .map(parts => ({
        url: parts[0],
        width: Number.parseInt(parts[1].replace(/w$/i, ''), 10) || 0,
      }));
    if (candidates.length > 0) {
      candidates.sort((a, b) => b.width - a.width);
      return new URL(candidates[0].url, this.baseUrl).href;
    }
    return new URL(img.attr('src') ?? '', this.baseUrl).href;
  }

  override async getPopular(): Promise<SearchResult> {
    return { mangas: COMICS.map(comic => this.toManga(comic)), hasNextPage: false };
  }

  override async getSearch(query: string): Promise<SearchResult> {
    const byUrl = this.findComic(query.trim());
    if (byUrl) return { mangas: [this.toManga(byUrl)], hasNextPage: false };
    const needle = query.trim().toLowerCase();
    return {
      mangas: COMICS
        .filter(comic => comic.title.toLowerCase().includes(needle))
        .map(comic => this.toManga(comic)),
      hasNextPage: false,
    };
  }

  override async getMangaDetails(mangaUrl: string): Promise<Partial<Manga>> {
    const comic = this.findComic(mangaUrl);
    return comic ? this.toManga(comic) : {};
  }

  override async getChapterList(mangaUrl: string): Promise<Chapter[]> {
    const comic = this.findComic(mangaUrl);
    return comic ? this.chaptersFor(comic) : [];
  }

  override async getPageList(chapterUrl: string): Promise<Page[]> {
    const pathname = new URL(chapterUrl, this.baseUrl).pathname;
    const slug = pathname.replace(/\/+$/, '').substring(pathname.replace(/\/+$/, '').lastIndexOf('/') + 1);
    const posts = await this.posts(
      [['slug', slug]],
      'date_gmt,modified,link,title,content',
    );
    if (posts.length === 0) return [];
    const $ = cheerio.load(posts[0].content?.rendered ?? '');
    const pages: Page[] = [];
    $('img').each((_, element) => {
      pages.push({
        index: pages.length,
        imageUrl: this.largestImage($(element)),
      });
    });
    return pages;
  }
}
