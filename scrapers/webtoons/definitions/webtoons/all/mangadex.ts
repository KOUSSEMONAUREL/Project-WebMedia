import { BaseScraper } from '../../../engine/base';
import type { Manga, Chapter, Page, SearchResult, MangaStatus } from '../../../engine/types';

const API_URL = 'https://api.mangadex.org';
const CDN_URL = 'https://uploads.mangadex.org';
const MANGA_LIMIT = 20;
const LATEST_CHAPTER_LIMIT = 100;
const API_USER_AGENT = 'Tachiyomi Dalvik/2.1.0 (Linux; U; Android 13; Pixel 7 Build/TQ3A.230805.001)';

function isUuid(text: string): boolean {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(text);
}

function containsUuid(url: string): boolean {
  return /[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}/i.test(url);
}

function getMangaListOffset(page: number): string {
  return (MANGA_LIMIT * (page - 1)).toString();
}

function getLatestChapterOffset(page: number): string {
  return (LATEST_CHAPTER_LIMIT * (page - 1)).toString();
}

interface PaginatedResponseDto<T> {
  result: string;
  response?: string;
  data: T[];
  limit: number;
  offset: number;
  total: number;
}

interface ResponseDto<T> {
  result: string;
  response?: string;
  data: T | null;
}

interface MangaDataDto {
  id: string;
  type?: string;
  attributes?: MangaAttributesDto | null;
  relationships: EntityDto[];
}

interface EntityDto {
  id: string;
  type?: string;
  attributes?: any;
  relationships: EntityDto[];
}

interface MangaAttributesDto {
  title: Record<string, string>;
  altTitles: Record<string, string>[];
  description: Record<string, string>;
  originalLanguage?: string;
  year?: number;
  lastVolume?: string;
  lastChapter?: string;
  contentRating?: string;
  publicationDemographic?: string;
  status?: string;
  tags: TagDto[];
}

interface TagDto {
  id: string;
  attributes?: TagAttributesDto | null;
}

interface TagAttributesDto {
  group: string;
  name?: Record<string, string>;
}

interface ChapterDataDto {
  id: string;
  attributes?: ChapterAttributesDto | null;
  relationships: EntityDto[];
}

interface ChapterAttributesDto {
  title?: string;
  volume?: string;
  chapter?: string;
  translatedLanguage?: string;
  pages: number;
  publishAt: string;
  updatedAt?: string;
  readableAt?: string;
  externalUrl?: string;
  isUnavailable?: boolean;
}

interface CoverArtDto {
  id: string;
  attributes?: CoverArtAttributesDto | null;
  relationships: EntityDto[];
}

interface CoverArtAttributesDto {
  fileName?: string;
  locale?: string;
}

interface AtHomeDto {
  baseUrl: string;
  chapter: AtHomeChapterDto;
}

interface AtHomeChapterDto {
  hash: string;
  data: string[];
  dataSaver: string[];
}

interface AggregateDto {
  result: string;
  volumes?: Record<string, AggregateVolume>;
}

interface AggregateVolume {
  volume: string;
  count: string;
  chapters: Record<string, AggregateChapter>;
}

interface AggregateChapter {
  chapter: string;
  count: string;
}

type MangaListDto = PaginatedResponseDto<MangaDataDto>;
type ChapterListDto = PaginatedResponseDto<ChapterDataDto>;
type CoverArtListDto = PaginatedResponseDto<CoverArtDto>;

export class MangadexScraper extends BaseScraper {
  readonly name = 'MangaDex';
  readonly baseUrl = 'https://mangadex.org';
  readonly lang = 'all';

  private dexLang = 'en';

  private apiGet(pathOrUrl: string) {
    return this.get(pathOrUrl, { headers: { 'User-Agent': API_USER_AGENT } });
  }

