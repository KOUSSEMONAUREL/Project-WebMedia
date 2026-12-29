import { BaseScraper } from '../../../engine/base';
import type { Chapter, Manga, MangaStatus, Page, SearchResult } from '../../../engine/types';

interface ChapterDto {
  url: string;
  number: number;
  title: string;
  date: string;
}

export class SpiderScansScraper extends BaseScraper {
  readonly name = 'SpiderScans';
  readonly baseUrl = 'https://spiderscans.xyz';
  readonly lang = 'en';

  private async getMangaList(page: number, query: string, sort?: string): Promise<SearchResult> {
    const path = page > 1 ? `/manga/page/${page}/` : '/manga/';
    const params: Record<string, string> = {};
    if (query.trim()) params.search = query.trim();
    if (sort) params.sort = sort;
    const res = await this.get(path, { params });
    const $ = this.$(res.data);
    const mangas: Manga[] = [];
    $('.manga-card > a').each((_index, element) => {
      const $link = $(element);
      const href = $link.attr('href');
      const title = $link.find('.manga-card-title').first().text().trim();
      if (!href || !title) return;
      mangas.push({
        title,
        url: this.absUrl(href),
        thumbnailUrl: this.absUrl($link.find('.manga-card-img').first().attr('src') ?? ''),
        lang: this.lang,
      });
    });
    return {
      mangas,
      hasNextPage: $('a.btn-gold.btn-sm[href*=/manga/] + a').length > 0,
    };
  }

  async getPopular(page = 1): Promise<SearchResult> {
    return this.getMangaList(page, '', 'popular');
  }

  async getLatest(page = 1): Promise<SearchResult> {
    return this.getMangaList(page, '');
  }

  async getSearch(query: string, page = 1): Promise<SearchResult> {
    return this.getMangaList(page, query);
  }

  private mapStatus(value: string): MangaStatus {
    const status = value.replace(/^●\s*/, '').trim().toLowerCase();
    if (status === 'ongoing') return 1;
    if (status === 'completed') return 0;
    if (status === 'cancelled' || status === 'canceled') return 2;
    return 3;
  }

  async getMangaDetails(mangaUrl: string): Promise<Partial<Manga>> {
    const url = this.absUrl(mangaUrl);
    const res = await this.get(url);
    const $ = this.$(res.data);
    const facts = new Map<string, string>();
    $('.detail-meta-item').each((_index, element) => {
      const $item = $(element);
      const label = $item.children().eq(0).text().trim();
      const value = $item.children().eq(1).text().replace(/\s+/g, ' ').trim();
      if (label) facts.set(label, value);
    });
    const type = facts.get('Type');
    const genres = $('.detail-tag').map((_index, element) => $(element).text().trim()).get().filter(Boolean);
    if (type) genres.unshift(type);
    const uniqueGenres = Array.from(new Set(genres));
    return {
      title: $('.detail-title, h1').first().text().trim(),
      url,
      thumbnailUrl: this.absUrl($('.detail-cover').first().attr('src') ?? ''),
      author: facts.get('Author'),
      status: facts.has('Status') ? this.mapStatus(facts.get('Status') ?? '') : undefined,
      description: $('.detail-synopsis').first().text().replace(/\s+/g, ' ').trim() || undefined,
      genre: uniqueGenres.length > 0 ? uniqueGenres.join(', ') : undefined,
      lang: this.lang,
    };
  }

  private parseDate(value: string): number | undefined {
    const text = value.trim();
    const ago = /^(\d+)\s+([a-z]+)\s+ago$/i.exec(text);
    if (ago) {
      const count = Number.parseInt(ago[1], 10);
      const unit = ago[2].toLowerCase().replace(/s$/, '');
      const now = Date.now();
      const multiplier: Record<string, number> = {
        min: 60_000,
        minute: 60_000,
        hour: 3_600_000,
        day: 86_400_000,
        week: 604_800_000,
      };
      const millis = multiplier[unit];
      return millis === undefined ? undefined : now - count * millis;
    }
    const parsed = Date.parse(`${text} UTC`);
    return Number.isFinite(parsed) ? parsed : undefined;
  }

  async getChapterList(mangaUrl: string): Promise<Chapter[]> {
    const res = await this.get(this.absUrl(mangaUrl));
    const $ = this.$(res.data);
    const raw = $('script').filter((_index, element) => ($(element).html() ?? '').includes('SS_ALL_CHAPTERS =')).first().html();
    if (!raw) return [];
    const match = /SS_ALL_CHAPTERS\s*=\s*(\[[\s\S]*?\])\s*;/.exec(raw);
    if (!match) return [];
    const entries = JSON.parse(match[1]) as ChapterDto[];
    return entries.map(entry => {
      const firstLine = entry.title.split(/\r?\n/).map(line => line.trim()).find(line => line.startsWith('Chapter '));
      const number = String(entry.number).replace(/\.0$/, '');
      return {
        name: firstLine ?? `Chapter ${number}: ${entry.title}`,
        url: this.absUrl(entry.url),
        chapterNumber: Number.isFinite(entry.number) ? entry.number : undefined,
        dateUpload: this.parseDate(entry.date),
      };
    });
  }

  async getPageList(chapterUrl: string): Promise<Page[]> {
    const res = await this.get(this.absUrl(chapterUrl));
    const $ = this.$(res.data);
    return $('.reader-page-img').map((index, element) => ({
      index,
      imageUrl: this.absUrl($(element).attr('src') ?? ''),
    })).get();
  }
}
