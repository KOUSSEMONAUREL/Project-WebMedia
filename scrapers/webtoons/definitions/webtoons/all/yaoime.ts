import { createDecipheriv, createHash, createHmac } from 'node:crypto';
import { BaseScraper } from '../../../engine/base';
import type { Chapter, Manga, Page, SearchResult } from '../../../engine/types';

const SIGN_KEY = '85cedf4fed3602c3a35c18010b502584dee9594708ba673052d562c7f2b1a9de';
const SEAL_KEY = '10dd8dff9911000f9286d3dfd8b9f72b3f763c2f783f89f5c384cff4a11988ac';
const IMAGE_WIDTHS = [90, 140, 200, 260, 360, 500, 720, 1000, 1400];

interface VariantDto {
  id: number;
  s: number;
  lang?: string | null;
  d?: number;
}

interface ChapterGroupDto {
  label: string;
  num?: number | null;
  numReal: number;
  vol?: number | null;
  createdAt: number;
  extra?: boolean;
  variants: VariantDto[];
}

interface ChapterListDto {
  groups: ChapterGroupDto[];
  sources: Record<string, string>;
}

interface SeriesLd {
  '@type'?: string;
  name?: string;
  url?: string;
  image?: string;
  genre?: string[];
  alternateName?: string[];
}

interface ReaderPageDto {
  ord?: number;
  hash: string;
  w?: number | null;
  ext?: string | null;
}

interface ReaderChapterDto {
  pages: ReaderPageDto[];
  sealed?: string | null;
}

interface SeriesSearchItem {
  id: number;
  name: string;
  shown?: string;
  cover?: string;
  mature?: boolean;
  meta?: string;
}

function stripQuery(url: string): string {
  try {
    const parsed = new URL(url);
    parsed.search = '';
    return parsed.toString();
  } catch {
    return url.replace(/\?.*$/, '');
  }
}