  async getPopular(page: number): Promise<SearchResult> {
    const url = new URL(`${API_URL}/manga`);
    url.searchParams.set('order[followedCount]', 'desc');
    url.searchParams.set('hasAvailableChapters', 'true');
    url.searchParams.set('availableTranslatedLanguage[]', this.dexLang);
    url.searchParams.set('limit', MANGA_LIMIT.toString());
    url.searchParams.set('offset', getMangaListOffset(page));
    url.searchParams.set('includes[]', 'cover_art');
    url.searchParams.set('contentRating[]', 'safe');
    url.searchParams.set('contentRating[]', 'suggestive');
    url.searchParams.set('contentRating[]', 'erotica');
    url.searchParams.set('contentRating[]', 'pornographic');

    const response = await this.apiGet(url.toString());
    return this.parseMangaListResponse(response.data);
  }

  async getSearch(query: string, page?: number): Promise<SearchResult> {
    const p = page ?? 1;
    const trimmedQuery = query.trim();

    if (query.startsWith('id:')) {
      const mangaId = query.slice(3);
      const url = new URL(`${API_URL}/manga`);
      url.searchParams.set('ids[]', mangaId);
      url.searchParams.set('includes[]', 'cover_art');
      url.searchParams.set('contentRating[]', 'safe');
      url.searchParams.set('contentRating[]', 'suggestive');
      url.searchParams.set('contentRating[]', 'erotica');
      url.searchParams.set('contentRating[]', 'pornographic');
      const response = await this.apiGet(url.toString());
      return this.parseMangaListResponse(response.data);
    }

    if (query.startsWith('ch:')) {
      const chapterId = query.slice(3);
      const chapterUrl = `${API_URL}/chapter/${chapterId}`;
      const chapterResp = await this.apiGet(chapterUrl);
      const chapterDto = chapterResp.data as ResponseDto<ChapterDataDto>;
      const mangaRel = chapterDto.data?.relationships.find(r => r.type === 'manga');
      if (!mangaRel) throw new Error('Unable to find manga from chapter');
      return this.getSearch(`id:${mangaRel.id}`, p);
    }

    if (query.startsWith('author:')) {
      const authorId = query.slice(7);
      const url = new URL(`${API_URL}/manga`);
      url.searchParams.set('authorOrArtist', authorId);
      url.searchParams.set('limit', MANGA_LIMIT.toString());
      url.searchParams.set('offset', getMangaListOffset(p));
      url.searchParams.set('includes[]', 'cover_art');
      url.searchParams.set('contentRating[]', 'safe');
      url.searchParams.set('contentRating[]', 'suggestive');
      url.searchParams.set('contentRating[]', 'erotica');
      url.searchParams.set('contentRating[]', 'pornographic');
      const response = await this.apiGet(url.toString());
      return this.parseMangaListResponse(response.data);
    }

    if (query.startsWith('grp:')) {
      const groupId = query.slice(4);
      const url = new URL(`${API_URL}/manga`);
      url.searchParams.set('group', groupId);
      url.searchParams.set('limit', MANGA_LIMIT.toString());
      url.searchParams.set('offset', getMangaListOffset(p));
      url.searchParams.set('includes[]', 'cover_art');
      url.searchParams.set('contentRating[]', 'safe');
      url.searchParams.set('contentRating[]', 'suggestive');
      url.searchParams.set('contentRating[]', 'erotica');
      url.searchParams.set('contentRating[]', 'pornographic');
      const response = await this.apiGet(url.toString());
      return this.parseMangaListResponse(response.data);
    }

    if (query.startsWith('usr:')) {
      const uploader = query.slice(4);
      const url = new URL(`${API_URL}/chapter`);
      url.searchParams.set('offset', getLatestChapterOffset(p));
      url.searchParams.set('limit', LATEST_CHAPTER_LIMIT.toString());
      url.searchParams.set('translatedLanguage[]', this.dexLang);
      url.searchParams.set('order[publishAt]', 'desc');
      url.searchParams.set('includeFutureUpdates', '0');
      url.searchParams.set('uploader', uploader);
      url.searchParams.set('contentRating[]', 'safe');
      url.searchParams.set('contentRating[]', 'suggestive');
      url.searchParams.set('contentRating[]', 'erotica');
      url.searchParams.set('contentRating[]', 'pornographic');
      url.searchParams.set('includeFuturePublishAt', '0');
      const response = await this.apiGet(url.toString());
      return this.parseLatestUpdatesResponse(response.data);
    }

    if (query.startsWith('list:')) {
      const listId = query.slice(5);
      return this.getMangaListFromCustomList(listId, p);
    }

    const url = new URL(`${API_URL}/manga`);
    url.searchParams.set('limit', MANGA_LIMIT.toString());
    url.searchParams.set('offset', getMangaListOffset(p));
    url.searchParams.set('includes[]', 'cover_art');
    if (trimmedQuery) url.searchParams.set('title', trimmedQuery);
    url.searchParams.set('contentRating[]', 'safe');
    url.searchParams.set('contentRating[]', 'suggestive');
    url.searchParams.set('contentRating[]', 'erotica');
    url.searchParams.set('contentRating[]', 'pornographic');

    const response = await this.apiGet(url.toString());
    return this.parseMangaListResponse(response.data);
  }

