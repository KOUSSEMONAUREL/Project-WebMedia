import { BaseScraper } from '../../../engine/base';
import type { Chapter, Manga, Page, SearchResult } from '../../../engine/types';

interface PixivSeriesRef {
  id?: string;
  title?: string;
  userId?: string;
  user_id?: string;
  coverImage?: unknown;
}

interface PixivAuthor {
  user_id?: string;
  user_name?: string;
}

interface PixivIllust {
  id?: string;
  title?: string;
  url?: string;
  type?: string;
  is_ad_container?: number;
  upload_timestamp?: number;
  x_restrict?: string;
  tags?: string[];
  comment?: string;
  author_details?: PixivAuthor;
  series?: PixivSeriesRef | null;
}

interface PixivApiResponse<T> {
  error?: boolean;
  message?: string;
  body?: T;
}

interface PixivPageUrls {
  thumb_mini?: string;
  small?: string;
  regular?: string;
  original?: string;
}

interface PixivPageEntry {
  urls?: PixivPageUrls;
}

interface PixivSeriesDetails {
  series?: {
    title?: string;
    caption?: string;
    coverImage?: unknown;
  };
  series_contents?: PixivIllust[];
}

interface PixivNextData {
  props?: {
    pageProps?: {
      userIds?: number[];
      userData?: {
        users?: Record<string, { name?: string; imageBig?: string; comment?: string }>;
      };
    };
  };
}

export class PixivScraper extends BaseScraper {
  readonly name = 'Pixiv';
  readonly baseUrl = 'https://www.pixiv.net';
  readonly lang = 'en';

  private readonly headers = {
    Accept: 'application/json',
    Referer: 'https://www.pixiv.net/',
  };

  private api(path: string, params: Record<string, string | number> = {}): string {
    const query = new URLSearchParams();
    for (const [key, value] of Object.entries(params)) query.set(key, String(value));
    query.set('lang', this.lang);
    return `${this.baseUrl}${path}?${query.toString()}`;
  }

  private async apiGet<T>(path: string, params: Record<string, string | number> = {}): Promise<T> {
    const response = await this.get(this.api(path, params), { headers: this.headers });
    const payload = response.data as PixivApiResponse<T>;
    if (payload?.error) throw new Error(payload.message || 'Pixiv API error');
    return payload?.body as T;
  }

  private coverUrl(value: unknown): string | undefined {
    return typeof value === 'string' && value.trim() ? value : undefined;
  }

  private toManga(illust: PixivIllust): Manga | null {
    const id = illust.id;
    if (!id) return null;
    const series = illust.series;
    if (series?.id) {
      const userId = series.userId || series.user_id || illust.author_details?.user_id;
      return {
        title: series.title || illust.title || `Pixiv series ${series.id}`,
        url: `${this.baseUrl}/user/${userId || '0'}/series/${series.id}`,
        thumbnailUrl: this.coverUrl(series.coverImage) || illust.url || '',
        lang: this.lang,
      };
    }
    return {
      title: illust.title || `Pixiv #${id}`,
      url: `${this.baseUrl}/artworks/${id}`,
      thumbnailUrl: illust.url || '',
      lang: this.lang,
    };
  }

  private toMangaList(illusts: PixivIllust[], seen = new Set<string>()): Manga[] {
    const mangas: Manga[] = [];
    for (const illust of illusts) {
      if (illust.is_ad_container === 1 || illust.type === '2') continue;
      const manga = this.toManga(illust);
      if (!manga || seen.has(manga.url)) continue;
      seen.add(manga.url);
      mangas.push(manga);
    }
    return mangas;
  }

  async getPopular(page = 1): Promise<SearchResult> {
    const ranking = await this.apiGet<{ ranking?: { illustId?: string }[] }>(
      '/touch/ajax/ranking/illust',
      { mode: 'daily', type: 'manga', page },
    );
    const ids = (ranking.ranking || [])
      .map(entry => entry.illustId)
      .filter((id): id is string => Boolean(id));
    if (!ids.length) return { mangas: [], hasNextPage: false };
    const query = ids.map(id => `illust_ids[]=${encodeURIComponent(id)}`).join('&');
    const response = await this.get(
      `${this.baseUrl}/touch/ajax/illust/details/many?${query}&lang=${this.lang}`,
      { headers: this.headers },
    );
    const payload = response.data as PixivApiResponse<{ illust_details?: PixivIllust[] }>;
    const illusts = payload?.body?.illust_details || [];
    return { mangas: this.toMangaList(illusts), hasNextPage: illusts.length > 0 };
  }

