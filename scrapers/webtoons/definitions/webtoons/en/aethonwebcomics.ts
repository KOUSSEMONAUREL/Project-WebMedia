import * as cheerio from 'cheerio';
import { BaseScraper } from '../../../engine/base';
import type { Chapter, Manga, MangaStatus, Page, SearchResult } from '../../../engine/types';

interface Rendered {
  rendered?: string;
}

interface SeriesMeta {
  webcomic_status?: string;
  webcomic_series_card_image_id?: number;
  webcomic_series_description?: string;
  webcomic_logline?: string;
  webcomic_age_rating?: string;
  webcomic_update_cadence?: string;
  webcomic_update_day?: string;
}

interface Term {
  taxonomy?: string;
  name?: string;
}

interface Series {
  slug?: string;
  title?: Rendered;
  meta?: SeriesMeta;
  _embedded?: {
    'wp:term'?: Term[][];
  };
}

const SERIES_FIELDS =
  'slug,title,_links,_embedded,meta.webcomic_status,meta.webcomic_series_card_image_id,' +
  'meta.webcomic_series_description,meta.webcomic_logline,meta.webcomic_age_rating,' +
  'meta.webcomic_update_cadence,meta.webcomic_update_day';
const EPISODE_SERIES_FIELDS = 'meta.webcomic_series_id';

export class AethonWebcomicsScraper extends BaseScraper {
  readonly name = 'Aethon Webcomics';
  readonly baseUrl = 'https://aethonwebcomics.com';
  readonly lang = 'en';

  private readonly apiBase = `${this.baseUrl}/wp-json/wp/v2`;

  private titleCase(value: string): string {
    return value
      .split('_')
      .map(word => (word ? word[0].toUpperCase() + word.slice(1) : word))
      .join(' ');
  }

  private decodeHtml(html: string): string {
    const $ = cheerio.load(`<body>${html}</body>`);
    return $('body').text().trim();
  }

  private termNames(series: Series, taxonomy: string): string[] {
    const groups = series._embedded?.['wp:term'] ?? [];
    return groups
      .flat()
      .filter(term => term?.taxonomy === taxonomy && typeof term.name === 'string')
      .map(term => term.name as string);
  }

  private buildDescription(meta: SeriesMeta): string | undefined {
    if (!meta) return undefined;
    const status = meta.webcomic_status ?? '';
    const schedule = [meta.webcomic_update_cadence ?? '', meta.webcomic_update_day ?? '']
      .filter(Boolean)
      .map(value => this.titleCase(value))
      .join(' on ');
    const launch = status === 'coming_soon' ? 'Coming Soon' : '';
    const ageRating = meta.webcomic_age_rating ? this.titleCase(meta.webcomic_age_rating) : '';
    const info = [launch, ageRating, schedule].filter(Boolean).join(' · ');
    const fragment = cheerio.load(meta.webcomic_series_description ?? '');
    const paragraphs = fragment('p')
      .map((_, element) => fragment(element).text().trim())
      .get()
      .filter(Boolean);
    const logline = meta.webcomic_logline ?? '';
    const tagline = paragraphs.includes(logline) ? '' : logline;
    return [info, tagline, ...paragraphs].filter(Boolean).join('\n\n') || undefined;
  }

  private toManga(series: Series, cover: string | undefined): Manga | null {
    if (typeof series.slug !== 'string' || !series.slug) return null;
    const title = this.decodeHtml(series.title?.rendered ?? '');
    if (!title) return null;
    const meta = series.meta ?? {};
    const rawStatus = meta.webcomic_status ?? '';
    let status: MangaStatus;
    if (rawStatus === 'ongoing') status = 1;
    else if (rawStatus === 'hiatus' || rawStatus === 'between_seasons') status = 3;
    else if (rawStatus === 'complete') status = 0;
    const authors = this.termNames(series, 'webcomic_writer');
    const artists = this.termNames(series, 'webcomic_artist');
    const genres = this.termNames(series, 'webcomic_genre');
    return {
      title,
      url: this.mangaUrl(series.slug),
      thumbnailUrl: cover ?? '',
      lang: this.lang,
      author: authors.join(', ') || undefined,
      artist: artists.join(', ') || undefined,
      genre: genres.join(', ') || undefined,
      description: this.buildDescription(meta),
      status,
    };
  }

  private mangaUrl(slug: string): string {
    return `${this.baseUrl}/webcomics/${slug}/`;
  }

  private slugFromUrl(mangaUrl: string): string {
    const segments = new URL(mangaUrl, `${this.baseUrl}/`).pathname.split('/').filter(Boolean);
    const index = segments.indexOf('webcomics');
    return index >= 0 ? segments[index + 1] ?? '' : '';
  }

  private seriesParams(): URLSearchParams {
    return new URLSearchParams({
      per_page: '24',
      _embed: 'wp:term',
      _fields: SERIES_FIELDS,
    });
  }

  private async apiGet<T>(route: string, params: URLSearchParams): Promise<{ data: T; headers: Record<string, unknown> }> {
    const response = await this.get(`${this.apiBase}/${route}?${params.toString()}`, {
      headers: { Accept: 'application/json, text/plain, */*' },
    });
    return { data: response.data as T, headers: response.headers as Record<string, unknown> };
  }

  private async fetchCovers(ids: number[]): Promise<Map<number, string>> {
    const covers = new Map<number, string>();
    const unique = [...new Set(ids.filter(id => Number.isFinite(id)))];
    if (unique.length === 0) return covers;
    const params = new URLSearchParams({
      include: unique.join(','),
      per_page: '100',
      _fields: 'id,source_url',
    });
    const { data } = await this.apiGet<Array<{ id: number; source_url: string }>>('media', params);
    if (Array.isArray(data)) {
      for (const media of data) {
        if (typeof media.id === 'number' && typeof media.source_url === 'string') {
          covers.set(media.id, media.source_url);
        }
      }
    }
    return covers;
  }

