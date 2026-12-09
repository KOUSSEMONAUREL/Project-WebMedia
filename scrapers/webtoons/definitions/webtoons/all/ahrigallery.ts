import { BaseScraper } from '../../../engine/base';
import type { Manga, Chapter, Page, SearchResult, MangaStatus } from '../../../engine/types';

const GENRE_TYPES = ['female', 'male', 'mixed', 'other'];

interface ComicTag {
  type: string;
  name: string;
}

interface ComicName {
  name: string;
}

interface ComicImage {
  sort: string;
  extension: string;
}

interface ComicData {
  comic_id: string;
  title: string;
  title_jp?: string | null;
  num_fav?: string | null;
  score?: string | null;
  turnout?: string | null;
  post_date?: string | null;
  imgs?: ComicImage[];
  tags?: ComicTag[];
  category?: ComicName[];
  language?: ComicName[];
}

interface ReaderImage {
  sort: string;
  extension: string;
}

function extractJsonObject(html: string, marker: string): string | null {
  const start = html.indexOf(marker);
  if (start === -1) return null;
  const begin = html.indexOf('{', start + marker.length);
  if (begin === -1) return null;
  let depth = 0;
  let inString = false;
  let escaped = false;
  for (let i = begin; i < html.length; i++) {
    const ch = html[i];
    if (inString) {
      if (escaped) escaped = false;
      else if (ch === '\\') escaped = true;
      else if (ch === '"') inString = false;
      continue;
    }
    if (ch === '"') inString = true;
    else if (ch === '{') depth++;
    else if (ch === '}') {
      depth--;
      if (depth === 0) return html.slice(begin, i + 1);
    }
  }
  return null;
}

export class AhriGalleryScraper extends BaseScraper {
  readonly name = 'Ahri Gallery';
  readonly baseUrl = 'https://ahri-gallery.com';
  readonly lang = 'all';

  private listUrl(page: number, sort: string): string {
    const url = new URL(`${this.baseUrl}/index.php`);
    url.searchParams.set('route', 'comic/list');
    url.searchParams.set('sort', sort);
    url.searchParams.set('order', 'DESC');
    url.searchParams.set('page', String(page));
    return url.toString();
  }

  async getPopular(page = 1): Promise<SearchResult> {
    const res = await this.get(this.listUrl(page, 'fav'), { headers: { Cookie: 'lang_filter=All' } });
    return this.parseGalleryList(res.data);
  }

  async getLatest(page = 1): Promise<SearchResult> {
    const res = await this.get(this.listUrl(page, 'default'), { headers: { Cookie: 'lang_filter=All' } });
    return this.parseGalleryList(res.data);
  }

  async getSearch(query: string, page = 1): Promise<SearchResult> {
    const url = new URL(this.listUrl(page, 'fav'));
    const term = query.trim();
    if (!term) return this.getPopular(page);
    url.searchParams.set('search_key', term);
    const res = await this.get(url.toString(), { headers: { Cookie: 'lang_filter=All' } });
    return this.parseGalleryList(res.data);
  }

  private parseGalleryList(html: string): SearchResult {
    const $ = this.$(html);
    const mangas: Manga[] = [];
    $('.gallery-group').each((_i, el) => {
      const $el = $(el);
      const link = $el.find('h5.title a').first();
      const href = link.attr('href');
      if (!href) return;
      const thumb = $el.find('.image-inner img').first().attr('src') ?? '';
      mangas.push({
        title: (link.attr('title') ?? link.text()).trim(),
        url: this.stripDomain(href),
        thumbnailUrl: thumb ? this.absUrl(thumb) : '',
        lang: this.lang,
        status: 0,
      });
    });
    const hasNextPage = $('.pagination a')
      .toArray()
      .some(el => $(el).text().trim() === '>');
    return { mangas, hasNextPage };
  }

