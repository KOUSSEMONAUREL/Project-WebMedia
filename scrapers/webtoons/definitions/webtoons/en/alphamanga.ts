import { BaseScraper } from '../../../engine/base';
import type { Manga, MangaStatus, Chapter, Page, SearchResult } from '../../../engine/types';

const MOBILE_UA =
  'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 ' +
  '(KHTML, like Gecko) Chrome/124.0.0.0 Mobile Safari/537.36';

const MONTHS: Record<string, number> = {
  Jan: 0,
  Feb: 1,
  Mar: 2,
  Apr: 3,
  May: 4,
  Jun: 5,
  Jul: 6,
  Aug: 7,
  Sep: 8,
  Oct: 9,
  Nov: 10,
  Dec: 11,
};

function parseJson(data: unknown): any {
  if (typeof data !== 'string') return data;
  try {
    return JSON.parse(data);
  } catch {
    return data;
  }
}

function parseTokyoDate(value: string | null | undefined): number | undefined {
  if (!value) return undefined;
  const match = /^([A-Za-z]{3})\s+(\d{1,2}),\s+(\d{4})\s+(\d{1,2}):(\d{2})$/.exec(value.trim());
  if (!match) {
    const parsed = Date.parse(value);
    return Number.isNaN(parsed) ? undefined : parsed;
  }
  const month = MONTHS[match[1].slice(0, 3)];
  if (month === undefined) return undefined;
  const day = Number(match[2]);
  const year = Number(match[3]);
  const hour = Number(match[4]);
  const minute = Number(match[5]);
  return Date.UTC(year, month, day, hour, minute) - 9 * 60 * 60 * 1000;
}

function extractKeys(placeholder: string): Buffer[] {
  const marker = placeholder.indexOf('base64,');
  const encoded = marker >= 0 ? placeholder.slice(marker + 7) : placeholder;
  const raw = Buffer.from(encoded.replace(/\s+/g, ''), 'base64');
  const keys: Buffer[] = [];
  let pos = 33;
  while (pos + 2 <= raw.length) {
    const count = raw.readUInt16LE(pos);
    const length = count * 8;
    const dataStart = pos + 2;
    const dataEnd = dataStart + length;
    if (dataEnd > raw.length) break;
    keys.push(raw.subarray(dataStart, dataEnd));
    pos = dataEnd;
  }
  return keys;
}

export class AlphaMangaScraper extends BaseScraper {
  readonly name = 'Alpha Manga';
  readonly baseUrl = 'https://www.alpha-manga.com';
  readonly lang = 'en';

  private mangaId(mangaUrl: string): string {
    const match = /\/manga\/(\d+)/.exec(mangaUrl);
    if (match) return match[1];
    const trimmed = mangaUrl.replace(/\/+$/, '').split('/').pop() ?? '';
    return /^\d+$/.test(trimmed) ? trimmed : '';
  }

  private mapManga(item: any): Manga | null {
    const id = item?.manga_sele_id;
    const title = typeof item?.title === 'string' ? item.title : '';
    if (id === undefined || id === null || !title) return null;
    return {
      title,
      url: `${this.baseUrl}/manga/${id}`,
      thumbnailUrl: typeof item?.banner_image_url === 'string' ? item.banner_image_url : '',
      lang: this.lang,
    };
  }

  async getPopular(page = 1): Promise<SearchResult> {
    return this.getSearch('', page);
  }

  async getSearch(query: string, page = 1): Promise<SearchResult> {
    const params = new URLSearchParams({
      query,
      progress: '',
      genre: '',
      page: String(page),
    });
    const res = await this.get(`${this.baseUrl}/manga/search.json?${params.toString()}`, {
      headers: { Accept: 'application/json, text/plain, */*' },
    });
    const data = parseJson(res.data);
    const items = Array.isArray(data?.data) ? data.data : [];
    const mangas = items
      .map((item: any) => this.mapManga(item))
      .filter((manga: Manga | null): manga is Manga => Boolean(manga));
    return {
      mangas,
      hasNextPage: Boolean(data?.has_more),
    };
  }