  private async getMangaListFromCustomList(listId: string, page: number): Promise<SearchResult> {
    const listUrl = `${API_URL}/list/${listId}`;
    const listResp = await this.apiGet(listUrl);
    const listDto = listResp.data as ResponseDto<{ relationships: EntityDto[] }>;
    const mangaRels = (listDto.data?.relationships || []).filter(r => r.type === 'manga');
    if (mangaRels.length < 1) throw new Error('No series in list');

    const minIndex = (page - 1) * MANGA_LIMIT;
    const ids = mangaRels.slice(minIndex, minIndex + MANGA_LIMIT).map(r => r.id).filter(Boolean);

    const url = new URL(`${API_URL}/manga`);
    url.searchParams.set('limit', MANGA_LIMIT.toString());
    url.searchParams.set('offset', '0');
    url.searchParams.set('includes[]', 'cover_art');
    ids.forEach(id => url.searchParams.set('ids[]', id));
    url.searchParams.set('contentRating[]', 'safe');
    url.searchParams.set('contentRating[]', 'suggestive');
    url.searchParams.set('contentRating[]', 'erotica');
    url.searchParams.set('contentRating[]', 'pornographic');

    const response = await this.apiGet(url.toString());
    const mangas = (await this.parseMangaListResponse(response.data)).mangas;
    const hasNextPage = mangaRels.length / MANGA_LIMIT - (page - 1) > 1 && ids.length === MANGA_LIMIT;

    return { mangas, hasNextPage };
  }

  private async parseMangaListResponse(response: MangaListDto): Promise<SearchResult> {
    const data = response;
    if (data.data.length === 0) return { mangas: [], hasNextPage: false };

    const firstVolumeCovers = await this.fetchFirstVolumeCovers(data.data);
    const mangas: Manga[] = data.data.map(m => this.createBasicManga(m, firstVolumeCovers));

    return { mangas, hasNextPage: data.limit + data.offset < data.total };
  }

  private async parseLatestUpdatesResponse(response: ChapterListDto): Promise<SearchResult> {
    const chapterListDto = response;
    if (chapterListDto.data.length === 0) return { mangas: [], hasNextPage: false };

    const mangaIds = [...new Set(chapterListDto.data.flatMap(c =>
      c.relationships.filter(r => r.type === 'manga').map(r => r.id)
    ))];

    const mangaUrl = new URL(`${API_URL}/manga`);
    mangaUrl.searchParams.set('includes[]', 'cover_art');
    mangaUrl.searchParams.set('limit', mangaIds.length.toString());
    mangaIds.forEach(id => mangaUrl.searchParams.set('ids[]', id));
    mangaUrl.searchParams.set('contentRating[]', 'safe');
    mangaUrl.searchParams.set('contentRating[]', 'suggestive');
    mangaUrl.searchParams.set('contentRating[]', 'erotica');
    mangaUrl.searchParams.set('contentRating[]', 'pornographic');

    const mangaResp = await this.apiGet(mangaUrl.toString());
    const mangaListDto = mangaResp.data as MangaListDto;
    const mangaMap = new Map(mangaListDto.data.map(m => [m.id, m]));
    const firstVolumeCovers = await this.fetchFirstVolumeCovers(mangaListDto.data);

    const mangas = mangaIds.map(id => mangaMap.get(id)).filter(Boolean).map(m => this.createBasicManga(m!, firstVolumeCovers));
    return { mangas, hasNextPage: chapterListDto.limit + chapterListDto.offset < chapterListDto.total };
  }

