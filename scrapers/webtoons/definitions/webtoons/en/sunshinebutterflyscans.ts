import { createDecipheriv } from 'node:crypto';
import { BaseScraper } from '../../../engine/base';
import type { Manga, MangaStatus, Chapter, Page, SearchResult } from '../../../engine/types';

const CHAPTERS_URL = 'https://wings.sbs/json/chapters.json';
const COVER_URL = 'https://wings.sbs/images/projcoverjpeg/';
const GOOGLE_DRIVE_FIRST = 'https://www.googleapis.com/drive/v3/files?q="';
const GOOGLE_DRIVE_SECOND = '"+in+parents&key=AIzaSyDDWjOHN1UPcafkwyJLO7fX1gmVyntIozs&orderBy=name_natural&fields=files(id,name,imageMediaMetadata)&pageSize=250';
const IMGUR_FIRST = 'https://api.imgur.com/3/album/';
const IMGUR_SECOND = '/images';
const IMGUR_CLIENT_ID = '227a2add62d2c9c';
const KEY = Buffer.from('YX+1nM4KgfaYwNE3/MPcTg==', 'base64');
const IV = Buffer.from('279GjT2Xu9LZBkI4zLzIAg==', 'base64');

interface EntryDto {
  series: string;
  timestamp: string;
  num: number;
  chname: string;
  AlbumID: string;
  projectname: string;
  projectdesc: string;
  projectaltname: string;
  projectauthor: string;
  projectartist: string;
  projectthumb: string;
  projectstatus: string;
  projecttags: string;
}

interface DriveResponseDto {
  files?: DriveFileDto[];
}

interface DriveFileDto {
  id: string;
  name: string;
  imageMediaMetadata?: { width?: number };
}

interface ImgurResponseDto {
  data?: ImgurImageDto[];
}

interface ImgurImageDto {
  link: string;
}

function toStatus(status: string): MangaStatus {
  switch (status) {
    case 'current': return 1;
    case 'complete': return 0;
    case 'dropped': return 2;
    case 'licensed': return 3;
    default: return undefined;
  }
}

function decryptAlbumId(value: string): string {
  const decipher = createDecipheriv('aes-128-cbc', KEY, IV);
  return Buffer.concat([decipher.update(Buffer.from(value, 'base64')), decipher.final()]).toString('utf8');
}

function timestampMs(value: string): number | undefined {
  const seconds = Number(value);
  return Number.isFinite(seconds) && seconds > 0 ? seconds * 1000 : undefined;
}

export class SunshineButterflyScansScraper extends BaseScraper {
  readonly name = 'Sunshine Butterfly Scans';
  readonly baseUrl = 'https://wings.sbs';
  readonly lang = 'en';

  private entriesPromise?: Promise<EntryDto[]>;

  private async getEntries(): Promise<EntryDto[]> {
    if (!this.entriesPromise) {
      this.entriesPromise = this.get(CHAPTERS_URL, {
        headers: { Accept: 'application/json', 'X-Requested-With': 'XMLHttpRequest' },
      }).then(res => res.data as EntryDto[]).catch(error => {
        this.entriesPromise = undefined;
        throw error;
      });
    }
    return this.entriesPromise;
  }

  private groupEntries(entries: EntryDto[]): EntryDto[][] {
    const groups = new Map<string, EntryDto[]>();
    for (const entry of entries) {
      const key = entry.projectname || entry.series;
      const group = groups.get(key);
      if (group) group.push(entry);
      else groups.set(key, [entry]);
    }
    return [...groups.values()].map(group => group.sort((a, b) => b.num - a.num));
  }

  private toManga(entry: EntryDto): Manga {
    return {
      title: entry.series,
      url: `/projects?n=${entry.projectname}`,
      thumbnailUrl: COVER_URL + entry.projectthumb,
      description: entry.projectdesc || undefined,
      genre: entry.projecttags.split(',').map(tag => tag.trim()).filter(Boolean).join(', ') || undefined,
      status: toStatus(entry.projectstatus),
      author: entry.projectauthor || undefined,
      artist: entry.projectartist || undefined,
      lang: this.lang,
    };
  }

  private toChapter(entry: EntryDto): Chapter {
    return {
      name: entry.chname,
      url: `/read?series=${entry.projectname}&num=${entry.num}`,
      chapterNumber: entry.num,
      dateUpload: timestampMs(entry.timestamp),
    };
  }

