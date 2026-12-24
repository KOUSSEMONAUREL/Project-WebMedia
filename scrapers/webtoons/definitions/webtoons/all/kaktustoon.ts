import { BaseScraper } from '../../../engine/base';
import type { Manga, Chapter, Page, SearchResult } from '../../../engine/types';

interface KSeries {
  slug: string;
  name: string;
  description?: string | null;
  cover_url?: string | null;
  alt_names?: string[];
  search_names?: string[];
  chapters?: KChapter[];
}

interface KChapter {
  slug: string;
  number: string;
  ilk_yayin?: string | null;
}

interface KImage {
  ver?: string;
  tiles?: { count?: number } | null;
}

interface KPage {
  index: number;
  media?: { tr?: KImage | null; src?: KImage | null };
}

interface KReader {
  id: string;
  pages: KPage[];
}

export class KaktustoonScraper extends BaseScraper {
  readonly name = 'Kaktustoon';
  readonly baseUrl = 'https://kaktustoon.com';
  readonly lang = 'tr';

  private readonly langCode = 'tr';

  private normalize(text: string): string {
    return text.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/ı/g, 'i');
  }

  private async api<T>(path: string): Promise<T> {
    const res = await this.get(`${this.baseUrl}/api/public/series${path}`, {
      params: { lang: this.langCode },
    });
    return res.data as T;
  }

  private coverUrl(url?: string | null): string {
    if (!url) return '';
    const full = url.startsWith('http') ? url : `${this.baseUrl}${url}`;
    return full.includes('?') ? `${full}&w=640` : `${full}?w=640`;
  }

  private toManga(item: KSeries): Manga {
    return {
      title: item.name,
      url: `${this.baseUrl}/anime/${item.slug}`,
      thumbnailUrl: this.coverUrl(item.cover_url),
      lang: this.lang,
    };
  }

  private searchResult(items: KSeries[]): SearchResult {
    return { mangas: items.map(item => this.toManga(item)), hasNextPage: false };
  }

  async getPopular(_page = 1): Promise<SearchResult> {
    const res = await this.get(`${this.baseUrl}/`);
    const $ = this.$(res.data);
    const mangas: Manga[] = [];
    $('div:has(> div > svg.lucide-flame) + div').children().each((_: number, el: any) => {
      const card = $(el);
      const link = card.find('h3 a').first();
      const href = link.attr('href') || '';
      const title = link.text().trim();
      if (!title || !href) return;
      mangas.push({
        title,
        url: this.absUrl(href),
        thumbnailUrl: this.coverUrl(card.find('img').first().attr('src')),
        lang: this.lang,
      });
    });
    return { mangas, hasNextPage: false };
  }

  async getLatest(_page = 1): Promise<SearchResult> {
    return this.searchResult(await this.api<KSeries[]>(''));
  }

  async getSearch(query: string, _page = 1): Promise<SearchResult> {
    const q = this.normalize(query.trim());
    const items = await this.api<KSeries[]>('');
    if (!q) return this.searchResult(items);
    return this.searchResult(items.filter(item =>
      [item.name, ...(item.alt_names || []), ...(item.search_names || [])]
        .some(name => this.normalize(name).includes(q)),
    ));
  }

  private slugFromUrl(mangaUrl: string): string {
    const match = mangaUrl.match(/\/anime\/([^/?#]+)/);
    if (!match) throw new Error(`${this.name}: invalid manga URL ${mangaUrl}`);
    return match[1];
  }

  async getMangaDetails(mangaUrl: string): Promise<Partial<Manga>> {
    const slug = this.slugFromUrl(mangaUrl);
    const d = await this.api<KSeries>(`/${slug}`);
    return {
      title: d.name,
      url: `${this.baseUrl}/anime/${d.slug}`,
      thumbnailUrl: this.coverUrl(d.cover_url),
      description: d.description || undefined,
      lang: this.lang,
    };
  }

  async getChapterList(mangaUrl: string): Promise<Chapter[]> {
    const slug = this.slugFromUrl(mangaUrl);
    const d = await this.api<KSeries>(`/${slug}`);
    return (d.chapters || []).slice().reverse().map(ch => {
      const parsed = ch.ilk_yayin ? Date.parse(ch.ilk_yayin) : NaN;
      const number = Number(ch.number);
      return {
        name: `Bölüm ${ch.number}`,
        url: `${this.baseUrl}/anime/${d.slug}/${ch.slug}`,
        chapterNumber: Number.isFinite(number) ? number : undefined,
        dateUpload: Number.isNaN(parsed) ? undefined : parsed,
      };
    });
  }

  async getPageList(chapterUrl: string): Promise<Page[]> {
    const match = chapterUrl.match(/\/anime\/([^/?#]+)\/([^/?#]+)/);
    if (!match) throw new Error(`${this.name}: invalid chapter URL ${chapterUrl}`);
    const [, seriesSlug, chapterSlug] = match;
    const reader = await this.api<KReader>(`/${seriesSlug}/chapters/${chapterSlug}`);
    const pages: Page[] = [];
    const base = `${this.baseUrl}/media/chapters/${reader.id}`;
    for (const p of reader.pages) {
      const translated = p.media?.tr || null;
      const image = translated || p.media?.src;
      if (!image) continue;
      const kind = translated ? 'tr' : 'src';
      const version = image.ver || '';
      const tiles = image.tiles?.count || 0;
      if (tiles === 0) {
        pages.push({ index: pages.length, imageUrl: `${base}/${kind}/${p.index}?v=${version}` });
      } else {
        for (let tile = 0; tile < tiles; tile++) {
          pages.push({
            index: pages.length,
            imageUrl: `${base}/tile/${kind}/${p.index}/${tile}?v=${version}&b=w`,
          });
        }
      }
    }
    return pages;
  }
}