  async getMangaDetails(mangaUrl: string): Promise<Partial<Manga>> {
    const articleUrl = this.absUrl(mangaUrl);
    const res = await this.get(articleUrl, { headers: { Cookie: 'lang_filter=All' } });
    const html = String(res.data);
    const $ = this.$(html);
    const comic = this.parseComicData(html);
    const cover = $('.gallery_card img').first().attr('src') ?? $('meta[property="og:image"]').first().attr('content') ?? '';
    if (!comic) {
      return {
        title: $('.gallery_title').first().text().trim(),
        url: this.stripDomain(mangaUrl),
        thumbnailUrl: cover ? this.absUrl(cover) : '',
        lang: this.lang,
      };
    }
    const tags = comic.tags ?? [];
    const tagNames = new Map<string, string[]>();
    for (const tag of tags) {
      const list = tagNames.get(tag.type) ?? [];
      if (!list.includes(tag.name)) list.push(tag.name);
      tagNames.set(tag.type, list);
    }
    const categories = (comic.category ?? []).map(item => item.name);
    const genre = [...categories, ...GENRE_TYPES.flatMap(type => tagNames.get(type) ?? [])]
      .filter(Boolean)
      .join(', ');
    const author = (tagNames.get('group') ?? tagNames.get('artist') ?? []).join(', ');
    const artist = (tagNames.get('artist') ?? []).join(', ');
    const language = comic.language?.[0]?.name ?? '';
    const pages = comic.imgs?.length ?? 0;
    const descriptionParts = [
      language ? `Language: ${language}` : '',
      `Pages: ${pages}`,
      comic.num_fav ? `Favorites: ${comic.num_fav}` : '',
    ].filter(Boolean);
    return {
      title: comic.title_jp || comic.title,
      url: this.stripDomain(mangaUrl),
      thumbnailUrl: cover ? this.absUrl(cover) : '',
      author: author || undefined,
      artist: artist || undefined,
      genre: genre || undefined,
      description: descriptionParts.join('\n'),
      status: 0 as MangaStatus,
      lang: this.lang,
    };
  }

  private parseComicData(html: string): ComicData | null {
    const json = extractJsonObject(html, 'var comic_data = ');
    if (!json) return null;
    try {
      return JSON.parse(json) as ComicData;
    } catch {
      return null;
    }
  }

  async getChapterList(mangaUrl: string): Promise<Chapter[]> {
    const articleUrl = this.absUrl(mangaUrl);
    const res = await this.get(articleUrl, { headers: { Cookie: 'lang_filter=All' } });
    const comic = this.parseComicData(String(res.data));
    return [
      {
        name: 'Gallery',
        url: this.stripDomain(mangaUrl),
        chapterNumber: 1,
        dateUpload: this.parsePostDate(comic?.post_date),
      },
    ];
  }

  private parsePostDate(value: string | null | undefined): number | undefined {
    if (!value) return undefined;
    const ms = Date.parse(`${value.replace(' ', 'T')}Z`);
    return Number.isNaN(ms) ? undefined : ms;
  }

  async getPageList(chapterUrl: string): Promise<Page[]> {
    const articleUrl = this.absUrl(chapterUrl);
    const article = await this.get(articleUrl, { headers: { Cookie: 'lang_filter=All' } });
    const $ = this.$(article.data);
    const readerHref = $('a[href*=route=comic/reader]').first().attr('href');
    if (!readerHref) return [];
    const readerUrl = new URL(readerHref, articleUrl).toString();
    const reader = await this.get(readerUrl, { headers: { Cookie: 'lang_filter=All' } });
    const html = String(reader.data);
    const listMatch = /Image_List\s*=\s*(\[[\s\S]*?\]);/.exec(html);
    const serversMatch = /var IMAGE_SERVER\s*=\s*(\{[\s\S]*?\});/.exec(html);
    const serverIdMatch = /var image_server_id\s*=\s*(\d+)/.exec(html);
    const folderMatch = /var IMAGE_FOLDER\s*=\s*"([^"]*)"/.exec(html);
    if (!listMatch || !serversMatch || !serverIdMatch || !folderMatch) return [];
    const images = JSON.parse(listMatch[1]) as ReaderImage[];
    const serversById = JSON.parse(serversMatch[1]) as Record<string, string[]>;
    const servers = serversById[serverIdMatch[1]] ?? [];
    if (servers.length === 0) return [];
    const folder = folderMatch[1];
    return images.map((image, index) => {
      const extension = ['gif', 'webp', 'avif'].includes(image.extension.toLowerCase())
        ? image.extension.toLowerCase()
        : 'jpg';
      const server = servers[index % servers.length];
      const path = `${server}${folder}${image.sort}.${extension}`;
      return { index, imageUrl: path.startsWith('//') ? `https:${path}` : path };
    });
  }

  private stripDomain(href: string): string {
    try {
      const url = new URL(href, this.baseUrl);
      return url.pathname + url.search;
    } catch {
      return href;
    }
  }
}
