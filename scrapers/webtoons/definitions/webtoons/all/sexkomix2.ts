import { BaseScraper } from '../../../engine/base';
import type { Chapter, Manga, Page, SearchResult } from '../../../engine/types';

const TITLE_PREFIX_REGEX = /^(?:porn comic|comic porno|porno comic|порно комикс)\s+/i;

export class SexKomix2Scraper extends BaseScraper {
  readonly name = 'SexKomix2';
  readonly baseUrl = 'https://sexkomix2.com';
  readonly lang: string = 'en';

  private get comicFolder(): string {
    return this.lang === 'ru' ? 'comicsx' : `comicsx_${this.lang}`;
  }

  private cleanTitle(title: string): string {
    return title.trim().replace(TITLE_PREFIX_REGEX, '').trim();
  }

  private listUrl(path: string, page: number, sort: string): string {
    const params = new URLSearchParams({
      lang: this.lang,
      sort,
      page: String(page),
    });
    return `${this.baseUrl}/${path}/?${params.toString()}`;
  }

  private parseList(html: string): SearchResult {
    const $ = this.$(html);
    const mangas: Manga[] = [];
    $('#sorting_block_box ~ ul#comix_directory > li.comix:has(> a)').each((_, element) => {
      const item = $(element);
      const link = item.find('> a').first();
      const href = link.attr('href');
      const rawTitle = item.find('.comix_title').first().text();
      if (!href || !rawTitle) return;
      const title = this.cleanTitle(rawTitle);
      if (!title) return;
      const image = item.find('img.comix_img').first();
      const source = image.attr('data-src') ?? image.attr('src') ?? '';
      const genres = item
        .find('ul.tags_ul a')
        .map((__, tag) => $(tag).text().trim())
        .get()
        .filter(Boolean);
      mangas.push({
        title,
        url: this.absUrl(href),
        thumbnailUrl: source ? this.absUrl(source) : '',
        lang: this.lang,
        genre: genres.join(', ') || undefined,
      });
    });
    return {
      mangas,
      hasNextPage: $('a.pstr-next').length > 0,
    };
  }

  async getPopular(page = 1): Promise<SearchResult> {
    const response = await this.get(this.listUrl('home', page, 'prosmotr'));
    return this.parseList(String(response.data));
  }

  async getLatest(page = 1): Promise<SearchResult> {
    const response = await this.get(this.listUrl('home', page, 'date'));
    return this.parseList(String(response.data));
  }

  async getSearch(query: string, page = 1): Promise<SearchResult> {
    const trimmed = query.trim();
    const url = trimmed
      ? `${this.baseUrl}/search/?${new URLSearchParams({
          lang: this.lang,
          q: trimmed,
          sort: 'prosmotr',
          page: String(page),
        }).toString()}`
      : this.listUrl('home', page, 'prosmotr');
    const response = await this.get(url);
    return this.parseList(String(response.data));
  }

  private parseDetails(html: string, mangaUrl: string): Partial<Manga> {
    const $ = this.$(html);
    const info = $('#comix_description .right_box').first();
    if (info.length === 0) return {};
    const heading = info.find('h1').first().text();
    if (!heading) return {};
    const title = this.cleanTitle(heading);

    let thumbnailUrl = '';
    const mainImage = $('img.comix_img[data-src]').first();
    if (mainImage.length > 0) {
      thumbnailUrl = this.absUrl(mainImage.attr('data-src') ?? '');
    }
    if (!thumbnailUrl || thumbnailUrl.includes('$glob')) {
      const og = $('meta[property="og:image"]').attr('content') ?? '';
      thumbnailUrl = og && !og.includes('$glob') ? this.absUrl(og) : '';
    }

    const authors = info
      .find('a[href*="/studios/"]')
      .map((_, link) => $(link).text().trim())
      .get()
      .filter(Boolean);
    const genreMap = new Map<string, string>();
    for (const link of [...info.find('a[href*="/categories/"]').toArray(), ...info.find('a[href*="/tag_pagex/"]').toArray()]) {
      const name = $(link).text().trim();
      if (!name) continue;
      const key = name.toLowerCase();
      if (!genreMap.has(key)) genreMap.set(key, name);
    }
    const description = info.find('.info_box > p:not(#image-count)').first().text().trim();
    const caution = $('#caution_box:has(a[href*="/vip/"]) p').first().text().trim();
    const descriptionText = [description, caution].filter(Boolean).join('\n\n');

    return {
      title,
      url: mangaUrl,
      thumbnailUrl,
      lang: this.lang,
      author: authors.join(', ') || undefined,
      genre: [...genreMap.values()].join(', ') || undefined,
      description: descriptionText || undefined,
    };
  }

  async getMangaDetails(mangaUrl: string): Promise<Partial<Manga>> {
    const response = await this.get(mangaUrl);
    return this.parseDetails(String(response.data), this.absUrl(mangaUrl));
  }

  async getChapterList(mangaUrl: string): Promise<Chapter[]> {
    const response = await this.get(mangaUrl);
    const $ = this.$(String(response.data));
    const scanlators = $('#comix_description a[href*="/translator/"]')
      .map((_, link) => $(link).text().trim())
      .get()
      .filter(Boolean);
    const dateText = $('.right_box li:has(img[data-src$="/date.svg"]) .cifra-info-set').first().text().trim();
    const chapter: Chapter = {
      name: 'Chapter',
      url: this.absUrl(mangaUrl),
    };
    if (scanlators.length > 0) chapter.scanlator = scanlators.join(', ');
    const parsed = dateText ? Date.parse(dateText) : NaN;
    if (Number.isFinite(parsed)) chapter.dateUpload = parsed;
    return [chapter];
  }

  async getPageList(chapterUrl: string): Promise<Page[]> {
    const response = await this.get(chapterUrl);
    const $ = this.$(String(response.data));
    const pages: Page[] = [];
    $('ul#comix_pages_ul > li img[data-src]').each((_, element) => {
      const source = $(element).attr('data-src');
      if (!source) return;
      pages.push({ imageUrl: this.absUrl(source), index: pages.length });
    });
    return pages;
  }
}

export default SexKomix2Scraper;
