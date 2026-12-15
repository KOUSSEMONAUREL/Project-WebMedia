import type { CheerioAPI } from 'cheerio';
import { BaseScraper, requestAbortStorage } from '../../../engine/base';
import type { Chapter, Manga, Page, SearchResult } from '../../../engine/types';

interface Picture {
  id: string;
  originalUrl: string;
  mediumUrl: string;
}

interface GalleryResponse {
  r?: string[];
}

export class SxyPixScraper extends BaseScraper {
  readonly name = 'SxyPix';
  readonly baseUrl = 'https://www.sxypix.com';
  readonly lang = 'all';

  private searchKey(query: string): string {
    return query
      .normalize('NFD')
      .replace(/\p{Mn}+/gu, '')
      .replace(/[`~!@#$%^&*()_|+\-=?;:'",.<>{}\[\]\\/]/g, ' ')
      .trim()
      .split(/\s+/)
      .filter(Boolean)
      .join('-');
  }

  private parseListing($: CheerioAPI, page: number): SearchResult {
    const mangas: Manga[] = [];
    $('a').each((_, element) => {
      const link = $(element);
      const caption = link.find('meta[itemprop="caption"]').first().attr('content');
      if (!caption) return;
      const href = link.attr('href');
      if (!href) return;
      const segments = new URL(this.absUrl(href)).pathname.split('/').filter(Boolean);
      if (segments.length < 2 || segments[0] !== 'w') return;
      const image = link.find('img.gall_cover').first().attr('data-src');
      mangas.push({
        title: caption.trim(),
        url: `${this.baseUrl}/w/${segments[1]}`,
        thumbnailUrl: image ? this.absUrl(image) : '',
        lang: 'all',
      });
    });
    let hasNextPage = false;
    $('script').each((_, script) => {
      if (hasNextPage) return;
      const match = $(script).text().match(/\btotal:\s*(\d+),\s*gpp:\s*(\d+)/);
      if (!match) return;
      hasNextPage = page * Number(match[2]) < Number(match[1]);
    });
    return { mangas, hasNextPage };
  }

  private async getListing(path: string, page: number): Promise<SearchResult> {
    const url = `${this.baseUrl}${path}/${page}`;
    const response = await this.get(url);
    return this.parseListing(this.$(response.data as string), page);
  }

  async getPopular(page = 1): Promise<SearchResult> {
    return this.getListing('/x/trend/week', page);
  }

  async getLatest(page = 1): Promise<SearchResult> {
    return this.getListing('/x/latest/all', page);
  }

  async getSearch(query: string, page = 1): Promise<SearchResult> {
    const key = this.searchKey(query);
    if (!key) return { mangas: [], hasNextPage: false };
    try {
      return await this.getListing(`/s/${encodeURIComponent(key)}/latest`, page);
    } catch (error) {
      if (/status code 404/.test(String(error))) return { mangas: [], hasNextPage: false };
      throw error;
    }
  }

  private async fetchGallery(imageHost: string, uploaderId: string, galleryId: string, detailUrl: string): Promise<Picture[]> {
    const body = new URLSearchParams({ x: imageHost, aid: uploaderId, ghash: galleryId }).toString();
    const response = await this.post(`${this.baseUrl}/php/gall.php`, body, {
      headers: {
        'Content-Type': 'application/x-www-form-urlencoded',
        'X-Requested-With': 'XMLHttpRequest',
        Referer: detailUrl,
        Origin: this.baseUrl,
        'Accept-Language': 'en-US,en;q=0.9',
      },
      signal: requestAbortStorage.getStore(),
    });
    const data = response.data as GalleryResponse;
    const blocks = Array.isArray(data?.r) ? data.r : [];
    const pictures: Picture[] = [];
    for (const block of blocks) {
      const $ = this.$(block);
      const element = $('.gall_pix_el').first();
      if (element.length === 0) continue;
      const id = element.attr('data-photoid') || '';
      const original = element.attr('data-src') || '';
      const medium = element.find('img').first().attr('data-src') || '';
      if (!original) continue;
      pictures.push({
        id,
        originalUrl: this.absUrl(original),
        mediumUrl: medium ? this.absUrl(medium) : this.absUrl(original),
      });
    }
    return pictures;
  }

  async getMangaDetails(mangaUrl: string): Promise<Partial<Manga>> {
    const url = this.absUrl(mangaUrl);
    const response = await this.get(url);
    const $ = this.$(response.data as string);
    const notice = $('.gnf').first().text().trim();
    if (notice) throw new Error(`SxyPix: ${notice}`);
    const titleElement = $('b.gall_title').first();
    if (titleElement.length === 0) return {};
    const title = titleElement.text().trim();
    const models = titleElement
      .find('a.ps_link')
      .map((_, link) => $(link).attr('data-subkey') || $(link).text().trim())
      .get()
      .filter(Boolean);
    const hashtags = titleElement
      .find('a.hash_link')
      .map((_, link) => $(link).text().trim().replace(/^#/, ''))
      .get()
      .filter(Boolean);
    const uploader = $('.gall_cp a[href^="/u/"]').first().find('.ip_uname').first().text().trim();
    const stats = $('.gall_ipp').first();
    const statsParts: string[] = [];
    const count = stats.find('.ip_count b').first().text().trim();
    const views = stats.find('.ip_views b').first().text().trim();
    const likes = stats.find('.like b').first().text().trim();
    if (count) statsParts.push(`${count} pix`);
    if (views) statsParts.push(`${views} views`);
    if (likes) statsParts.push(`${likes} likes`);
    let thumbnailUrl = '';
    try {
      const grid = $('.gallgrid').first();
      const imageHost = grid.attr('data-x');
      const uploaderId = grid.attr('data-aid');
      if (imageHost && uploaderId) {
        const galleryId = new URL(url).pathname.split('/').filter(Boolean).pop() || '';
        const pictures = await this.fetchGallery(imageHost, uploaderId, galleryId, url);
        const coverId = $('img.gall_cover').first().attr('data-src')?.split('/').pop()?.split('.')[0];
        const cover = pictures.find(picture => picture.id === coverId) || pictures[0];
        if (cover) thumbnailUrl = cover.mediumUrl;
      }
    } catch {
      thumbnailUrl = $('img.gall_cover').first().attr('data-src') || '';
    }
    const descriptionLines: string[] = [];
    if (statsParts.length > 0) descriptionLines.push(statsParts.join(' | '));
    if (models.length > 0) descriptionLines.push(`Models: ${models.join(', ')}`);
    if (hashtags.length > 0) descriptionLines.push(`Tags: ${hashtags.join(', ')}`);
    if (uploader) descriptionLines.push(`Uploaded by: ${uploader}`);
    return {
      title,
      url,
      thumbnailUrl,
      author: models.join(', ') || undefined,
      genre: hashtags.join(', ') || undefined,
      description: descriptionLines.join('\n') || undefined,
      status: 0,
      lang: 'all',
    };
  }

  private parseDate(title: string): number {
    const match = title.match(/\((\d{2})\.(\d{2})\.(\d{4})\) - [^-]+$/);
    if (!match) return 0;
    const timestamp = Date.UTC(Number(match[3]), Number(match[2]) - 1, Number(match[1]));
    return Number.isFinite(timestamp) ? timestamp : 0;
  }

  async getChapterList(mangaUrl: string): Promise<Chapter[]> {
    const url = this.absUrl(mangaUrl);
    const response = await this.get(url);
    const $ = this.$(response.data as string);
    const notice = $('.gnf').first().text().trim();
    if (notice) throw new Error(`SxyPix: ${notice}`);
    const grid = $('.gallgrid').first();
    const imageHost = grid.attr('data-x') || '';
    const uploaderId = grid.attr('data-aid') || '';
    const slug = new URL(url).pathname.split('/').filter(Boolean).pop() || '';
    const chapterUrl = new URL(url);
    if (imageHost) chapterUrl.searchParams.set('x', imageHost);
    if (uploaderId) chapterUrl.searchParams.set('aid', uploaderId);
    const title = $('title').first().text();
    return [
      {
        name: 'Gallery',
        url: chapterUrl.toString(),
        chapterNumber: 1,
        dateUpload: this.parseDate(title),
      },
    ];
  }

  async getPageList(chapterUrl: string): Promise<Page[]> {
    const url = new URL(this.absUrl(chapterUrl));
    const slug = url.pathname.split('/').filter(Boolean).pop() || '';
    let imageHost = url.searchParams.get('x') || '';
    let uploaderId = url.searchParams.get('aid') || '';
    if (!imageHost || !uploaderId) {
      const detail = await this.get(url.toString());
      const $ = this.$(detail.data as string);
      const grid = $('.gallgrid').first();
      imageHost = grid.attr('data-x') || '';
      uploaderId = grid.attr('data-aid') || '';
    }
    if (!slug || !imageHost || !uploaderId) return [];
    const pictures = await this.fetchGallery(imageHost, uploaderId, slug, url.toString());
    return pictures.map((picture, index) => ({ index, imageUrl: picture.originalUrl }));
  }
}

export default SxyPixScraper;
