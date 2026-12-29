import { BaseScraper } from '../../../engine/base';
import type { Chapter, Manga, Page, SearchResult } from '../../../engine/types';

const SPIRIT_REGEX = /\("([0-9a-f|]+)",\s*(\d+)\)/;
const PHOTO_PATH_REGEX = /\/photo\/(\d+)/;

async function mapWithConcurrency<T, R>(
  items: T[],
  limit: number,
  fn: (item: T, index: number) => Promise<R>,
): Promise<R[]> {
  const results = new Array<R>(items.length);
  let next = 0;
  const workers = Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (next < items.length) {
      const index = next;
      next += 1;
      results[index] = await fn(items[index], index);
    }
  });
  await Promise.all(workers);
  return results;
}

export class NSFWalbumScraper extends BaseScraper {
  readonly name = 'NSFWalbum';
  readonly baseUrl = 'https://nsfwalbum.com';
  readonly lang = 'all';

  private async fetchHtml(url: string): Promise<string> {
    const res = await this.client.get(this.absUrl(url), {
      headers: {
        'User-Agent': 'Mozilla/5.0',
        Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
        Referer: undefined,
      },
    });
    return String(res.data);
  }

  private async fetchJson<T>(url: string): Promise<T> {
    const res = await this.client.get(this.absUrl(url), {
      headers: {
        'User-Agent': 'Mozilla/5.0',
        Accept: 'application/json, text/javascript, */*; q=0.01',
        'X-Requested-With': 'XMLHttpRequest',
        Referer: undefined,
      },
    });
    return (typeof res.data === 'string' ? JSON.parse(res.data) : res.data) as T;
  }

  private async getFeed(queryString: string, page: number): Promise<SearchResult> {
    const params = new URLSearchParams({
      queryString,
      prev_items: '4',
      p: String(page),
    });
    const html = await this.fetchHtml(`/backend.php?${params.toString()}`);
    const $ = this.$(html);
    const mangas: Manga[] = [];
    $('figure.video_figure').each((_index, element) => {
      const card = $(element);
      const link = card.find('.video_name a').first();
      const href = link.attr('href')?.trim();
      const title = link.text().trim();
      if (!href || !title) return;
      const image = card.find('img.thumbPhoto').first();
      const thumbnail = image.attr('src')?.trim() ?? '';
      mangas.push({
        title,
        url: this.absUrl(href),
        thumbnailUrl: thumbnail ? this.absUrl(thumbnail) : '',
        lang: this.lang,
      });
    });
    return { mangas, hasNextPage: mangas.length > 0 };
  }

  override async getPopular(page = 1): Promise<SearchResult> {
    return this.getFeed('', page);
  }

  override async getLatest(page = 1): Promise<SearchResult> {
    return this.getFeed('', page);
  }

  override async getSearch(query: string, page = 1): Promise<SearchResult> {
    const trimmed = query.trim();
    if (!trimmed) return this.getPopular(page);
    return this.getFeed(`search=${encodeURIComponent(trimmed)}`, page);
  }

  private async resolveAlbumId(mangaUrl: string): Promise<string | undefined> {
    const trimmed = mangaUrl.trim();
    const albumMatch = trimmed.match(/\/album\/(\d+)/);
    if (albumMatch) return albumMatch[1];
    const photoMatch = trimmed.match(PHOTO_PATH_REGEX);
    if (photoMatch) {
      const html = await this.fetchHtml(`/photo/${photoMatch[1]}`);
      const $ = this.$(html);
      const href = $('.photoContainer a[href*="/album/"]').first().attr('href') ?? '';
      const match = href.match(/\/album\/(\d+)/);
      return match?.[1];
    }
    if (/^\d+$/.test(trimmed)) return trimmed;
    return undefined;
  }

  private async getAlbumHtml(albumId: string): Promise<string> {
    const html = await this.fetchHtml(`/album/${albumId}`);
    const $ = this.$(html);
    if ($('.gallery_name h6').length === 0) {
      throw new Error(`${this.name}: album ${albumId} is unavailable`);
    }
    return html;
  }

  override async getMangaDetails(mangaUrl: string): Promise<Partial<Manga>> {
    const albumId = await this.resolveAlbumId(mangaUrl);
    if (!albumId) return {};
    const html = await this.getAlbumHtml(albumId);
    const $ = this.$(html);
    const title = $('.gallery_name h6').first().text().trim();
    if (!title) return {};
    const studio = $('.models a').first().text().trim();
    const photoCount = $('.album a[href*="/photo/"]').length;
    const thumbnail = $('meta[property="og:image"]').attr('content')?.trim() ?? '';
    const description = [
      `${photoCount} photos`,
      studio ? `Studio: ${studio}` : '',
    ].filter(Boolean).join('\n');
    return {
      title,
      url: this.absUrl(`/album/${albumId}`),
      thumbnailUrl: thumbnail ? this.absUrl(thumbnail) : '',
      lang: this.lang,
      author: studio || undefined,
      artist: studio || undefined,
      description,
      status: 0,
    };
  }

  override async getChapterList(mangaUrl: string): Promise<Chapter[]> {
    const albumId = await this.resolveAlbumId(mangaUrl);
    if (!albumId) return [];
    return [{
      name: 'Album',
      url: this.absUrl(`/album/${albumId}`),
      chapterNumber: 1,
    }];
  }

  private async getSpirit(photoId: string): Promise<string> {
    const html = await this.fetchHtml(`/iframe_image.php?id=${photoId}`);
    const match = html.match(SPIRIT_REGEX);
    if (!match) throw new Error(`${this.name}: no photo token for ${photoId}`);
    const token = match[1];
    const key = Number.parseInt(match[2], 10);
    return Array.from(token, char => String.fromCharCode(char.charCodeAt(0) ^ key)).join('');
  }

  override async getPageList(chapterUrl: string): Promise<Page[]> {
    const albumId = await this.resolveAlbumId(chapterUrl);
    if (!albumId) return [];
    const html = await this.getAlbumHtml(albumId);
    const $ = this.$(html);
    const photoIds: string[] = [];
    $('.album a[href*="/photo/"]').each((_index, element) => {
      const href = $(element).attr('href') ?? '';
      const match = href.match(PHOTO_PATH_REGEX);
      if (match && !photoIds.includes(match[1])) photoIds.push(match[1]);
    });
    const pages = await mapWithConcurrency(photoIds, 6, async photoId => {
      const spirit = await this.getSpirit(photoId);
      const params = new URLSearchParams({ photoId, spirit });
      return {
        index: 0,
        imageUrl: this.absUrl(`/imageProxy.php?${params.toString()}`),
      };
    });
    return pages.map((page, index) => ({ ...page, index }));
  }
}