  private createBasicManga(mangaDataDto: MangaDataDto, firstVolumeCovers: Map<string, string>): Manga {
    const attr = mangaDataDto.attributes;
    const coverId = mangaDataDto.relationships.find(r => r.type === 'cover_art')?.id;
    const coverRel = mangaDataDto.relationships.find(r => r.type === 'cover_art');
    const fileName = firstVolumeCovers.get(mangaDataDto.id) || (coverRel as CoverArtDto)?.attributes?.fileName;

    const titleMap = attr?.title || {};
    const title = titleMap[this.dexLang] || Object.values(titleMap)[0] || '';

    const manga: Manga = {
      url: `/title/${mangaDataDto.id}`,
      title,
      thumbnailUrl: fileName ? `${CDN_URL}/covers/${mangaDataDto.id}/${fileName}` : '',
      lang: this.dexLang,
    };

    return manga;
  }

  async getMangaDetails(mangaUrl: string): Promise<Partial<Manga>> {
    const mangaId = mangaUrl.split('/').filter(Boolean).pop();
    if (!mangaId || !isUuid(mangaId)) return {};
    const url = new URL(`${API_URL}/manga/${mangaId}`);
    for (const include of ['cover_art', 'author', 'artist']) {
      url.searchParams.append('includes[]', include);
    }
    const response = await this.apiGet(url.toString());
    const dto = (response.data as ResponseDto<MangaDataDto>).data;
    const attr = dto?.attributes;
    if (!dto || !attr) return {};

    const titleMap = attr.title || {};
    const title = titleMap[this.dexLang] || Object.values(titleMap)[0] || '';
    const coverRel = dto.relationships.find(r => r.type === 'cover_art') as CoverArtDto | undefined;
    const fileName = coverRel?.attributes?.fileName;
    const relationshipNames = (type: string): string => dto.relationships
      .filter(r => r.type === type)
      .map(r => r.attributes?.name)
      .filter((name): name is string => typeof name === 'string' && name.trim().length > 0)
      .join(', ');
    const tags = (attr.tags ?? []).map((tag) => {
      const names = tag.attributes?.name ?? {};
      return names[this.dexLang] || Object.values(names)[0] || '';
    }).filter(Boolean);
    const altTitles = (attr.altTitles ?? []).map((names) => {
      return names[this.dexLang] || Object.values(names)[0] || '';
    }).filter(Boolean);
    const descriptions = attr.description || {};
    const description = descriptions[this.dexLang] || descriptions.en || Object.values(descriptions)[0] || '';
    const statuses: Record<string, MangaStatus> = {
      ongoing: 1,
      completed: 0,
      cancelled: 2,
      canceled: 2,
      hiatus: 3,
    };
    const altBlock = altTitles.length > 0 ? `Alternative titles:\n${altTitles.join('\n')}` : '';

    return {
      title,
      url: `/title/${mangaId}`,
      thumbnailUrl: fileName ? `${CDN_URL}/covers/${mangaId}/${fileName}` : '',
      lang: this.dexLang,
      author: relationshipNames('author') || undefined,
      artist: relationshipNames('artist') || undefined,
      description: [
        description,
        attr.year ? `Year: ${attr.year}` : '',
        altBlock,
      ].filter(Boolean).join('\n\n') || undefined,
      genre: [...new Set(tags)].join(', ') || undefined,
      status: statuses[(attr.status ?? '').toLowerCase()] ?? 3,
    };
  }