function decodeNextFlight(html: string): string {
  let decoded = '';
  const pattern = /self\.__next_f\.push\(\[1,("(?:\\.|[^"\\])*")\]\)/g;
  let match: RegExpExecArray | null;
  while ((match = pattern.exec(html)) !== null) {
    try {
      decoded += JSON.parse(match[1]) as string;
    } catch {
      continue;
    }
  }
  return decoded;
}

function extractBalanced(text: string, start: number, open: string, close: string): { value: string; end: number } | null {
  if (start < 0 || text[start] !== open) return null;
  let depth = 0;
  let inString = false;
  let escaped = false;
  for (let index = start; index < text.length; index += 1) {
    const char = text[index];
    if (inString) {
      if (escaped) escaped = false;
      else if (char === '\\') escaped = true;
      else if (char === '"') inString = false;
      continue;
    }
    if (char === '"') {
      inString = true;
      continue;
    }
    if (char === open) depth += 1;
    else if (char === close) {
      depth -= 1;
      if (depth === 0) return { value: text.slice(start, index + 1), end: index + 1 };
    }
  }
  return null;
}

function extractChapterList(html: string): ChapterListDto | null {
  const decoded = decodeNextFlight(html);
  let cursor = 0;
  while (cursor < decoded.length) {
    const keyIndex = decoded.indexOf('"groups":', cursor);
    if (keyIndex < 0) break;
    const arrayStart = decoded.indexOf('[', keyIndex + 9);
    const array = arrayStart >= 0 ? extractBalanced(decoded, arrayStart, '[', ']') : null;
    if (!array) {
      cursor = keyIndex + 9;
      continue;
    }
    try {
      const groups = JSON.parse(array.value) as ChapterGroupDto[];
      if (!Array.isArray(groups)) {
        cursor = array.end;
        continue;
      }
      let sources: Record<string, string> = {};
      const sourcesIndex = decoded.indexOf('"sources":', array.end);
      if (sourcesIndex >= 0 && sourcesIndex - array.end < 300) {
        const objectStart = decoded.indexOf('{', sourcesIndex + 10);
        const object = objectStart >= 0 ? extractBalanced(decoded, objectStart, '{', '}') : null;
        if (object) sources = JSON.parse(object.value) as Record<string, string>;
      }
      if (groups.length && Array.isArray(groups[0]?.variants)) {
        return { groups, sources };
      }
    } catch {
      cursor = array.end;
      continue;
    }
    cursor = array.end;
  }
  return null;
}

function unseal(sealed: string): string[] {
  const data = Buffer.from(sealed, 'base64url');
  const salt = data.subarray(0, 16);
  const iv = data.subarray(16, 28);
  const ciphertext = data.subarray(28);
  const key = createHash('sha256')
    .update(Buffer.concat([Buffer.from(SEAL_KEY, 'hex'), salt]))
    .digest();
  const tag = ciphertext.subarray(ciphertext.length - 16);
  const encrypted = ciphertext.subarray(0, ciphertext.length - 16);
  const decipher = createDecipheriv('aes-256-gcm', key, iv);
  decipher.setAuthTag(tag);
  const plain = Buffer.concat([decipher.update(encrypted), decipher.final()]).toString('utf8');
  const parsed = JSON.parse(plain) as { p?: string[] };
  return parsed.p ?? [];
}

export class YaoiMeScraper extends BaseScraper {
  readonly name = 'Yaoi.me';
  readonly baseUrl = 'https://yaoi.me';
  readonly lang = 'en';

  private parseBrowse(html: string): SearchResult {
    const $ = this.$(html);
    const covers = new Map<string, string>();
    $('a.tile').each((_, el) => {
      const link = $(el);
      const href = link.attr('href') || '';
      const image = link.find('img').first();
      const src = image.attr('src') || image.attr('data-src') || '';
      if (href && src) covers.set(href, stripQuery(this.absUrl(src)));
    });
    const mangas: Manga[] = [];
    $('a.card-title').each((_, el) => {
      const link = $(el);
      const href = link.attr('href') || '';
      const title = link.attr('title')?.trim() || link.text().trim();
      if (!href || !title) return;
      const cover = covers.get(href) || '';
      mangas.push({
        title,
        url: this.absUrl(href),
        thumbnailUrl: cover,
        lang: this.lang,
      });
    });
    const hasNextPage = $('nav a').toArray().some(el => $(el).text().trim().toLowerCase() === 'next');
    return { mangas, hasNextPage };
  }

  async getPopular(page = 1): Promise<SearchResult> {
    if (page < 1) return { mangas: [], hasNextPage: false };
    const res = await this.get(`${this.baseUrl}/rankings?page=${page}`);
    const $ = this.$(res.data);
    const covers = new Map<string, string>();
    const titles = new Map<string, string>();
    const order: string[] = [];
    $('a[href^="/series/"]').each((_, el) => {
      const link = $(el);
      const href = link.attr('href') || '';
      if (!href) return;
      if (!titles.has(href)) {
        titles.set(href, '');
        order.push(href);
      }
      const image = link.find('img').first();
      const src = image.attr('src') || image.attr('data-src') || '';
      if (src) covers.set(href, stripQuery(this.absUrl(src)));
      const title = link.attr('title')?.trim() || link.text().trim();
      if (title && !titles.get(href)) titles.set(href, title);
    });
    const mangas: Manga[] = [];
    for (const href of order) {
      const title = titles.get(href) || '';
      if (!title) continue;
      mangas.push({
        title,
        url: this.absUrl(href),
        thumbnailUrl: covers.get(href) || '',
        lang: this.lang,
      });
    }
    const hasNextPage = $('nav[aria-label="Pagination"] a').toArray().some(el => $(el).text().trim().toLowerCase() === 'next');
    return { mangas, hasNextPage };
  }

  async getLatest(page = 1): Promise<SearchResult> {
    if (page > 1) return { mangas: [], hasNextPage: false };
    const res = await this.get(`${this.baseUrl}/browse`);
    const result = this.parseBrowse(res.data as string);
    return { mangas: result.mangas, hasNextPage: false };
  }

  async getSearch(query: string, page = 1): Promise<SearchResult> {
    const term = query.trim();
    if (!term || page > 1) return { mangas: [], hasNextPage: false };
    const res = await this.get(`${this.baseUrl}/api/series-search?q=${encodeURIComponent(term)}`);
    const data = res.data as { items?: SeriesSearchItem[] };
    const mangas: Manga[] = (data.items ?? [])
      .filter(item => item && Number.isFinite(item.id) && (item.name || item.shown))
      .map(item => ({
        title: (item.name || item.shown || '').trim(),
        url: `${this.baseUrl}/series/${item.id}`,
        thumbnailUrl: item.cover ? stripQuery(this.absUrl(item.cover)) : '',
        lang: this.lang,
      }))
      .filter(item => item.title);
    return { mangas, hasNextPage: false };
  }

  private parseSeriesLd(html: string): SeriesLd | null {
    const $ = this.$(html);
    let found: SeriesLd | null = null;
    $('script[type="application/ld+json"]').each((_, el) => {
      if (found) return;
      try {
        const parsed = JSON.parse($(el).text()) as SeriesLd | SeriesLd[];
        const list = Array.isArray(parsed) ? parsed : [parsed];
        for (const item of list) {
          if (item && item['@type'] === 'ComicSeries') {
            found = item;
            break;
          }
        }
      } catch {
        return;
      }
    });
    return found;
  }

  async getMangaDetails(mangaUrl: string): Promise<Partial<Manga>> {
    const res = await this.get(mangaUrl);
    const html = res.data as string;
    const $ = this.$(html);
    const series = this.parseSeriesLd(html);
    const authors: string[] = [];
    const artists: string[] = [];
    const credits = $('h1').first().nextAll('div')
      .filter((_, el) => $(el).children('a[href^="/author/"]').length > 0)
      .first();
    let role = '';
    credits.contents().each((_, node) => {
      if (node.type === 'text') {
        const text = $(node).text().trim();
        if (text) role = text.toLowerCase();
        return;
      }
      if (node.type === 'tag' && 'name' in node && node.name === 'a') {
        const text = $(node).text().trim();
        if (role.includes('story')) authors.push(text);
        if (role.includes('art')) artists.push(text);
      }
    });
    const genres: string[] = [];
    $('a[href^="/genre/"], a[href^="/tag/"]').each((_, el) => {
      const text = $(el).text().trim();
      if (text) genres.push(text);
    });
    const statusLabel = $('dt').filter((_, el) => $(el).text().trim() === 'Status').first().next('dd').text().trim().toLowerCase();
    const statusMap: Record<string, Manga['status']> = {
      completed: 2,
      releasing: 1,
      hiatus: 3,
      cancelled: 3,
    };
    const synopsisSection = $('section').filter((_, el) => $(el).children('h2').text().trim() === 'Synopsis').first();
    const synopsis = synopsisSection.find('.prose-text').first().text().trim();
    const altTitles = series?.alternateName ?? [];
    const links: string[] = [];
    const linksSection = $('section').filter((_, el) => $(el).children('h2').text().trim() === 'Read or buy').first();
    linksSection.find('a[href]').each((_, el) => {
      const label = $(el).text().trim();
      const href = $(el).attr('href');
      if (label && href) links.push(`[${label}](${this.absUrl(href)})`);
    });
    const descriptionParts: string[] = [];
    if (synopsis) descriptionParts.push(synopsis);
    if (altTitles.length) descriptionParts.push(`Alternative titles:\n${altTitles.map(title => `- ${title}`).join('\n')}`);
    if (links.length) descriptionParts.push(`Links:\n${links.map(link => `- ${link}`).join('\n')}`);
    const cover = series?.image ? stripQuery(series.image) : '';
    const seriesId = new URL(mangaUrl).pathname.split('/').filter(Boolean)[1];
    return {
      title: series?.name?.trim() || $('h1').first().text().trim(),
      url: mangaUrl,
      thumbnailUrl: cover,
      lang: this.lang,
      author: authors.join(', ') || undefined,
      artist: artists.join(', ') || undefined,
      genre: [...new Set(genres)].join(', ') || undefined,
      status: statusMap[statusLabel] ?? 0,
      description: descriptionParts.join('\n\n') || undefined,
    };
  }

  async getChapterList(mangaUrl: string): Promise<Chapter[]> {
    const res = await this.get(mangaUrl);
    const list = extractChapterList(res.data as string);
    if (!list) return [];
    const chapters: Chapter[] = [];
    for (const group of list.groups) {
      for (const variant of group.variants ?? []) {
        const language = variant.lang || 'en';
        if (language.toLowerCase() !== this.lang) continue;
        const sourceName = list.sources[String(variant.s)] || String(variant.s);
        const numbered = group.numReal === 1 && typeof group.num === 'number';
        chapters.push({
          name: group.label,
          url: `${this.baseUrl}/chapter/${variant.s}/${variant.id}`,
          chapterNumber: numbered ? group.num ?? undefined : undefined,
          scanlator: sourceName,
          dateUpload: group.createdAt,
        });
      }
    }
    return chapters;
  }

  private async fetchReader(seriesId: number, chapterId: number, chapterUrl: string) {
    const path = `/api/reader/chapter?s=${seriesId}&c=${chapterId}`;
    const time = Date.now().toString();
    const signature = createHmac('sha256', Buffer.from(SIGN_KEY, 'hex'))
      .update(`${path} ${time}`)
      .digest('base64url');
    const res = await this.get(`${this.baseUrl}${path}`, {
      headers: {
        Accept: 'application/json',
        Referer: chapterUrl,
        'x-yf-t': time,
        'x-yf-s': signature,
      },
    });
    return (res.data as { chapter: ReaderChapterDto }).chapter;
  }

  async getPageList(chapterUrl: string): Promise<Page[]> {
    const segments = new URL(chapterUrl).pathname.split('/').filter(Boolean);
    const index = segments.indexOf('chapter');
    const seriesId = Number(segments[index + 1]);
    const chapterId = Number(segments[index + 2]);
    if (!Number.isFinite(seriesId) || !Number.isFinite(chapterId)) {
      throw new Error(`${this.name}: invalid chapter URL`);
    }
    const chapter = await this.fetchReader(seriesId, chapterId, chapterUrl);
    const hashes = chapter.sealed ? unseal(chapter.sealed) : chapter.pages.map(page => page.hash);
    return chapter.pages.map((page, index) => {
      const width = page.w && page.w > 0 ? IMAGE_WIDTHS.find(candidate => candidate >= page.w!) : undefined;
      const suffix = width ? `?w=${width}` : '';
      return {
        index,
        imageUrl: `${this.baseUrl}/i/p/${hashes[index] ?? page.hash}${suffix}`,
      };
    });
  }
}
