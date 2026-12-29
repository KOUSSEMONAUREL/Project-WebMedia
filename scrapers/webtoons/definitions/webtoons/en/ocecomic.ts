import { BaseScraper } from '../../../engine/base';
import type { Chapter, Manga, Page, SearchResult } from '../../../engine/types';

interface InfoRow {
  label: string;
  values: string[];
}

export class OceComicScraper extends BaseScraper {
  readonly name = 'OceComic';
  readonly baseUrl = 'https://ocecomic.com';
  readonly lang = 'en';

  private listUrl(section: string, key: string, sort: string, page: number): string {
    return `${this.baseUrl}/${section}/${encodeURIComponent(key)}/${sort}/page/${page}`;
  }

  private comicIdFromUrl(mangaUrl: string): string | undefined {
    const trimmed = mangaUrl.trim();
    if (/^\d+$/.test(trimmed)) return trimmed;
    try {
      const url = new URL(trimmed, this.baseUrl);
      const segments = url.pathname.split('/').filter(Boolean);
      return segments.find(segment => /^\d+$/.test(segment));
    } catch {
      return undefined;
    }
  }

  private parseComics(html: string, page: number): SearchResult {
    const $ = this.$(html);
    const mangas: Manga[] = [];
    $('.items .item').each((_index, element) => {
      const item = $(element);
      const link = item.find('a:has(img)').first();
      const href = link.attr('href')?.trim();
      if (!href) return;
      const id = this.comicIdFromUrl(href);
      if (!id) return;
      const img = link.find('img').first();
      const title = img.attr('alt')?.trim() ?? '';
      if (!title) return;
      const cover = img.attr('src')?.trim() ?? '';
      mangas.push({
        title,
        url: `${this.baseUrl}/comic/${id}`,
        thumbnailUrl: cover ? this.absUrl(cover).replace('/cover-s.', '/cover.') : '',
        lang: this.lang,
      });
    });
    const lastPageText = $('select[name=page] option').last().attr('value') ?? '0';
    const lastPage = Number.parseInt(lastPageText, 10);
    return {
      mangas,
      hasNextPage: Number.isFinite(lastPage) ? page < lastPage : mangas.length > 0,
    };
  }

  override async getPopular(page = 1): Promise<SearchResult> {
    const res = await this.get(this.listUrl('comic', 'all', 'popular', page));
    return this.parseComics(String(res.data), page);
  }

  override async getLatest(page = 1): Promise<SearchResult> {
    const res = await this.get(this.listUrl('comic', 'all', 'latest', page));
    return this.parseComics(String(res.data), page);
  }

  override async getSearch(query: string, page = 1): Promise<SearchResult> {
    const words = query.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
    if (!words) return this.getLatest(page);
    const res = await this.get(this.listUrl('search', words, 'latest', page));
    return this.parseComics(String(res.data), page);
  }

  private parseInfo(html: string): InfoRow[] {
    const $ = this.$(html);
    const rows: InfoRow[] = [];
    $('.page.home .info ul').each((_index, element) => {
      const row = $(element);
      const label = row.find('span').first().text().trim();
      const valueCell = row.find('li').last();
      if (!label || valueCell.length === 0) return;
      const values = valueCell.find('a').length > 0
        ? valueCell.find('a').map((_i, a) => $(a).text().trim()).get()
        : [valueCell.text().trim()];
      rows.push({ label, values: values.filter(Boolean) });
    });
    return rows;
  }

  override async getMangaDetails(mangaUrl: string): Promise<Partial<Manga>> {
    const id = this.comicIdFromUrl(mangaUrl);
    if (!id) return {};
    const res = await this.get(`${this.baseUrl}/comic/${id}`);
    const $ = this.$(String(res.data));
    const home = $('.page.home').first();
    if (home.length === 0) return {};
    const title = home.find('h1').first().text().trim();
    if (!title) return {};
    const info = this.parseInfo(String(res.data));
    const getValues = (label: string): string[] => info.find(row => row.label === label)?.values ?? [];
    const author = getValues('Writer').join(', ');
    const publisher = getValues('Publisher').join(', ');
    const genre = [...getValues('Theme'), ...getValues('Genre')]
      .filter((value, index, array) => array.indexOf(value) === index)
      .join(', ');
    const description = home.find('.about').text().trim();
    const cover = home.find('figure img').first().attr('src') ?? '';
    const extra = publisher ? `\nPublisher: ${publisher}` : '';
    return {
      title,
      url: `${this.baseUrl}/comic/${id}`,
      thumbnailUrl: cover ? this.absUrl(cover) : '',
      lang: this.lang,
      author: author || undefined,
      artist: author || undefined,
      genre: genre || undefined,
      description: description ? `${description}${extra}` : extra.trim() || undefined,
    };
  }

  override async getChapterList(mangaUrl: string): Promise<Chapter[]> {
    const id = this.comicIdFromUrl(mangaUrl);
    if (!id) return [];
    const res = await this.get(`${this.baseUrl}/comic/${id}`);
    const $ = this.$(String(res.data));
    const chapters: Chapter[] = [];
    $('.issues a.issue-link').each((_index, element) => {
      const link = $(element);
      const href = link.attr('href')?.trim();
      if (!href) return;
      let path: string;
      try {
        const url = new URL(href, this.baseUrl);
        path = url.pathname.split('/').filter(Boolean).slice(0, 3).join('/');
      } catch {
        return;
      }
      if (!path) return;
      const name = link.text().trim() || path.split('/').pop() || 'Chapter';
      const numberMatch = name.match(/\d+(?:\.\d+)?/);
      chapters.push({
        name,
        url: `${this.baseUrl}/${path}`,
        chapterNumber: numberMatch ? Number.parseFloat(numberMatch[0]) : undefined,
      });
    });
    return chapters.reverse();
  }

  override async getPageList(chapterUrl: string): Promise<Page[]> {
    let url: URL;
    try {
      url = new URL(chapterUrl, this.baseUrl);
    } catch {
      return [];
    }
    const path = url.pathname.split('/').filter(Boolean).slice(0, 3).join('/');
    if (!path) return [];
    const res = await this.get(`${this.baseUrl}/${path}`);
    const $ = this.$(String(res.data));
    const pages: Page[] = [];
    $('.page.issue figure img').each((_index, element) => {
      const src = $(element).attr('src')?.trim();
      if (!src) return;
      pages.push({ index: pages.length, imageUrl: this.absUrl(src) });
    });
    return pages;
  }
}