  async getChapterList(mangaUrl: string): Promise<Chapter[]> {
    const mangaId = mangaUrl.split('/').pop()!;
    const chapters: ChapterDataDto[] = [];

    let offset = 0;
    let hasNextPage = true;

    while (hasNextPage) {
      const url = new URL(`${API_URL}/manga/${mangaId}/feed`);
      url.searchParams.set('includes[]', 'scanlation_group');
      url.searchParams.set('includes[]', 'user');
      url.searchParams.set('limit', '500');
      url.searchParams.set('offset', offset.toString());
      url.searchParams.set('translatedLanguage[]', this.dexLang);
      url.searchParams.set('order[volume]', 'desc');
      url.searchParams.set('order[chapter]', 'desc');
      url.searchParams.set('includeFuturePublishAt', '0');
      url.searchParams.set('contentRating[]', 'safe');
      url.searchParams.set('contentRating[]', 'suggestive');
      url.searchParams.set('contentRating[]', 'erotica');
      url.searchParams.set('contentRating[]', 'pornographic');

      const response = await this.apiGet(url.toString());
      const data = response.data as ChapterListDto;
      chapters.push(...data.data);
      hasNextPage = data.limit + data.offset < data.total;
      offset = data.offset + data.limit;
    }

    return chapters
      .filter(c => {
        const attr = c.attributes;
        if (!attr?.externalUrl) return true;
        return attr.pages !== 0 && !(attr.pages === 1 && attr.updatedAt !== attr.readableAt);
      })
      .map(c => this.createChapter(c));
  }

  private createChapter(chapterDataDto: ChapterDataDto): Chapter {
    const attr = chapterDataDto.attributes!;
    const groups = chapterDataDto.relationships
      .filter(r => r.type === 'scanlation_group' || r.type === 'scanlationGroup')
      .map(r => (r as any).attributes?.name)
      .filter(Boolean)
      .join(' & ');

    const nameParts: string[] = [];
    if (attr.volume) nameParts.push(`Vol.${attr.volume}`);
    if (attr.chapter) nameParts.push(`Ch.${attr.chapter}`);
    if (attr.title) {
      if (nameParts.length > 0) nameParts.push('-');
      nameParts.push(attr.title);
    }
    if (nameParts.length === 0) nameParts.push('Oneshot');

    const dateUpload = attr.publishAt ? new Date(attr.publishAt).getTime() : undefined;

    return {
      url: `/chapter/${chapterDataDto.id}`,
      name: nameParts.join(' '),
      dateUpload,
      scanlator: groups || 'No Group',
      chapterNumber: attr.chapter ? parseFloat(attr.chapter) : undefined,
    };
  }

  async getPageList(chapterUrl: string): Promise<Page[]> {
    const chapterId = chapterUrl.split('/').pop()!;
    const atHomeUrl = `${API_URL}/at-home/server/${chapterId}`;
    const response = await this.apiGet(atHomeUrl);
    const atHomeDto = response.data as AtHomeDto;
    const host = atHomeDto.baseUrl;
    const hash = atHomeDto.chapter.hash;
    const pageSuffixes = atHomeDto.chapter.data.map(f => `/data/${hash}/${f}`);

    return pageSuffixes.map((suffix, index) => {
      const mdAtHomeMetadataUrl = `${host},${atHomeUrl},${Date.now()}`;
      return { index, url: mdAtHomeMetadataUrl, imageUrl: suffix };
    });
  }

  private async fetchFirstVolumeCovers(mangaList: MangaDataDto[]): Promise<Map<string, string>> {
    if (mangaList.length === 0) return new Map();

    const mangaIds = mangaList.map(m => m.id);
    const coverUrl = new URL(`${API_URL}/cover`);
    coverUrl.searchParams.set('order[volume]', 'asc');
    coverUrl.searchParams.set('limit', Math.min(mangaIds.length, 100).toString());
    coverUrl.searchParams.set('offset', '0');
    mangaIds.forEach(id => coverUrl.searchParams.set('manga[]', id));

    try {
      const response = await this.apiGet(coverUrl.toString());
      const result = response.data as CoverArtListDto;
      const map = new Map<string, string>();
      for (const cover of result.data) {
        const mangaRel = cover.relationships.find(r => r.type === 'manga');
        if (mangaRel && cover.attributes?.fileName) {
          if (!map.has(mangaRel.id)) {
            map.set(mangaRel.id, cover.attributes.fileName);
          }
        }
      }
      return map;
    } catch (err) {
      console.error(`Failed to fetch cover art from MangaDex: ${err instanceof Error ? err.message : err}`);
      return new Map();
    }
  }
}
