import { BaseScraper, requestAbortStorage } from '../../../engine/base';
import { extractNextJsHtml, isJsonObject, type Json } from '../../../engine/nextjs';
import type { Chapter, Manga, Page, SearchResult } from '../../../engine/types';

export class HentaiPawScraper extends BaseScraper {
  readonly name = 'HentaiPaw';
  readonly baseUrl = 'https://hentaipaw.com';
  readonly lang = 'all';

  private async fetchText(pathOrUrl: string): Promise<string> {
    const response = await fetch(this.absUrl(pathOrUrl), {
      headers: {
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36',
        Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,image/avif,image/webp,*/*;q=0.8',
        'Accept-Language': 'en-US,en;q=0.9',
        Referer: `${this.baseUrl}/`,
      },
      signal: requestAbortStorage.getStore(),
    });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    return response.text();
  }

  private async listing(url: string, page: number): Promise<SearchResult> {
    const separator = url.includes('?') ? '&' : '?';
    const html = await this.fetchText(`${url}${separator}page=${page}`);
    const $ = this.$(html);
    const mangas: Manga[] = [];
    $('h1 ~ div.grid > a[href^="/articles/"]').each((_, element) => {
      const card = $(element);
      const title = card.find('div[title]').first().attr('title')?.trim();
      const href = card.attr('href');
      if (!title || !href) return;
      const image = card.find('img').first();
      mangas.push({
        title,
        url: this.absUrl(href),
        thumbnailUrl: image.length > 0 ? this.absUrl(image.attr('src') ?? '') : '',
        lang: this.lang,
      });
    });
    return {
      mangas,
      hasNextPage: $('nav[aria-label=pagination] a[aria-label="next page"]').length > 0,
    };
  }

  private searchUrl(query: string): string {
    const params = new URLSearchParams({ keyword: query.trim(), type: 'popular' });
    return `${this.baseUrl}/articles/search?${params.toString()}`;
  }

  async getPopular(page = 1): Promise<SearchResult> {
    return this.listing(this.searchUrl(''), page);
  }

  async getLatest(page = 1): Promise<SearchResult> {
    return this.listing(this.baseUrl, page);
  }

  async getSearch(query: string, page = 1): Promise<SearchResult> {
    return this.listing(this.searchUrl(query), page);
  }

  private parseDetails(html: string): Partial<Manga> {
    const $ = this.$(html);
    const details = $('#article-details').first();
    if (details.length === 0) return {};
    const tags: Record<string, string[]> = {};
    details.find('#article-tag-information div:has(> h3)').each((_, row) => {
      const heading = $(row).find('h3').first().text().trim().replace(/:$/, '');
      const values = $(row).find('a').map((__, link) => $(link).text().trim()).get().filter(Boolean);
      tags[heading] = values;
    });
    const descriptionParts: string[] = [];
    for (const label of ['Parodies', 'Characters', 'Groups', 'Language', 'Category']) {
      const values = tags[label] ?? [];
      if (values.length > 0) descriptionParts.push(`${label}: ${values.join(', ')}`);
    }
    const image = details.find('img').first();
    const artists = tags.Artists ?? [];
    const author = artists.join(', ') || undefined;
    return {
      title: details.find('h1').first().text().trim(),
      thumbnailUrl: image.length > 0 ? this.absUrl(image.attr('src') ?? '') : '',
      lang: this.lang,
      author,
      artist: author,
      genre: (tags.Tags ?? []).join(', ') || undefined,
      description: descriptionParts.join('\n\n') || undefined,
      status: 0,
    };
  }

  async getMangaDetails(mangaUrl: string): Promise<Partial<Manga>> {
    return this.parseDetails(await this.fetchText(mangaUrl));
  }

  private articleId(url: string): string {
    const path = new URL(url, `${this.baseUrl}/`).pathname;
    return path.split('/').filter(Boolean).pop() ?? '';
  }

  async getChapterList(mangaUrl: string): Promise<Chapter[]> {
    const id = this.articleId(mangaUrl);
    if (!id) return [];
    return [
      {
        name: 'Chapter',
        url: `/viewer?articleId=${id}&page=1`,
      },
    ];
  }

  async getPageList(chapterUrl: string): Promise<Page[]> {
    const html = await this.fetchText(chapterUrl);
    const viewer = extractNextJsHtml(html, (value: Json) =>
      isJsonObject(value) && Array.isArray(value.slides),
    );
    if (!viewer || !isJsonObject(viewer) || !Array.isArray(viewer.slides)) return [];
    const pages: Page[] = [];
    for (const slide of viewer.slides) {
      if (!isJsonObject(slide) || typeof slide.src !== 'string' || !slide.src) continue;
      pages.push({ imageUrl: this.absUrl(slide.src), index: pages.length });
    }
    return pages;
  }
}

export default HentaiPawScraper;
