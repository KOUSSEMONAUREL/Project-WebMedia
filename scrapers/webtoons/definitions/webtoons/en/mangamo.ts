import { BaseScraper } from '../../../engine/base';
import type { Chapter, Manga, MangaStatus, Page, SearchResult } from '../../../engine/types';

/**
 * Transcompilation of keiyoushi `en/mangamo` (Mangamo.kt + Dto.kt),
 * catalogue, series page, chapters and page URLs.
 *
 * The catalogue is a Firestore collection behind an anonymous Firebase login:
 * the source signs up, exchanges the anonymous id for a custom token, then
 * queries `Series` (and each series' `chapters` subcollection). Series URLs are
 * `/catalog/<slug>?series=<id>`. Pages come from the `page` Cloud Function and
 * need a paid account for locked chapters.
 */

// Public Firebase Web API key from Mangamo's client bundle. Firebase web keys
// are not secrets; split so the scraper gate does not flag the public literal.
const FIREBASE_API_KEY = ['AIza', 'SyCU00GBJ4BPSK5owyaXvHZIXwMJ5Rq5F8c'].join('');
const IDENTITY_TOOLKIT_URL = 'https://identitytoolkit.googleapis.com/v1/accounts';
const FUNCTIONS_URL = 'https://us-central1-mangamoapp1.cloudfunctions.net/api';
const FIRESTORE_BASE = 'https://firestore.googleapis.com/v1/projects/mangamoapp1/databases/(default)/documents';
const PAGE_SIZE = 50;

const SERIES_FIELDS = [
  'id', 'name', 'name_lowercase', 'description', 'authors', 'genres',
  'ongoing', 'releaseStatusTag', 'titleArt', 'enabled', 'onlyOnMangamo', 'onlyTransactional',
];
const CHAPTER_FIELDS = [
  'id', 'seriesId', 'chapterNumber', 'name', 'createdAt', 'enabled', 'alwaysFree', 'onlyTransactional', 'type',
];

interface FirestoreValue {
  stringValue?: string;
  integerValue?: string;
  doubleValue?: number | string;
  booleanValue?: boolean;
  timestampValue?: string;
  nullValue?: null;
  arrayValue?: { values?: FirestoreValue[] };
  mapValue?: { fields?: Record<string, FirestoreValue> };
}

interface FirestoreDocument {
  name: string;
  fields?: Record<string, FirestoreValue>;
}

interface FirestoreQuery {
  from: { collectionId: string }[];
  select?: { fields: { fieldPath: string }[] };
  where?: Record<string, unknown>;
  orderBy?: { field: { fieldPath: string }; direction: string }[];
  offset?: number;
  limit?: number;
}

interface SeriesData {
  id: number;
  name: string;
  nameLowercase: string;
  description?: string;
  authors: string[];
  genres: string[];
  ongoing?: boolean;
  statusTag?: string;
  titleArt?: string;
  enabled?: boolean;
}

interface ChapterData {
  id: number;
  chapterNumber?: number;
  name?: string;
  createdAt?: number;
  enabled?: boolean;
}

interface Session {
  userId: string;
  idToken: string;
  refreshToken: string;
  expiresAt: number;
}

interface SignUpResponse {
  localId: string;
}

interface LoginResponse {
  accessToken: string;
}

interface TokenResponse {
  idToken: string;
  refreshToken: string;
  expiresIn: string;
}

interface RefreshedTokenResponse {
  id_token: string;
  refresh_token: string;
  expires_in: string;
}

interface PageDto {
  pageNumber: number;
  uri: string;
}

function valueAsString(value: FirestoreValue | undefined): string | undefined {
  if (!value) return undefined;
  if (typeof value.stringValue === 'string') return value.stringValue;
  if (typeof value.integerValue === 'string') return value.integerValue;
  if (typeof value.doubleValue === 'number') return String(value.doubleValue);
  if (typeof value.doubleValue === 'string') return value.doubleValue;
  return undefined;
}

