import type { CheerioAPI } from 'cheerio';
import { BaseScraper } from '../../../engine/base';
import type { Chapter, Manga, Page, SearchResult } from '../../../engine/types';

interface Term {
  id?: string;
  name?: string;
}

const SEARCH_KEYS: Record<string, string> = {
  tags: 'qt_key',
  artists: 'qa_key',
  characters: 'qc_key',
  parodies: 'qp_key',
  metadatas: 'qm_key',
};

export class KusowankaScraper extends BaseScraper {
  readonly name = 'Kusowanka';
  readonly baseUrl = 'https://kusowanka.com';
  readonly lang = 'all';

  private words(value: string): string {
    return value.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
  }

  private unescapeEntities(value: string): string {
    return this.$(value).root().text().trim();
  }

  private async findTerm(type: string, name: string): Promise<string | null> {
    const words = this.words(name);
    const lookupName = words
      .split(' ')
      .filter(word => word.length > 2)
      .join(' ');
    const url = new URL(`${this.baseUrl}/inc/search.php`);
    url.searchParams.set('type', type);
    url.searchParams.set('name', lookupName);
    const response = await this.get(url.toString(), {
      headers: { 'X-Requested-With': 'XMLHttpRequest' },
    });
    let data: unknown = response.data;
    if (typeof data === 'string') {
      try {
        data = JSON.parse(data) as unknown;
      } catch {
        return null;
      }
    }
    if (!Array.isArray(data)) return null;
    for (const item of data) {
      if (!item || typeof item !== 'object') continue;
      const term = item as Term;
      if (typeof term.id !== 'string' || typeof term.name !== 'string') continue;
      if (this.words(this.unescapeEntities(term.name)) === words) return term.id;
    }
    return null;
  }

  private postIdFromUrl(url: string): string {
    const segments = new URL(url, `${this.baseUrl}/`).pathname.split('/').filter(Boolean);
    const index = segments.indexOf('post');
    if (index >= 0) return segments[index + 1] ?? '';
    return segments.length > 1 ? segments[1] : '';
  }

  private postUrl(id: string): string {
    return `${this.baseUrl}/post/${id}/`;
  }

  private postImage($: CheerioAPI): string | undefined {
    if ($('.post_image .alert').length > 0) return undefined;
    const image = $('.preview_image img').first();
    if (image.length === 0) return undefined;
    const source = image.attr('data-src') ?? image.attr('src');
    return source ? this.absUrl(source) : undefined;
  }

  private postMangas($: CheerioAPI, listSelector: string): Manga[] {
    const mangas: Manga[] = [];
    $(`${listSelector} > .box_thumb:not(.blacklisted):not(:has(.box_preview.mp4))`).each((_, element) => {
      const item = $(element);
      const href = item.find('a').first().attr('href');
      if (!href) return;
      const segments = new URL(this.absUrl(href)).pathname.split('/').filter(Boolean);
      const id = segments[1] ?? segments[segments.length - 1] ?? '';
      if (!id) return;
      const background = item.find('[data-bg]').first().attr('data-bg');
      mangas.push({
        title: `Post ${id}`,
        url: this.postUrl(id),
        thumbnailUrl: background ? this.absUrl(background) : '',
        lang: this.lang,
      });
    });
    return mangas;
  }

  private async getPostList(url: string): Promise<SearchResult> {
    const response = await this.get(url);
    const $ = this.$(String(response.data));
    return {
      mangas: this.postMangas($, '.box_thumbs'),
      hasNextPage: $('.pagination li:last-child:not(.disabled)').length > 0,
    };
  }

  async getPopular(page = 1): Promise<SearchResult> {
    return this.getPostList(`${this.baseUrl}/?page=${page}`);
  }

  async getSearch(query: string, page = 1): Promise<SearchResult> {
    const url = new URL(`${this.baseUrl}/search/`);
    const fields: Array<[string, string]> = [['tags', query]];
    for (const [type, text] of fields) {
      const ids: string[] = [];
      for (const term of text.split(',').map(value => value.trim()).filter(Boolean)) {
        const excluded = term.startsWith('-');
        const name = excluded ? term.slice(1).trim() : term;
        const id = await this.findTerm(type, name);
        if (id === null) return { mangas: [], hasNextPage: false };
        ids.push(`${excluded ? '-' : '+'}${id},`);
      }
      const key = SEARCH_KEYS[type];
      if (key) url.searchParams.set(key, ids.join(''));
    }
    url.searchParams.set('page', String(page));
    return this.getPostList(url.toString());
  }

  private parseDetails(html: string, mangaUrl: string): Partial<Manga> {
    const $ = this.$(html);
    const id = this.postIdFromUrl(mangaUrl);
    if (!id) return {};
    const artists = $('.artists_list a')
      .map((_, link) => $(link).text().trim())
      .get()
      .filter(Boolean);
    const genres = $('.tags_list a')
      .map((_, link) => $(link).text().trim())
      .get()
      .filter(Boolean);
    const parodies = $('.parodies_list a')
      .map((_, link) => $(link).text().trim())
      .get()
      .filter(Boolean);
    const characters = $('.characters_list a')
      .map((_, link) => $(link).text().trim())
      .get()
      .filter(Boolean);
    const descriptionParts: string[] = [];
    if (parodies.length > 0) descriptionParts.push(`Parodies: ${parodies.join(', ')}`);
    if (characters.length > 0) descriptionParts.push(`Characters: ${characters.join(', ')}`);
    const artist = artists.join(', ') || undefined;
    return {
      title: `Post ${id}`,
      url: this.postUrl(id),
      thumbnailUrl: this.postImage($) ?? '',
      lang: this.lang,
      author: artist,
      artist,
      genre: genres.join(', ') || undefined,
      description: descriptionParts.join('\n\n') || undefined,
      status: 0,
    };
  }

  async getMangaDetails(mangaUrl: string): Promise<Partial<Manga>> {
    const response = await this.get(mangaUrl);
    return this.parseDetails(String(response.data), this.absUrl(mangaUrl));
  }

  async getChapterList(mangaUrl: string): Promise<Chapter[]> {
    const id = this.postIdFromUrl(mangaUrl);
    if (!id) return [];
    return [
      {
        name: 'Post',
        url: this.postUrl(id),
      },
    ];
  }

  async getPageList(chapterUrl: string): Promise<Page[]> {
    const response = await this.get(chapterUrl);
    const $ = this.$(String(response.data));
    const image = this.postImage($);
    if (!image) return [];
    let imageUrl = image;
    const originalType = $('button.expand').first().attr('data-type');
    if (originalType) {
      const dot = imageUrl.lastIndexOf('.');
      const basePart = dot >= 0 ? imageUrl.slice(0, dot) : imageUrl;
      imageUrl = `${basePart.replace('/samples/', '/original/')}.${originalType}`;
    }
    return [{ imageUrl, index: 0 }];
  }
}

export default KusowankaScraper;
