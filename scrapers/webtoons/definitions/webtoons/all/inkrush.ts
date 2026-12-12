import { BaseScraper } from '../../../engine/base';
import { extractNextJsHtml, isJsonObject } from '../../../engine/nextjs';
import type { Chapter, Manga, MangaStatus, Page, SearchResult } from '../../../engine/types';

/**
 * Transcompilation de keiyoushi `all/inkrush` (Inkwell, ex-INKRUSH).
 *
 * Le site a change de domaine (inkrush.site redirige vers inkwelt.xyz) et
 * abandonne l'API JSON `/api/library` pour du Next.js App Router. Les pages
 * catalogue sont rendues cote serveur, la liste des chapitres et les pages
 * lecteur sont dans les payloads RSC `self.__next_f.push`.
 */

interface InkwellChapter {
  id: string;
  mangaId: string;
  name: string;
  number: number;
  scanlator?: string | null;
  uploadedAt?: number | null;
}

interface InkwellChapterList {
  chapters: InkwellChapter[];
}

interface InkwellReader {
  pages: string[];
}

function parseStatus(value: string | undefined): MangaStatus {
  switch (value?.toLowerCase()) {
    case 'ongoing':
      return 1;
    case 'completed':
      return 0;
    case 'cancelled':
    case 'canceled':
      return 2;
    case 'on hiatus':
    case 'hiatus':
      return 3;
    default:
      return undefined;
  }
}

export class InkrushScraper extends BaseScraper {
  readonly name = 'Inkwell';
  readonly baseUrl = 'https://inkwelt.xyz';
  readonly lang = 'all';

  private idFromUrl(mangaUrl: string): string {
    const match = /(?:^|\/)(?:title|read)\/([^/?#]+)/.exec(mangaUrl)
      ?? /#(?:title|read)\/([^/?#]+)/.exec(mangaUrl);
    return match?.[1] ?? mangaUrl.split('/').filter(Boolean).pop() ?? '';
  }

  private async catalog(page: number, query = '', sort?: string): Promise<SearchResult> {
    const params = new URLSearchParams({
      lang: 'en',
      kind: 'all',
      page: String(page),
    });
    if (query.trim()) params.set('q', query.trim());
    if (sort) params.set('sort', sort);

    const res = await this.get(`/search?${params.toString()}`);
    const $ = this.$(res.data as string);
    const mangas: Manga[] = [];

    $('article.comic-card').each((_, element) => {
      const card = $(element);
      const link = card.find('h3 a[href*="/title/"]').first();
      const href = link.attr('href') ?? '';
      const title = link.text().replace(/\s+/g, ' ').trim();
      if (!title || !href) return;

      const thumb = card.find('img').first().attr('src') ?? '';
      mangas.push({
        title,
        url: this.absUrl(href),
        thumbnailUrl: this.absUrl(thumb),
        lang: this.lang,
      });
    });

    const hasNextPage = $(`a[href*="page=${page + 1}"]`).length > 0;
    return { mangas, hasNextPage };
  }

  async getPopular(page = 1): Promise<SearchResult> {
    return this.catalog(page);
  }

  async getLatest(page = 1): Promise<SearchResult> {
    return this.catalog(page, '', 'latest');
  }

  async getSearch(query: string, page = 1): Promise<SearchResult> {
    return this.catalog(page, query);
  }

  private async titleHtml(mangaUrl: string): Promise<{ $: ReturnType<BaseScraper['$']>; html: string; id: string }> {
    const id = this.idFromUrl(mangaUrl);
    const res = await this.get(`${this.baseUrl}/title/${id}`);
    const html = String(res.data);
    return { $: this.$(html), html, id };
  }

  async getMangaDetails(mangaUrl: string): Promise<Partial<Manga>> {
    const { $, id } = await this.titleHtml(mangaUrl);
    const identity = $('.title-identity').first();

    const badges = identity.find('span').toArray()
      .map(element => $(element).text().replace(/\s+/g, ' ').trim())
      .filter(Boolean);
    const statusText = badges.find(text => text.startsWith('●'))?.replace('●', '').trim();
    const format = badges.filter(text => !text.startsWith('●'))[1];

    const credits = $('.title-details dl > div').toArray().map(element => ({
      label: $(element).find('dt').first().text().replace(/\s+/g, ' ').trim(),
      value: $(element).find('dd').first().text().replace(/\s+/g, ' ').trim(),
    }));

    const genres = $('.title-details ul[aria-label="Genres"] li').toArray()
      .map(element => $(element).text().replace(/\s+/g, ' ').trim())
      .filter(Boolean);

    const thumbnail = $('.title-overview img').first().attr('src') ?? '';

    return {
      title: identity.find('h1').first().text().trim() || undefined,
      url: `${this.baseUrl}/title/${id}`,
      thumbnailUrl: this.absUrl(thumbnail),
      author: credits.find(item => /^author/i.test(item.label))?.value || undefined,
      artist: credits.find(item => /^art/i.test(item.label))?.value || undefined,
      description: $('.title-details details p').first().text().trim() || undefined,
      genre: [format, ...genres].filter(Boolean).join(', ') || undefined,
      status: parseStatus(statusText),
      lang: this.lang,
    };
  }

  async getChapterList(mangaUrl: string): Promise<Chapter[]> {
    const { html } = await this.titleHtml(mangaUrl);
    const payload = extractNextJsHtml(
      html,
      value => isJsonObject(value) && Array.isArray(value.chapters),
    ) as InkwellChapterList | null;

    const chapters = payload?.chapters ?? [];
    return chapters.slice().reverse().map(chapter => ({
      name: chapter.name,
      url: `${this.baseUrl}/read/${chapter.id}`,
      chapterNumber: Number.isFinite(chapter.number) ? chapter.number : undefined,
      scanlator: chapter.scanlator || undefined,
      dateUpload: chapter.uploadedAt ?? undefined,
    }));
  }

  async getPageList(chapterUrl: string): Promise<Page[]> {
    const id = this.idFromUrl(chapterUrl);
    const res = await this.get(`${this.baseUrl}/read/${id}`);
    const payload = extractNextJsHtml(
      String(res.data),
      value => isJsonObject(value) && Array.isArray(value.pages),
    ) as InkwellReader | null;

    return (payload?.pages ?? []).map((path, index) => ({
      index,
      imageUrl: this.absUrl(path),
    }));
  }
}

export default InkrushScraper;