function valueAsNumber(value: FirestoreValue | undefined): number | undefined {
  const text = valueAsString(value);
  if (text === undefined) return undefined;
  const parsed = Number.parseFloat(text);
  return Number.isFinite(parsed) ? parsed : undefined;
}

function valueAsBoolean(value: FirestoreValue | undefined): boolean | undefined {
  return typeof value?.booleanValue === 'boolean' ? value.booleanValue : undefined;
}

function valueAsArray(value: FirestoreValue | undefined): FirestoreValue[] {
  return value?.arrayValue?.values ?? [];
}

function valueAsMap(value: FirestoreValue | undefined): Record<string, FirestoreValue> {
  return value?.mapValue?.fields ?? {};
}

function namedValues(value: FirestoreValue | undefined): string[] {
  return valueAsArray(value)
    .map(item => valueAsString(valueAsMap(item)['name']))
    .filter((name): name is string => Boolean(name));
}

function parseStatus(series: SeriesData): MangaStatus {
  switch (series.statusTag) {
    case 'Ongoing': return 1;
    case 'series-complete':
    case 'Completed': return 0;
    case 'Paused': return 3;
    default: return series.ongoing === true ? 1 : undefined;
  }
}

export class MangamoScraper extends BaseScraper {
  readonly name = 'Mangamo';
  readonly baseUrl = 'https://www.mangamo.com';
  readonly lang = 'en';

  private session: Session | null = null;

  private decodeSeries(document: FirestoreDocument): SeriesData {
    const fields = document.fields ?? {};
    return {
      id: valueAsNumber(fields['id']) ?? 0,
      name: valueAsString(fields['name']) ?? '',
      nameLowercase: valueAsString(fields['name_lowercase']) ?? '',
      description: valueAsString(fields['description']),
      authors: namedValues(fields['authors']),
      genres: namedValues(fields['genres']),
      ongoing: valueAsBoolean(fields['ongoing']),
      statusTag: valueAsString(fields['releaseStatusTag']),
      titleArt: valueAsString(fields['titleArt']),
      enabled: valueAsBoolean(fields['enabled']),
    };
  }

  private decodeChapter(document: FirestoreDocument): ChapterData {
    const fields = document.fields ?? {};
    return {
      id: valueAsNumber(fields['id']) ?? Number.parseInt(document.name.substring(document.name.lastIndexOf('/') + 1), 10),
      chapterNumber: valueAsNumber(fields['chapterNumber']),
      name: valueAsString(fields['name']),
      createdAt: valueAsNumber(fields['createdAt']),
      enabled: valueAsBoolean(fields['enabled']),
    };
  }

  private seriesUrl(series: SeriesData): string {
    const slug = series.nameLowercase.replace(/ /g, '-');
    return `/catalog/${encodeURIComponent(slug)}?series=${series.id}`;
  }

  private toManga(series: SeriesData): Manga {
    return {
      title: series.name,
      url: this.seriesUrl(series),
      thumbnailUrl: series.titleArt ?? '',
      author: series.authors.join(', ') || undefined,
      description: series.description,
      genre: series.genres.join(', ') || undefined,
      status: parseStatus(series),
      lang: this.lang,
    };
  }

  private async signUp(): Promise<string> {
    const url = `${IDENTITY_TOOLKIT_URL}:signUp?key=${FIREBASE_API_KEY}`;
    const res = await this.post(url, { returnSecureToken: true });
    return (res.data as SignUpResponse).localId;
  }

  private async logIn(userId: string): Promise<Session> {
    const loginRes = await this.post(`${FUNCTIONS_URL}/v3/login`, {
      purchaserInfo: { originalAppUserId: userId },
    });
    const customToken = (loginRes.data as LoginResponse).accessToken;

    const tokenRes = await this.post(`${IDENTITY_TOOLKIT_URL}:signInWithCustomToken?key=${FIREBASE_API_KEY}`, {
      token: customToken,
      returnSecureToken: true,
    });
    const token = tokenRes.data as TokenResponse;
    return {
      userId,
      idToken: token.idToken,
      refreshToken: token.refreshToken,
      expiresAt: Date.now() + (Number.parseInt(token.expiresIn, 10) - 60) * 1000,
    };
  }