  async getLatest(page = 1): Promise<SearchResult> {
    const body = await this.apiGet<{ illusts?: PixivIllust[] }>('/touch/ajax/latest', {
      type: 'manga',
      p: page,
    });
    const illusts = body.illusts || [];
    return { mangas: this.toMangaList(illusts), hasNextPage: illusts.length > 0 };
  }

  async getSearch(query: string, page = 1): Promise<SearchResult> {
    const trimmed = query.trim();
    const aid = /^aid:(\d+)$/.exec(trimmed);
    if (aid) {
      return {
        mangas: [{ title: `Pixiv #${aid[1]}`, url: `${this.baseUrl}/artworks/${aid[1]}`, thumbnailUrl: '', lang: this.lang }],
        hasNextPage: false,
      };
    }
    const sid = /^sid:(\d+)$/.exec(trimmed);
    if (sid) {
      const details = await this.apiGet<PixivSeriesDetails>(`/touch/ajax/illust/series/${sid[1]}`);
      const first = details.series_contents?.[0];
      const userId = first?.author_details?.user_id || '0';
      return {
        mangas: [
          {
            title: details.series?.title || `Pixiv series ${sid[1]}`,
            url: `${this.baseUrl}/user/${userId}/series/${sid[1]}`,
            thumbnailUrl: this.coverUrl(details.series?.coverImage) || first?.url || '',
            lang: this.lang,
          },
        ],
        hasNextPage: false,
      };
    }
    const userId = /^user:(\d+)$/.exec(trimmed);
    if (userId) {
      return this.getUserMangaList(userId[1]);
    }
    const body = await this.apiGet<{ illusts?: PixivIllust[] }>('/touch/ajax/search/illusts', {
      word: trimmed,
      s_mode: 's_tc',
      p: page,
    });
    const illusts = body.illusts || [];
    return { mangas: this.toMangaList(illusts), hasNextPage: illusts.length > 0 };
  }

  private async getUserMangaList(userId: string): Promise<SearchResult> {
    const users = await this.getSearchUsers(userId);
    const user = users.find(entry => entry.userId === userId) || users[0];
    if (!user) return { mangas: [], hasNextPage: false };
    return {
      mangas: [
        {
          title: user.name || `User ${userId}`,
          url: `${this.baseUrl}/users/${userId}`,
          thumbnailUrl: user.imageBig || '',
          lang: this.lang,
        },
      ],
      hasNextPage: false,
    };
  }

  private async getSearchUsers(nick: string): Promise<{ userId: string; name?: string; imageBig?: string }[]> {
    const url = new URL(`${this.baseUrl}/search/users`);
    url.searchParams.set('s_mode', 's_usr');
    url.searchParams.set('nick', nick);
    url.searchParams.set('i', '1');
    url.searchParams.set('comment', '');
    url.searchParams.set('lang', this.lang);
    const response = await this.get(url.toString(), {
      headers: {
        ...this.headers,
        Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
      },
    });
    const html = String(response.data || '');
    const match = /<script[^>]*id="__NEXT_DATA__"[^>]*>([\s\S]*?)<\/script>/.exec(html);
    if (!match) return [];
    try {
      const data = JSON.parse(match[1]) as PixivNextData;
      const props = data.props?.pageProps;
      const users = props?.userData?.users || {};
      return (props?.userIds || []).map(id => {
        const info = users[String(id)];
        return { userId: String(id), name: info?.name, imageBig: info?.imageBig };
      });
    } catch {
      return [];
    }
  }