  async getMangaDetails(mangaUrl: string): Promise<Partial<Manga>> {
    const res = await this.get(mangaUrl);
    const $ = this.$(String(res.data));
    const labels = $('h3.p-manga-detail__about-label').toArray();
    const contributor = (role: string): string | undefined => {
      const names = labels
        .filter(el => $(el).text().includes(role))
        .map(el => {
          const text = $(el).text().trim();
          const slash = text.lastIndexOf('/');
          return (slash >= 0 ? text.slice(0, slash) : text).trim();
        })
        .filter(Boolean);
      return names.length > 0 ? names.join(', ') : undefined;
    };
    const statusText = $('.p-manga-detail__status p').first().text().trim();
    const statusMap: Record<string, MangaStatus> = {
      Ongoing: 1,
      Completed: 0,
      Suspended: 3,
    };
    const genres = $('.p-manga-detail__tags .c-tag').toArray()
      .map(el => $(el).text().trim())
      .filter(Boolean);
    const thumbnail = $('img.p-manga-detail__banner-image').first();
    const thumbnailSrc = thumbnail.attr('src') || thumbnail.attr('data-src') || '';
    const description = $('p.p-manga-detail__about-overview-text').first().text().trim();
    return {
      title: $('h1.c-h1').first().text().trim(),
      url: mangaUrl,
      thumbnailUrl: this.absUrl(thumbnailSrc),
      author: contributor('Author'),
      artist: contributor('Illustrator'),
      description: description || undefined,
      genre: genres.length > 0 ? genres.join(', ') : undefined,
      status: statusMap[statusText],
      lang: this.lang,
    };
  }

  async getChapterList(mangaUrl: string): Promise<Chapter[]> {
    const id = this.mangaId(mangaUrl);
    if (!id) return [];
    const res = await this.get(`${this.baseUrl}/manga/${id}/episodes.json`, {
      headers: { Accept: 'application/json, text/plain, */*' },
    });
    const data = parseJson(res.data);
    const episodes = Array.isArray(data?.episodes) ? data.episodes : [];
    const chapters: Chapter[] = [];
    for (const episode of episodes) {
      if (episode?.episode_no === undefined || episode?.episode_no === null) continue;
      const locked =
        episode.status !== 'free' &&
        episode.is_purchased === false &&
        episode.is_on_rental === false;
      const story = Number(episode.story_no);
      const title = typeof episode.title === 'string' ? episode.title : '';
      chapters.push({
        name: `${locked ? '🔒 ' : ''}${title}`,
        url: `${this.baseUrl}/manga/${id}/${episode.episode_no}?mode=vertical`,
        chapterNumber: Number.isFinite(story) ? story : -1,
        dateUpload: parseTokyoDate(episode.update_date),
      });
    }
    return chapters;
  }

  async getPageList(chapterUrl: string): Promise<Page[]> {
    const url = /\?/.test(chapterUrl) ? chapterUrl : `${chapterUrl}?mode=vertical`;
    const res = await this.get(url, {
      headers: { 'User-Agent': MOBILE_UA },
    });
    const $ = this.$(String(res.data));
    const viewer = $('viewer-manga-vertical').first();
    if (!viewer.length) {
      throw new Error('AlphaManga: log in and rent or purchase this chapter to read it');
    }
    const rawPages = viewer.attr('v-bind:pages') ?? viewer.attr(':pages') ?? '';
    let parsedPages: unknown;
    try {
      parsedPages = JSON.parse(rawPages);
    } catch {
      throw new Error('AlphaManga: unable to parse the page list');
    }
    const pages = Array.isArray(parsedPages)
      ? parsedPages.filter((item): item is string => typeof item === 'string' && item.startsWith('http'))
      : [];
    const keys = extractKeys(viewer.attr('placeholder') ?? '');
    if (keys.length < pages.length) {
      throw new Error(`AlphaManga: page key mismatch (${keys.length} keys for ${pages.length} pages)`);
    }
    return pages.map((imageUrl, index) => ({
      index,
      imageUrl: `${imageUrl}#key=${keys[index].toString('base64')}`,
    }));
  }
}
