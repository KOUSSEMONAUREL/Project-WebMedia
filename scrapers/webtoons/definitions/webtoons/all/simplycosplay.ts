import { BaseScraper } from '../../../engine/base';
import type { Chapter, Manga, MangaStatus, Page, SearchResult } from '../../../engine/types';

interface ImageGallery {
  description?: string | null;
  image?: string[];
  author?: { name?: string | null } | null;
}

interface GalleryPage {
  title: string;
  author?: string;
  description?: string;
  genre?: string;
  cover?: string;
  images: string[];
}

export class SimplyCosplayScraper extends BaseScraper {
  readonly name = 'Simply Cosplay';
  readonly baseUrl = 'https://www.simply-cosplay.com';
  readonly lang = 'all';

  private largestImage(element: any): string {
    const srcset = String(element.attr('srcset') || element.attr('srcSet') || '');
    const parts = srcset.split(',').map((part: string) => part.trim()).filter(Boolean);
    if (parts.length > 0) {
      const last = parts[parts.length - 1];
      const [url] = last.split(/\s+/);
      if (url) return url;
    }
    return String(element.attr('src') || '');
  }

  private async getSetList(url: string): Promise<SearchResult> {
    const res = await this.get(url);
    const $ = this.$(String(res.data));
    const seen = new Set<string>();
    const mangas: Manga[] = [];
    $('a.th[href*="/sets/"]').each((_, element) => {
      const card = $(element);
      const href = card.attr('href') ?? '';
      if (!href || seen.has(href)) return;
      const title = card.find('h3').first().text().trim();
      if (!title) return;
      seen.add(href);
      const cover = card.find('img').first();
      const author = card.find('.nm').first().text().trim();
      const coverUrl = cover.length > 0 ? this.largestImage(cover) : '';
      mangas.push({
        title,
        url: href,
        thumbnailUrl: coverUrl ? this.absUrl(coverUrl) : '',
        author: author || undefined,
        lang: this.lang,
      });
    });
    return {
      mangas,
      hasNextPage: $('a[rel="next"]').length > 0,
    };
  }

  override async getPopular(page = 1): Promise<SearchResult> {
    const params = new URLSearchParams({ sort: 'most_viewed' });
    if (page > 1) params.set('page', String(page));
    return this.getSetList(`/sets?${params.toString()}`);
  }

  override async getLatest(page = 1): Promise<SearchResult> {
    return this.getSetList(page > 1 ? `/sets?page=${page}` : '/sets');
  }

  override async getSearch(query: string, page = 1): Promise<SearchResult> {
    const term = query.trim();
    if (!term) return this.getPopular(page);
    const params = new URLSearchParams({ q: term });
    if (page > 1) params.set('page', String(page));
    return this.getSetList(`/search?${params.toString()}`);
  }

  private extractGallery(html: string): ImageGallery | null {
    const $ = this.$(html);
    let found: ImageGallery | null = null;
    $('script[type="application/ld+json"]').each((_, element) => {
      if (found) return;
      try {
        const data = JSON.parse($(element).text()) as unknown;
        const candidates = Array.isArray(data) ? data : [data];
        for (const candidate of candidates) {
          if (typeof candidate !== 'object' || candidate === null) continue;
          const record = candidate as Record<string, unknown>;
          const type = record['@type'];
          const isGallery = type === 'ImageGallery' || (Array.isArray(type) && type.includes('ImageGallery'));
          if (isGallery) {
            found = {
              description: typeof record.description === 'string' ? record.description : null,
              image: Array.isArray(record.image) ? record.image.filter((item): item is string => typeof item === 'string') : [],
              author: typeof record.author === 'object' && record.author !== null
                ? { name: typeof (record.author as Record<string, unknown>).name === 'string' ? String((record.author as Record<string, unknown>).name) : null }
                : null,
            };
            break;
          }
        }
      } catch {
        // Ignore malformed JSON-LD blocks.
      }
    });
    return found;
  }

  private async getGalleryPage(mangaUrl: string): Promise<GalleryPage | null> {
    const url = mangaUrl.startsWith('http') ? mangaUrl : this.absUrl(mangaUrl);
    const res = await this.get(url);
    const html = String(res.data);
    const $ = this.$(html);
    const gallery = this.extractGallery(html);
    if (!gallery) return null;
    const h1 = $('h1').first().text().trim();
    const title = h1 ? h1.replace(' \u00b7 ', ': ') : '';
    const images = (gallery.image ?? []).filter(Boolean);
    const description = gallery.description?.trim();
    const photos = images.length > 0 ? `${images.length} photos` : '';
    const genres = $('[data-testid="set-tags"] a').map((_, element) => $(element).text().trim()).get().filter(Boolean);
    const author = gallery.author?.name?.trim() || $('.wby a').first().text().trim() || undefined;
    return {
      title,
      author,
      description: [description, photos].filter(Boolean).join('\n\n') || undefined,
      genre: genres.join(', ') || undefined,
      cover: images[0],
      images,
    };
  }

  override async getMangaDetails(mangaUrl: string): Promise<Partial<Manga>> {
    const page = await this.getGalleryPage(mangaUrl);
    if (!page) return { url: mangaUrl, lang: this.lang };
    const status: MangaStatus = 0;
    return {
      title: page.title,
      url: mangaUrl,
      thumbnailUrl: page.cover ? this.absUrl(page.cover) : '',
      author: page.author,
      description: page.description,
      genre: page.genre,
      status,
      lang: this.lang,
    };
  }

  override async getChapterList(mangaUrl: string): Promise<Chapter[]> {
    return [{
      name: 'Gallery',
      url: mangaUrl,
    }];
  }

  override async getPageList(chapterUrl: string): Promise<Page[]> {
    const page = await this.getGalleryPage(chapterUrl);
    if (!page) return [];
    return page.images.map((imageUrl, index) => ({
      index,
      imageUrl: this.absUrl(imageUrl),
    }));
  }
}

export default SimplyCosplayScraper;