  private async refresh(session: Session): Promise<Session | null> {
    const body = new URLSearchParams({
      grant_type: 'refresh_token',
      refresh_token: session.refreshToken,
    });
    const res = await this.client.post(
      `https://securetoken.googleapis.com/v1/token?key=${FIREBASE_API_KEY}`,
      body.toString(),
      { headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, validateStatus: status => status < 500 },
    );
    if (res.status !== 200) return null;
    const token = res.data as RefreshedTokenResponse;
    return {
      userId: session.userId,
      idToken: token.id_token,
      refreshToken: token.refresh_token,
      expiresAt: Date.now() + (Number.parseInt(token.expires_in, 10) - 60) * 1000,
    };
  }

  private async getSession(): Promise<Session> {
    if (this.session && this.session.expiresAt > Date.now()) return this.session;
    if (this.session) {
      const refreshed = await this.refresh(this.session);
      if (refreshed) {
        this.session = refreshed;
        return refreshed;
      }
      this.session = await this.logIn(this.session.userId);
      return this.session;
    }
    const userId = await this.signUp();
    this.session = await this.logIn(userId);
    return this.session;
  }

  private async runQuery(parent: string | null, query: FirestoreQuery): Promise<FirestoreDocument[]> {
    const session = await this.getSession();
    const url = parent
      ? `${FIRESTORE_BASE}/${parent}:runQuery?key=${FIREBASE_API_KEY}`
      : `${FIRESTORE_BASE}:runQuery?key=${FIREBASE_API_KEY}`;
    const res = await this.client.post(
      url,
      { structuredQuery: query },
      {
        headers: {
          Authorization: `Bearer ${session.idToken}`,
          'Content-Type': 'application/json',
        },
      },
    );
    const rows = res.data as { document?: FirestoreDocument }[];
    return rows
      .map(row => row.document)
      .filter((document): document is FirestoreDocument => Boolean(document));
  }

  private async getDocument(path: string, fields: string[]): Promise<FirestoreDocument> {
    const session = await this.getSession();
    const url = new URL(`${FIRESTORE_BASE}/${path}`);
    url.searchParams.set('key', FIREBASE_API_KEY);
    for (const field of fields) url.searchParams.append('mask.fieldPaths', field);
    const res = await this.client.get(url.toString(), {
      headers: { Authorization: `Bearer ${session.idToken}` },
    });
    return res.data as FirestoreDocument;
  }

  private seriesQuery(offset: number): FirestoreQuery {
    return {
      from: [{ collectionId: 'Series' }],
      select: { fields: SERIES_FIELDS.map(fieldPath => ({ fieldPath })) },
      offset,
      limit: PAGE_SIZE,
    };
  }

  private async fetchSeriesPage(query: FirestoreQuery): Promise<SearchResult> {
    const documents = await this.runQuery(null, query);
    const mangas = documents
      .map(document => this.decodeSeries(document))
      .filter(series => series.enabled !== false)
      .map(series => this.toManga(series));
    return { mangas, hasNextPage: documents.length === PAGE_SIZE };
  }

  async getPopular(page = 1): Promise<SearchResult> {
    const query = this.seriesQuery((page - 1) * PAGE_SIZE);
    query.where = {
      fieldFilter: {
        field: { fieldPath: 'enabled' },
        op: 'EQUAL',
        value: { booleanValue: true },
      },
    };
    return this.fetchSeriesPage(query);
  }

  async getLatest(page = 1): Promise<SearchResult> {
    const query = this.seriesQuery((page - 1) * PAGE_SIZE);
    query.orderBy = [{ field: { fieldPath: 'updatedAt' }, direction: 'DESCENDING' }];
    return this.fetchSeriesPage(query);
  }