  private async fetchSeries(params: URLSearchParams, page: number): Promise<SearchResult> {
    params.set('page', String(page));
    const { data, headers } = await this.apiGet<Series[]>('webcomic_series', params);
    const seriesList = Array.isArray(data) ? data : [];
    const coverIds = seriesList
      .map(series => series.meta?.webcomic_series_card_image_id)
      .filter((id): id is number => typeof id === 'number');
    const covers = await this.fetchCovers(coverIds);
    const mangas: Manga[] = [];
    for (const series of seriesList) {
      const id = series.meta?.webcomic_series_card_image_id;
      const manga = this.toManga(series, typeof id === 'number' ? covers.get(id) : undefined);
      if (manga) mangas.push(manga);
    }
    const totalPagesRaw = headers['x-wp-totalpages'];
    const totalPages = Number.parseInt(String(totalPagesRaw ?? ''), 10);
    return {
      mangas,
      hasNextPage: Number.isFinite(totalPages) && page < totalPages,
    };
  }

  async getPopular(page = 1): Promise<SearchResult> {
    const params = this.seriesParams();
    params.set('orderby', 'date');
    params.set('order', 'asc');
    return this.fetchSeries(params, page);
  }

  async getLatest(page = 1): Promise<SearchResult> {
    const episodeParams = new URLSearchParams({
      per_page: '100',
      _fields: EPISODE_SERIES_FIELDS,
    });
    const { data } = await this.apiGet<Array<{ meta?: { webcomic_series_id?: number } }>>(
      'webcomic_episode',
      episodeParams,
    );
    const ids = new Set<number>();
    if (Array.isArray(data)) {
      for (const episode of data) {
        const id = episode?.meta?.webcomic_series_id;
        if (typeof id === 'number') ids.add(id);
      }
    }
    const params = this.seriesParams();
    params.set('include', [...ids].join(','));
    params.set('orderby', 'include');
    params.set('order', 'asc');
    return this.fetchSeries(params, page);
  }

  async getSearch(query: string, page = 1): Promise<SearchResult> {
    const params = this.seriesParams();
    params.set('orderby', 'date');
    params.set('order', 'asc');
    if (query.trim()) params.set('search', query.trim());
    return this.fetchSeries(params, page);
  }

  async getMangaDetails(mangaUrl: string): Promise<Partial<Manga>> {
    const slug = this.slugFromUrl(mangaUrl);
    if (!slug) return {};
    const params = this.seriesParams();
    params.set('slug', slug);
    const result = await this.fetchSeries(params, 1);
    return result.mangas[0] ?? {};
  }

  private async fetchDates(ids: number[]): Promise<Map<number, string>> {
    const dates = new Map<number, string>();
    for (let i = 0; i < ids.length; i += 100) {
      const chunk = ids.slice(i, i + 100);
      const params = new URLSearchParams({
        include: chunk.join(','),
        per_page: '100',
        _fields: 'id,date_gmt',
      });
      const { data } = await this.apiGet<Array<{ id: number; date_gmt: string }>>('webcomic_episode', params);
      if (Array.isArray(data)) {
        for (const episode of data) {
          if (typeof episode.id === 'number' && typeof episode.date_gmt === 'string') {
            dates.set(episode.id, episode.date_gmt);
          }
        }
      }
    }
    return dates;
  }

  async getChapterList(mangaUrl: string): Promise<Chapter[]> {
    const response = await this.get(mangaUrl);
    const $ = this.$(String(response.data));
    const cards = $('[data-webcomic-episode-page] .modfarm-webcomic-episode-card')
      .toArray()
      .filter(card => !$(card).find('.modfarm-webcomic-episode-card-meta').toArray().some(meta => $(meta).text().includes('Premium')));
    const episodes = cards
      .map(card => {
        const element = $(card);
        const rawId = element.attr('id') ?? '';
        const id = Number.parseInt(rawId.replace('webcomic-episode-', ''), 10);
        const link = element.find('a').first().attr('href');
        const title = element.find('.modfarm-webcomic-episode-card-title').text().trim();
        const numberText = element.find('.modfarm-webcomic-episode-number').first().text().trim().replace(/^#/, '');
        const chapterNumber = Number.parseFloat(numberText);
        return { id, link, title, chapterNumber };
      })
      .filter(episode => Number.isFinite(episode.id) && episode.link && episode.title);
    const dates = await this.fetchDates(episodes.map(episode => episode.id));
    return episodes.map(episode => {
      const chapter: Chapter = {
        name: episode.title,
        url: this.absUrl(episode.link as string),
        chapterNumber: Number.isFinite(episode.chapterNumber) ? episode.chapterNumber : -1,
      };
      const dateGmt = dates.get(episode.id);
      const parsed = dateGmt ? Date.parse(`${dateGmt}Z`) : NaN;
      chapter.dateUpload = Number.isFinite(parsed) ? parsed : 0;
      return chapter;
    });
  }

  async getPageList(chapterUrl: string): Promise<Page[]> {
    const response = await this.get(chapterUrl);
    const $ = this.$(String(response.data));
    if ($('.mf-member-lock').length > 0) {
      throw new Error('Premium episode: log in via WebView with an account that has Premium');
    }
    const pages: Page[] = [];
    $('[data-webcomic-reader] img[data-panel-img]').each((_, element) => {
      const src = $(element).attr('src');
      if (!src) return;
      pages.push({ imageUrl: this.absUrl(src), index: pages.length });
    });
    return pages;
  }
}

export default AethonWebcomicsScraper;