  private projectNameFromUrl(value: string): string | null {
    try {
      const parsed = new URL(value, this.baseUrl);
      if (parsed.pathname !== '/projects') return null;
      return parsed.searchParams.get('n');
    } catch {
      return null;
    }
  }

  private async findGroup(projectName: string | null): Promise<EntryDto[] | null> {
    if (!projectName) return null;
    const groups = this.groupEntries(await this.getEntries());
    const exact = groups.find(group => group[0].projectname === projectName);
    if (exact) return exact;
    const lower = projectName.toLowerCase();
    return groups.find(group => group[0].projectname.toLowerCase() === lower) ?? null;
  }

  private async singleProject(projectName: string): Promise<SearchResult> {
    const group = await this.findGroup(projectName);
    return {
      mangas: group ? [this.toManga(group[0])] : [],
      hasNextPage: false,
    };
  }

  override async getPopular(): Promise<SearchResult> {
    const groups = this.groupEntries(await this.getEntries())
      .sort((a, b) => a[0].series.localeCompare(b[0].series));
    return {
      mangas: groups.map(group => this.toManga(group[0])),
      hasNextPage: false,
    };
  }

  override async getLatest(): Promise<SearchResult> {
    const groups = this.groupEntries(await this.getEntries())
      .sort((a, b) => {
        const left = timestampMs(a[0].timestamp) ?? Number.MAX_SAFE_INTEGER;
        const right = timestampMs(b[0].timestamp) ?? Number.MAX_SAFE_INTEGER;
        return right - left;
      });
    return {
      mangas: groups.map(group => this.toManga(group[0])),
      hasNextPage: false,
    };
  }

  override async getSearch(query = '', _page = 1): Promise<SearchResult> {
    const trimmed = query.trim();
    if (/^https?:\/\//i.test(trimmed) || trimmed.startsWith('/projects')) {
      const projectName = this.projectNameFromUrl(trimmed);
      if (projectName) return this.singleProject(projectName);
    }
    const needle = trimmed.toLowerCase();
    const groups = this.groupEntries(await this.getEntries())
      .filter(group => group[0].series.toLowerCase().includes(needle))
      .sort((a, b) => a[0].series.localeCompare(b[0].series));
    return {
      mangas: groups.map(group => this.toManga(group[0])),
      hasNextPage: false,
    };
  }

  override async getMangaDetails(mangaUrl: string): Promise<Partial<Manga>> {
    const group = await this.findGroup(this.projectNameFromUrl(mangaUrl));
    return group ? this.toManga(group[0]) : {};
  }

  override async getChapterList(mangaUrl: string): Promise<Chapter[]> {
    const group = await this.findGroup(this.projectNameFromUrl(mangaUrl));
    return group ? group.map(entry => this.toChapter(entry)) : [];
  }

  override async getPageList(chapterUrl: string): Promise<Page[]> {
    const parsed = new URL(chapterUrl, this.baseUrl);
    const series = parsed.searchParams.get('series');
    const num = Number(parsed.searchParams.get('num'));
    if (!series || !Number.isFinite(num)) return [];
    const entries = await this.getEntries();
    const chapter = entries.find(entry => entry.projectname === series && entry.num === num);
    if (!chapter) throw new Error(`Sunshine Butterfly Scans: chapter not found: ${chapterUrl}`);

    const decrypted = decryptAlbumId(chapter.AlbumID);
    if (decrypted.length > 10) {
      const response = await this.get(`${GOOGLE_DRIVE_FIRST}${decrypted}${GOOGLE_DRIVE_SECOND}`, {
        headers: { Accept: 'application/json' },
      });
      const files = [...((response.data as DriveResponseDto).files ?? [])]
        .sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0));
      return files.map((file, index) => ({
        index,
        imageUrl: `https://lh3.googleusercontent.com/d/${file.id}=w${file.imageMediaMetadata?.width ?? 1000}`,
      }));
    }

    const response = await this.get(`${IMGUR_FIRST}${decrypted}${IMGUR_SECOND}`, {
      headers: { Accept: 'application/json', Authorization: `Client-ID ${IMGUR_CLIENT_ID}` },
    });
    return ((response.data as ImgurResponseDto).data ?? []).map((item, index) => ({
      index,
      imageUrl: item.link,
    }));
  }
}