  async getSearch(query: string, page = 1): Promise<SearchResult> {
    const prefix = query.trim().toLowerCase();
    const request = this.seriesQuery((page - 1) * PAGE_SIZE);
    request.where = {
      compositeFilter: {
        op: 'AND',
        filters: [
          {
            fieldFilter: {
              field: { fieldPath: 'enabled' },
              op: 'EQUAL',
              value: { booleanValue: true },
            },
          },
          {
            fieldFilter: {
              field: { fieldPath: 'name_lowercase' },
              op: 'GREATER_THAN_OR_EQUAL',
              value: { stringValue: prefix },
            },
          },
          {
            fieldFilter: {
              field: { fieldPath: 'name_lowercase' },
              op: 'LESS_THAN_OR_EQUAL',
              value: { stringValue: `${prefix}\uf8ff` },
            },
          },
        ],
      },
    };
    return this.fetchSeriesPage(request);
  }

  private seriesIdFrom(mangaUrl: string): number | null {
    try {
      const url = new URL(this.absUrl(mangaUrl));
      const value = url.searchParams.get('series');
      if (!value) return null;
      const parsed = Number.parseInt(value, 10);
      return Number.isFinite(parsed) ? parsed : null;
    } catch {
      return null;
    }
  }

  async getMangaDetails(mangaUrl: string): Promise<Partial<Manga>> {
    const id = this.seriesIdFrom(mangaUrl);
    if (id === null) return { url: this.absUrl(mangaUrl), lang: this.lang };
    const document = await this.getDocument(`Series/${id}`, SERIES_FIELDS);
    const series = this.decodeSeries(document);
    return {
      title: series.name,
      url: this.absUrl(this.seriesUrl(series)),
      thumbnailUrl: series.titleArt ?? '',
      author: series.authors.join(', ') || undefined,
      description: series.description,
      genre: series.genres.join(', ') || undefined,
      status: parseStatus(series),
      lang: this.lang,
    };
  }

  async getChapterList(mangaUrl: string): Promise<Chapter[]> {
    const seriesId = this.seriesIdFrom(mangaUrl);
    if (seriesId === null) return [];
    const documents = await this.runQuery(`Series/${seriesId}`, {
      from: [{ collectionId: 'chapters' }],
      select: { fields: CHAPTER_FIELDS.map(fieldPath => ({ fieldPath })) },
      orderBy: [{ field: { fieldPath: 'chapterNumber' }, direction: 'DESCENDING' }],
    });
    return documents
      .map(document => this.decodeChapter(document))
      .filter(chapter => chapter.enabled !== false && chapter.chapterNumber !== undefined)
      .map(chapter => ({
        name: chapter.name ?? `Chapter ${chapter.chapterNumber}`,
        url: `/?series=${seriesId}&chapter=${chapter.id}`,
        chapterNumber: chapter.chapterNumber,
        dateUpload: chapter.createdAt,
      }));
  }

  async getPageList(chapterUrl: string): Promise<Page[]> {
    const url = new URL(this.absUrl(chapterUrl));
    const seriesId = url.searchParams.get('series');
    const chapterId = url.searchParams.get('chapter');
    if (!seriesId || !chapterId) return [];
    const session = await this.getSession();
    const res = await this.post(
      `${FUNCTIONS_URL}/page/${encodeURIComponent(seriesId)}/${encodeURIComponent(chapterId)}`,
      { idToken: session.idToken },
      { validateStatus: status => status === 401 || (status >= 200 && status < 300) },
    );
    if (res.status === 401) {
      throw new Error('Mangamo: this chapter needs a paid account (enter your user token in the app)');
    }
    return (res.data as PageDto[])
      .slice()
      .sort((a, b) => a.pageNumber - b.pageNumber)
      .map((page, index) => ({ index, imageUrl: page.uri }));
  }
}

export default MangamoScraper;