  private parseTarget(mangaUrl: string): { kind: 'illust'; id: string } | { kind: 'series'; userId: string; id: string } | { kind: 'user'; id: string } | null {
    const absolute = this.absUrl(mangaUrl);
    const path = absolute.replace(/^https?:\/\/[^/]+/, '').replace(/^\/en\//, '/');
    const illust = /^\/artworks\/(\d+)/.exec(path);
    if (illust) return { kind: 'illust', id: illust[1] };
    const series = /^\/user\/([^/]+)\/series\/(\d+)/.exec(path);
    if (series) return { kind: 'series', userId: series[1], id: series[2] };
    const user = /^\/users\/(\d+)/.exec(path);
    if (user) return { kind: 'user', id: user[1] };
    return null;
  }

  private toChapter(illust: PixivIllust, number?: number): Chapter | null {
    if (!illust.id) return null;
    return {
      name: illust.title || `Pixiv #${illust.id}`,
      url: `${this.baseUrl}/artworks/${illust.id}`,
      chapterNumber: number,
      dateUpload: (illust.upload_timestamp || 0) * 1000,
    };
  }

  private async fetchIllustDetails(id: string): Promise<PixivIllust | undefined> {
    const body = await this.apiGet<{ illust_details?: PixivIllust }>('/touch/ajax/illust/details', {
      illust_id: id,
    });
    return body.illust_details;
  }

  private async fetchSeriesContents(seriesId: string): Promise<PixivIllust[]> {
    const result: PixivIllust[] = [];
    let lastOrder = 0;
    for (let page = 0; page < 50; page += 1) {
      const body = await this.apiGet<{ series_contents?: PixivIllust[] }>(
        `/touch/ajax/illust/series_content/${seriesId}`,
        { last_order: lastOrder },
      );
      const contents = body.series_contents || [];
      if (!contents.length) break;
      result.push(...contents);
      lastOrder += contents.length;
    }
    return result;
  }

  private async fetchUserIllusts(userId: string): Promise<PixivIllust[]> {
    const result: PixivIllust[] = [];
    for (let page = 1; page <= 50; page += 1) {
      const body = await this.apiGet<{ illusts?: PixivIllust[] }>('/touch/ajax/user/illusts', {
        id: userId,
        p: page,
      });
      const illusts = (body.illusts || []).filter(illust => illust.is_ad_container !== 1);
      if (!illusts.length) break;
      result.push(...illusts);
    }
    return result;
  }

  async getChapterList(mangaUrl: string): Promise<Chapter[]> {
    const target = this.parseTarget(mangaUrl);
    if (!target) return [];
    if (target.kind === 'illust') {
      let illust: PixivIllust | undefined;
      try {
        illust = await this.fetchIllustDetails(target.id);
      } catch {
        illust = undefined;
      }
      return [this.toChapter(illust || { id: target.id, title: `Pixiv #${target.id}` }, 1)].filter(
        (chapter): chapter is Chapter => chapter !== null,
      );
    }
    const illusts =
      target.kind === 'series'
        ? await this.fetchSeriesContents(target.id)
        : await this.fetchUserIllusts(target.id);
    return illusts
      .map((illust, index) => this.toChapter(illust, illusts.length - index))
      .filter((chapter): chapter is Chapter => chapter !== null);
  }

  async getPageList(chapterUrl: string): Promise<Page[]> {
    const target = this.parseTarget(chapterUrl);
    if (!target || target.kind !== 'illust') return [];
    const pages = await this.apiGet<PixivPageEntry[]>(`/ajax/illust/${target.id}/pages`);
    return (pages || [])
      .map(page => page.urls?.original || page.urls?.regular || page.urls?.small || page.urls?.thumb_mini || '')
      .map((imageUrl, index) => ({ index, imageUrl }))
      .filter(page => Boolean(page.imageUrl));
  }

  async getMangaDetails(mangaUrl: string): Promise<Partial<Manga>> {
    const target = this.parseTarget(mangaUrl);
    if (!target) return {};
    if (target.kind === 'illust') {
      const illust = await this.fetchIllustDetails(target.id);
      if (!illust) return {};
      return {
        title: illust.title,
        author: illust.author_details?.user_name,
        artist: illust.author_details?.user_name,
        description: illust.comment,
        genre: illust.tags?.join(', '),
        thumbnailUrl: illust.url || '',
      };
    }
    if (target.kind === 'series') {
      const body = await this.apiGet<PixivSeriesDetails>(`/touch/ajax/illust/series/${target.id}`);
      const first = body.series_contents?.[0];
      const tags = Array.from(new Set((body.series_contents || []).flatMap(illust => illust.tags || [])));
      return {
        title: body.series?.title,
        description: body.series?.caption,
        author: first?.author_details?.user_name,
        artist: first?.author_details?.user_name,
        genre: tags.join(', ') || undefined,
        thumbnailUrl: this.coverUrl(body.series?.coverImage) || first?.url || '',
      };
    }
    const users = await this.getSearchUsers(target.id);
    const user = users.find(entry => entry.userId === target.id) || users[0];
    return {
      title: user?.name,
      author: user?.name,
      artist: user?.name,
      thumbnailUrl: user?.imageBig,
    };
  }
}

export default PixivScraper;
