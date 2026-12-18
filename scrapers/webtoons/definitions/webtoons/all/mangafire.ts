import { createDecipheriv, createHmac } from 'node:crypto';
import { inflateRawSync } from 'node:zlib';
import { BaseScraper } from '../../../engine/base';
import type { Manga, Chapter, Page, SearchResult, MangaStatus } from '../../../engine/types';

const BASE_URL = 'https://mangafire.to';
const LIMIT = 50;
const SIGN_KEY = Buffer.from('094a0f89c9824dc1c39867de5ad376c0173f4f48554d3bed808732de70132e96', 'hex');
const DATA_KEY = Buffer.from('b60ceae8b003f9d2e44e28cd96bc90b041c675b05a2062bbad46032ee2783ec7', 'hex');
const IV_SIZE = 12;
const AUTH_TAG_SIZE = 16;

interface ApiMetaDto {
  last_page?: number;
  has_more?: boolean;
}

interface ApiResponseDto<T> {
  data?: T[];
  meta?: ApiMetaDto | null;
}

interface PosterDto {
  small?: string | null;
  medium?: string | null;
  large?: string | null;
}

interface MangaDto {
  id: string;
  slug?: string | null;
  title: string;
  poster?: PosterDto | null;
}

interface EntityDto {
  name: string;
}

interface MangaDetailsDto {
  id: string;
  slug?: string | null;
  title: string;
  type?: string | null;
  status?: string | null;
  poster?: PosterDto | null;
  synopsis_html?: string | null;
  authors?: EntityDto[] | null;
  artists?: EntityDto[] | null;
  genres?: EntityDto[] | null;
  themes?: EntityDto[] | null;
  demographics?: EntityDto[] | null;
}

interface MangaDetailsResponseDto {
  data: MangaDetailsDto;
}

interface ChapterDto {
  id: string;
  number: number;
  name?: string | null;
  created_at?: number | null;
  type?: string | null;
}

interface PageDto {
  url: string;
}

interface PagesResponseDto {
  data?: {
    pages?: { items?: PageDto[] } | PageDto[] | null;
  };
}

function decryptApiBody(body: Buffer): Buffer {
  const iv = body.subarray(0, IV_SIZE);
  const encrypted = body.subarray(IV_SIZE);
  const tag = encrypted.subarray(encrypted.length - AUTH_TAG_SIZE);
  const ciphertext = encrypted.subarray(0, encrypted.length - AUTH_TAG_SIZE);
  const decipher = createDecipheriv('aes-256-gcm', DATA_KEY, iv);
  decipher.setAuthTag(tag);
  const compressed = Buffer.concat([decipher.update(ciphertext), decipher.final()]);
  return inflateRawSync(compressed);
}

function signVrf(target: string): string {
  const period = Math.floor(Date.now() / 600_000).toString(36);
  const mac = createHmac('sha256', SIGN_KEY)
    .update(`${period}\n${target}`)
    .digest('base64url')
    .slice(0, 16);
  return `utl.${period}.${mac}`;
}

function getHid(url: string): string {
  const lastPart = url.replace(/\/+$/, '').split('/').pop() ?? '';
  if (lastPart.includes('.')) return lastPart.split('.').pop() ?? lastPart;
  if (lastPart.includes('-')) return lastPart.split('-')[0];
  return lastPart;
}

function formatChapterNumber(number: number): string {
  return number.toString().replace(/\.0+$/, '');
}

