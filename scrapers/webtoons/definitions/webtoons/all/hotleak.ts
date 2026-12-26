import { BaseScraper } from '../../../engine/base';
import type { Chapter, Manga, Page, SearchResult } from '../../../engine/types';

const MEDIA_PAGE_SIZE = 48;
const MAX_MEDIA_PAGES = 5;
const RESERVED_PATHS = new Set(['hot', 'photos', 'videos', 'creators', 'search', 'usc2257']);

interface MediaItem {
  id?: number;
  get_id?: number;
  type?: number;
  published_date?: string | null;
  count_views?: number;
  thumbnail?: string | null;
}

function parseDate(value: string | null | undefined): number | undefined {
  if (!value) return undefined;
  const match = value.trim().match(/^(\d{4})-(\d{2})-(\d{2}) (\d{2}):(\d{2}):(\d{2})$/);
  if (!match) return undefined;
  const timestamp = Date.UTC(
    Number(match[1]), Number(match[2]) - 1, Number(match[3]),
    Number(match[4]), Number(match[5]), Number(match[6]),
  );
  return Number.isFinite(timestamp) ? timestamp : undefined;
}

export class HotleakScraper extends BaseScraper {
  readonly name = 'Hotleak';
  readonly baseUrl = 'https://hotleak.vip';
  readonly lang = 'all';

  private slugFromUrl(value: string): string {
    try {
      const path = value.startsWith('http') ? new URL(value).pathname : value;
      return path.split('/').filter(Boolean)[0] ?? '';
    } catch {
      return '';
    }
  }

  private parseCreators(html: string, prefixHandle = false): SearchResult {
    const $ = this.$(html);
    const mangas: Manga[] = [];
    const seen = new Set<string>();
    $('#content-wrapper article.movie-item > a[href], article.movie-item > a[href]').each((_, card) => {
      const $card = $(card);
      const href = $card.attr('href') ?? '';
      const slug = this.slugFromUrl(href);
      if (!slug || RESERVED_PATHS.has(slug) || seen.has(slug)) return;
      const title = $card.find('.movie-name h3').text().trim() || (prefixHandle ? `@${slug}` : '');
      if (!title) return;
      seen.add(slug);
      const thumb = $card.find('img.post-thumbnail').first().attr('src') ?? '';
      mangas.push({
        title,
        url: `/${slug}`,
        thumbnailUrl: this.absUrl(thumb),
        lang: this.lang,
      });
    });
    return { mangas, hasNextPage: $('#pagination a[rel="next"]').length > 0 };
  }

  override async getPopular(page = 1): Promise<SearchResult> {
    const res = await this.get(`/hot?page=${page}`);
    return this.parseCreators(String(res.data));
  }

  override async getLatest(page = 1): Promise<SearchResult> {
    const res = await this.get(`/photos?page=${page}`);
    return this.parseCreators(String(res.data), true);
  }

  override async getSearch(query: string, page = 1): Promise<SearchResult> {
    const res = await this.get(`/search?search=${encodeURIComponent(query.trim())}&page=${page}`);
    return this.parseCreators(String(res.data));
  }

  override async getMangaDetails(mangaUrl: string): Promise<Partial<Manga>> {
    const slug = this.slugFromUrl(mangaUrl);
    if (!slug) return { url: mangaUrl, lang: this.lang };
    const res = await this.get(`/${slug}`);
    const $ = this.$(String(res.data));
    const handle = $('.actor-movie span').first().text().trim();
    const description = $('meta[name="description"]').attr('content')?.trim();
    return {
      title: $('.actor-name h1').first().text().trim(),
      url: `/${slug}`,
      author: handle ? handle.replace(/^@/, '') : undefined,
      thumbnailUrl: $('img.model-thumbnail').first().attr('src') ?? '',
      description: description || undefined,
      lang: this.lang,
    };
  }

  override async getChapterList(mangaUrl: string): Promise<Chapter[]> {
    const slug = this.slugFromUrl(mangaUrl);
    if (!slug) return [];
    const chapters: Chapter[] = [];
    for (let page = 1; page <= MAX_MEDIA_PAGES; page++) {
      const res = await this.get(`/${slug}?page=${page}&type=all&order=0`, {
        headers: { Accept: 'application/json', 'X-Requested-With': 'XMLHttpRequest' },
      });
      const items: MediaItem[] = Array.isArray(res.data) ? res.data : [];
      for (const item of items) {
        if (item.type === 1) continue;
        const id = item.get_id ?? item.id;
        if (!id) continue;
        const label = item.published_date ? item.published_date.slice(0, 16) : `#${id}`;
        chapters.push({
          name: `Photo · ${label}`,
          url: `/${slug}/photo/${id}`,
          dateUpload: parseDate(item.published_date),
        });
      }
      if (items.length < MEDIA_PAGE_SIZE) break;
    }
    return chapters.sort((a, b) => (b.dateUpload ?? 0) - (a.dateUpload ?? 0));
  }

  override async getPageList(chapterUrl: string): Promise<Page[]> {
    const url = chapterUrl.startsWith('http') ? chapterUrl : this.absUrl(chapterUrl);
    const res = await this.get(url);
    const $ = this.$(String(res.data));
    const id = url.match(/\/photo\/(\d+)/)?.[1] ?? '';
    let image = '';
    $('.light-gallery-item').each((_, el) => {
      const title = $(el).attr('data-title') ?? '';
      if (id && title !== id) return;
      image = $(el).attr('data-src') ?? $(el).attr('data-thumb') ?? '';
      return false;
    });
    if (!image) {
      image = $('.light-gallery-item[data-title]').first().attr('data-src') ?? '';
    }
    return image ? [{ index: 0, imageUrl: this.absUrl(image) }] : [];
  }
}

export default HotleakScraper;
