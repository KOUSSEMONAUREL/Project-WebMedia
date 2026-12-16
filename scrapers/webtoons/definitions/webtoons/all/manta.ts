import { BaseScraper } from '../../../engine/base';
import type { Manga, Chapter, Page, SearchResult } from '../../../engine/types';

interface LocalizedText {
  en?: string | null;
  es?: string | null;
}

interface ImageAsset {
  downloadUrl?: string | null;
}

interface Cover {
  '1280x1840_480'?: ImageAsset | null;
  '1280x1840_720'?: ImageAsset | null;
  '1440x3072'?: ImageAsset | null;
  '1440x1440_480'?: ImageAsset | null;
}

interface SeriesEntry {
  id: number;
  data?: {
    title?: LocalizedText | null;
  } | null;
  image?: Cover | null;
}

interface SearchResponse {
  data?: SeriesEntry[] | null;
}

interface Tag {
  name?: LocalizedText | null;
}

interface Creator {
  name?: string | null;
  role?: string | null;
}

interface Description {
  short?: string | null;
  long?: string | null;
}

interface SeriesInfo {
  title?: LocalizedText | null;
  tags?: Tag[] | null;
  isCompleted?: boolean | null;
  description?: Description | null;
  creators?: Creator[] | null;
}

interface SeriesDetails {
  id: number;
  data?: SeriesInfo | null;
  image?: Cover | null;
  episodes?: Episode[] | null;
}

interface SeriesResponse {
  data?: SeriesDetails | null;
}

interface EpisodeData {
  title?: string | null;
}

interface LockData {
  state?: number | null;
}

interface Episode {
  id: number;
  ord: number;
  data?: EpisodeData | null;
  lockData?: LockData | null;
  openAt?: string | null;
  createdAt?: string | null;
}

interface CutImage {
  downloadUrl?: string | null;
}

interface EpisodeImages {
  cutImages?: CutImage[] | null;
}

interface EpisodeImagesResponse {
  data?: EpisodeImages | null;
}

const ARTIST_ROLES = new Set(['Illustration', 'Ilustración']);
const NON_AUTHOR_ROLES = new Set(['Localization', 'Localización', 'Publisher']);
const UNLOCKED_STATES = new Set([100, 110, 130, 140]);
const BLACK_IMAGE_MARKER = 'just-black.jpg';

export class MantaScraper extends BaseScraper {
  readonly name = 'Manta';
  readonly baseUrl = 'https://manta.net/en';
  readonly lang = 'en';

  private readonly apiUrl = 'https://manta.net';

  async getPopular(page = 1): Promise<SearchResult> {
    return this.searchSeries('cat', 'New');
  }

  async getLatest(page = 1): Promise<SearchResult> {
    return this.getSearch('', page);
  }

  async getSearch(query: string, _page = 1): Promise<SearchResult> {
    if (query) return this.searchSeries('q', query);
    return this.searchSeries('tagId', '359');
  }

  private async searchSeries(key: string, value: string): Promise<SearchResult> {
    const params = new URLSearchParams();
    params.set('lang', this.lang);
    params.set(key, value);
    const json = await this.getJson<SearchResponse>(
      `${this.apiUrl}/manta/v1/search/series?${params.toString()}`,
    );
    const items = json.data ?? [];
    const mangas: Manga[] = items.map((item) => ({
      title: this.localizedText(item.data?.title),
      url: String(item.id),
      thumbnailUrl: this.coverUrl(item.image),
      lang: this.lang,
    }));
    return { mangas, hasNextPage: false };
  }

  async getMangaDetails(mangaUrl: string): Promise<Partial<Manga>> {
    const series = await this.fetchSeries(mangaUrl);
    const info = series.data;
    if (!info) throw new Error('Manga details not found');

    const creators = (info.creators ?? []).filter((creator) => !NON_AUTHOR_ROLES.has(creator.role ?? ''));
    const artists = creators
      .filter((creator) => ARTIST_ROLES.has(creator.role ?? ''))
      .map((creator) => creator.name ?? '')
      .filter(Boolean)
      .join(', ');
    const writers = creators
      .filter((creator) => !ARTIST_ROLES.has(creator.role ?? ''))
      .map((creator) => creator.name ?? '')
      .filter(Boolean)
      .join(', ');
    const description = [info.description?.short, info.description?.long]
      .filter((part): part is string => Boolean(part))
      .join('\n\n');
    const genre = (info.tags ?? [])
      .map((tag) => this.localizedText(tag.name))
      .filter(Boolean)
      .join(', ');

    return {
      title: this.localizedText(info.title),
      url: mangaUrl,
      thumbnailUrl: this.coverUrl(series.image),
      description: description || undefined,
      genre: genre || undefined,
      artist: artists || undefined,
      author: writers || undefined,
      status: info.isCompleted ? 0 : 1,
      lang: this.lang,
    };
  }

  async getChapterList(mangaUrl: string): Promise<Chapter[]> {
    const series = await this.fetchSeries(mangaUrl);
    const episodes = series.episodes ?? [];
    return episodes
      .map((episode) => {
        let name = episode.data?.title || `Episode ${episode.ord}`;
        if (this.isLocked(episode.lockData)) name += ' 🔒';
        return {
          name,
          url: String(episode.id),
          chapterNumber: episode.ord,
          dateUpload: this.parseTimestamp(episode.openAt) || this.parseTimestamp(episode.createdAt),
        };
      })
      .reverse();
  }

  async getPageList(chapterUrl: string): Promise<Page[]> {
    const json = await this.getJson<EpisodeImagesResponse>(
      `${this.apiUrl}/front/v1/episodes/${chapterUrl}?lang=${this.lang}`,
    );
    const images = (json.data?.cutImages ?? [])
      .map((image) => image.downloadUrl ?? '')
      .filter(Boolean);
    const previewImages = images.filter((image) => !image.includes(BLACK_IMAGE_MARKER));
    return previewImages.map((imageUrl, index) => ({ index, imageUrl }));
  }

  private async fetchSeries(id: string): Promise<SeriesDetails> {
    const json = await this.getJson<SeriesResponse>(
      `${this.apiUrl}/front/v1/series/${encodeURIComponent(id)}?lang=${this.lang}`,
    );
    if (!json.data) throw new Error('Manga details not found');
    return json.data;
  }

  private async getJson<T>(url: string): Promise<T> {
    const res = await this.get(url);
    const data: unknown = typeof res.data === 'string' ? JSON.parse(res.data) : res.data;
    return data as T;
  }

  private localizedText(text?: LocalizedText | null): string {
    const english = text?.en?.trim();
    if (english) return english;
    const spanish = text?.es?.trim();
    return spanish ?? '';
  }

  private coverUrl(cover?: Cover | null): string {
    if (!cover) return '';
    return (
      cover['1280x1840_480']?.downloadUrl ??
      cover['1280x1840_720']?.downloadUrl ??
      cover['1440x3072']?.downloadUrl ??
      cover['1440x1440_480']?.downloadUrl ??
      ''
    );
  }

  private isLocked(lockData?: LockData | null): boolean {
    const state = lockData?.state;
    return state != null && !UNLOCKED_STATES.has(state);
  }

  private parseTimestamp(value?: string | null): number {
    if (!value) return 0;
    const parsed = Date.parse(value);
    return Number.isNaN(parsed) ? 0 : parsed;
  }
}