function getChapterTarget(chapterUrl: string): { kind: 'chapter' | 'volume'; id: string } {
  let pathname = chapterUrl;
  try {
    pathname = new URL(chapterUrl, BASE_URL).pathname;
  } catch {
    pathname = chapterUrl.split(/[?#]/)[0];
  }
  const segments = pathname.split('/').filter(Boolean);
  const volumeIndex = segments.lastIndexOf('volume');
  if (volumeIndex >= 0 && segments[volumeIndex + 1]) {
    return { kind: 'volume', id: segments[volumeIndex + 1] };
  }
  const chapterIndex = segments.lastIndexOf('chapter');
  if (chapterIndex >= 0 && segments[chapterIndex + 1]) {
    return { kind: 'chapter', id: segments[chapterIndex + 1] };
  }
  const last = segments.pop() ?? '';
  if (last.includes('-chapter-')) return { kind: 'chapter', id: last.split('-chapter-')[0] };
  return { kind: 'chapter', id: last };
}

export class MangafireScraper extends BaseScraper {
  readonly name = 'MangaFire';
  readonly baseUrl = BASE_URL;
  readonly lang = 'all';

  private async apiGet<T>(path: string, params: Record<string, string> = {}): Promise<T> {
    const url = new URL(`${this.baseUrl}${path}`);
    for (const [key, value] of Object.entries(params)) url.searchParams.set(key, value);
    const target = `${url.pathname}${url.search}`;
    url.searchParams.set('vrf', signVrf(target));
    const res = await this.get(url.toString(), {
      responseType: 'arraybuffer',
      headers: { Accept: 'application/json' },
    });
    const raw = Buffer.from(res.data);
    const payload = String(res.headers['x-enc'] ?? '') === '1' ? decryptApiBody(raw) : raw;
    return JSON.parse(payload.toString('utf8')) as T;
  }

  private toManga(item: MangaDto): Manga {
    const poster = item.poster;
    return {
      title: item.title,
      url: `/title/${item.id}${item.slug ? `-${item.slug}` : ''}`,
      thumbnailUrl: poster?.large ?? poster?.medium ?? poster?.small ?? '',
      lang: this.lang,
    };
  }

  private parseMangaList(data: ApiResponseDto<MangaDto>): SearchResult {
    return {
      mangas: (data.data ?? []).map(item => this.toManga(item)),
      hasNextPage: data.meta?.has_more ?? false,
    };
  }

  async getPopular(page = 1): Promise<SearchResult> {
    const data = await this.apiGet<ApiResponseDto<MangaDto>>('/api/v2/titles', {
      'order[views_30d]': 'desc',
      page: page.toString(),
      limit: LIMIT.toString(),
    });
    return this.parseMangaList(data);
  }

  async getLatest(page = 1): Promise<SearchResult> {
    const data = await this.apiGet<ApiResponseDto<MangaDto>>('/api/v2/titles', {
      'order[chapter_updated_at]': 'desc',
      page: page.toString(),
      limit: LIMIT.toString(),
    });
    return this.parseMangaList(data);
  }

  async getSearch(query: string, page = 1): Promise<SearchResult> {
    const params: Record<string, string> = {
      page: page.toString(),
      limit: LIMIT.toString(),
    };
    const trimmed = query.trim();
    if (trimmed) params.keyword = trimmed;
    const data = await this.apiGet<ApiResponseDto<MangaDto>>('/api/v2/titles', params);
    return this.parseMangaList(data);
  }

  async getMangaDetails(mangaUrl: string): Promise<Partial<Manga>> {
    const hid = getHid(mangaUrl);
    const data = await this.apiGet<MangaDetailsResponseDto>(`/api/v2/titles/${encodeURIComponent(hid)}`);
    const d = data.data;
    let status: MangaStatus;
    switch (d.status?.toLowerCase()) {
      case 'releasing':
        status = 1;
        break;
      case 'finished':
        status = 0;
        break;
      case 'on_hiatus':
        status = 3;
        break;
      case 'discontinued':
        status = 2;
        break;
      default:
        status = undefined;
    }
    const genreParts: string[] = [];
    if (d.type) genreParts.push(d.type.charAt(0).toUpperCase() + d.type.slice(1));
    if (d.genres) genreParts.push(...d.genres.map(g => g.name));
    if (d.demographics) genreParts.push(...d.demographics.map(g => g.name));
    if (d.themes) genreParts.push(...d.themes.map(g => g.name));
    const poster = d.poster;
    const description = d.synopsis_html
      ? d.synopsis_html.replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim()
      : undefined;
    return {
      title: d.title,
      url: mangaUrl,
      thumbnailUrl: poster?.large ?? poster?.medium ?? poster?.small ?? '',
      author: d.authors?.map(a => a.name).join(', ') || undefined,
      artist: d.artists?.map(a => a.name).join(', ') || undefined,
      description: description || undefined,
      genre: genreParts.join(', ') || undefined,
      status,
      lang: this.lang,
    };
  }

  async getChapterList(mangaUrl: string): Promise<Chapter[]> {
    const hid = getHid(mangaUrl);
    const baseMangaUrl = mangaUrl.replace(/\/+$/, '');
    const chapters: Chapter[] = [];
    let page = 1;
    let lastPage = 1;
    do {
      const data = await this.apiGet<ApiResponseDto<ChapterDto>>(
        `/api/v2/titles/${encodeURIComponent(hid)}/chapters`,
        {
          language: 'en',
          order: 'desc',
          page: page.toString(),
          limit: '200',
          with_total: '1',
        },
      );
      for (const ch of data.data ?? []) {
        chapters.push({
          name: `Ch. ${formatChapterNumber(ch.number)}${ch.name ? ` - ${ch.name}` : ''}`,
          url: `${baseMangaUrl}/chapter/${ch.id}`,
          chapterNumber: ch.number,
          scanlator: ch.type ?? 'Unknown',
          dateUpload: ch.created_at ? ch.created_at * 1000 : undefined,
        });
      }
      lastPage = data.meta?.last_page ?? 1;
      page++;
    } while (page <= lastPage);
    return chapters;
  }

  async getPageList(chapterUrl: string): Promise<Page[]> {
    const target = getChapterTarget(chapterUrl);
    const data = await this.apiGet<PagesResponseDto>(
      `/api/v2/${target.kind === 'volume' ? 'volumes' : 'chapters'}/${encodeURIComponent(target.id)}`,
    );
    const pages = data.data?.pages;
    const items = Array.isArray(pages) ? pages : pages?.items ?? [];
    return items.map((p, index) => ({ index, imageUrl: p.url }));
  }
}
