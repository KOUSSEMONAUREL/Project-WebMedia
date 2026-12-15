import type { CheerioAPI } from 'cheerio';
import { BaseScraper, requestAbortStorage } from '../../../engine/base';
import type { Chapter, Manga, Page, SearchResult } from '../../../engine/types';

interface LivewireCall {
  method: string;
  params: string[];
  metadata: Record<string, unknown>;
}

interface LivewireComponent {
  snapshot: string;
  effects: {
    dispatches?: Array<{ name: string; params: unknown }>;
    islandFragments?: string[];
  };
}

interface GridSnapshot {
  data: {
    hasMore: boolean;
  };
}

interface PostItem {
  slug: string;
  name: string;
  cover?: string | null;
}

interface PageItem {
  src: string;
}

export class NaishoScraper extends BaseScraper {
  readonly name = 'Naisho';
  readonly baseUrl = 'https://naisho.moe';
  readonly lang = 'all';

  private readonly cookies = new Map<string, string>();

  private storeCookies(response: Response): void {
    for (const cookie of response.headers.getSetCookie()) {
      const pair = cookie.split(';')[0];
      const separator = pair.indexOf('=');
      if (separator <= 0) continue;
      this.cookies.set(pair.slice(0, separator).trim(), pair.slice(separator + 1).trim());
    }
  }

  private cookieHeader(): string {
    return Array.from(this.cookies.entries())
      .map(([key, value]) => `${key}=${value}`)
      .join('; ');
  }

  private async request(url: string, init: RequestInit = {}): Promise<{ response: Response; text: string }> {
    const headers = new Headers(init.headers);
    headers.set('User-Agent', this.userAgent());
    headers.set('Accept-Language', 'en-US,en;q=0.9');
    const cookie = this.cookieHeader();
    if (cookie) headers.set('Cookie', cookie);
    const response = await fetch(url, {
      ...init,
      headers,
      redirect: 'follow',
      signal: requestAbortStorage.getStore(),
    });
    this.storeCookies(response);
    const text = await response.text();
    return { response, text };
  }

  private userAgent(): string {
    return (
      'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 ' +
      '(KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36'
    );
  }

  private async fetchDocument(url: string): Promise<{ status: number; text: string }> {
    const { response, text } = await this.request(url, {
      headers: {
        Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
      },
    });
    return { status: response.status, text };
  }

  private extractScript($: CheerioAPI): { update: string; token: string } {
    const script = $('script[data-update-uri]').first();
    const update = script.attr('data-update-uri');
    const token = script.attr('data-csrf');
    if (!update || !token) throw new Error('Naisho: Livewire script metadata not found');
    return { update: this.absUrl(update), token };
  }

  private async livewire(
    update: string,
    token: string,
    referer: string,
    snapshot: string,
    call: LivewireCall,
  ): Promise<LivewireComponent> {
    const body = JSON.stringify({
      _token: token,
      components: [
        {
          snapshot,
          updates: {},
          calls: [call],
        },
      ],
    });
    const { response, text } = await this.request(update, {
      method: 'POST',
      headers: {
        Accept: 'application/json',
        'Content-Type': 'application/json',
        'X-Livewire': '1',
        Origin: this.baseUrl,
        Referer: referer,
      },
      body,
    });
    if (!response.ok) throw new Error(`Naisho: Livewire HTTP ${response.status}`);
    const parsed = JSON.parse(text) as { components?: LivewireComponent[] };
    const component = parsed.components?.[0];
    if (!component) throw new Error('Naisho: empty Livewire response');
    return component;
  }

  async getPopular(): Promise<SearchResult> {
    const pageUrl = `${this.baseUrl}/trending`;
    const { status, text } = await this.fetchDocument(pageUrl);
    if (status < 200 || status >= 300) throw new Error(`Naisho: HTTP ${status}`);
    const $ = this.$(text);
    const container = $('[wire\\:name="pages::trending"]').first();
    const snapshot = container.attr('wire:snapshot');
    if (!snapshot) return { mangas: [], hasNextPage: false };
    const parsed = JSON.parse(snapshot) as { memo?: { islands?: Array<{ name: string }> } };
    const island = parsed.memo?.islands?.[0]?.name;
    if (!island) return { mangas: [], hasNextPage: false };
    const { update, token } = this.extractScript($);
    const result = await this.livewire(update, token, pageUrl, snapshot, {
      method: '__lazyLoadIsland',
      params: [],
      metadata: { island: { name: island, mode: 'morph' } },
    });
    const mangas: Manga[] = [];
    for (const fragment of result.effects.islandFragments || []) {
      const $fragment = this.$(fragment);
      $fragment('div[wire\\:key^="post-"]').each((_, element) => {
        const link = $fragment(element).find('a[title]').first();
        const href = link.attr('href');
        const title = link.attr('title');
        if (!href || !title) return;
        const image = $fragment(element).find('img').first().attr('src');
        mangas.push({
          title: title.trim(),
          url: this.absUrl(href),
          thumbnailUrl: image ? this.absUrl(image) : '',
          lang: 'all',
        });
      });
    }
    return { mangas, hasNextPage: false };
  }

  private async openGrid(url: string): Promise<{
    snapshot: string;
    posts: PostItem[];
    hasMore: boolean;
    update: string;
    token: string;
  }> {
    const { status, text } = await this.fetchDocument(url);
    if (status < 200 || status >= 300) throw new Error(`Naisho: HTTP ${status}`);
    const $ = this.$(text);
    const grid = $('[wire\\:name="post-grid"]').first();
    const snapshot = grid.attr('wire:snapshot');
    const xInit = grid.attr('x-init') || '';
    const lazyLoad = xInit.match(/__lazyLoad\('([^']+)'\)/)?.[1];
    if (!snapshot || !lazyLoad) throw new Error('Naisho: grid state not found');
    const { update, token } = this.extractScript($);
    const component = await this.livewire(update, token, url, snapshot, {
      method: '__lazyLoad',
      params: [lazyLoad],
      metadata: { island: null },
    });
    return this.gridResult(component, update, token);
  }

  private gridResult(
    component: LivewireComponent,
    update: string,
    token: string,
  ): { snapshot: string; posts: PostItem[]; hasMore: boolean; update: string; token: string } {
    const loaded = component.effects.dispatches?.find(dispatch => dispatch.name === 'posts-loaded');
    if (!loaded) {
      const toast = component.effects.dispatches?.find(dispatch => dispatch.name === 'toast');
      const message = (toast?.params as { message?: string } | undefined)?.message;
      throw new Error(message ? `Naisho: ${message}` : 'Naisho: posts not loaded');
    }
    const params = loaded.params as { items?: PostItem[] };
    const snapshot = JSON.parse(component.snapshot) as GridSnapshot;
    return {
      snapshot: component.snapshot,
      posts: params.items || [],
      hasMore: Boolean(snapshot.data?.hasMore),
      update,
      token,
    };
  }

  private async getGrid(url: string, page = 1): Promise<SearchResult> {
    let state = await this.openGrid(url);
    let currentPage = 1;
    while (currentPage < page && state.hasMore) {
      const component = await this.livewire(state.update, state.token, url, state.snapshot, {
        method: 'loadMore',
        params: [],
        metadata: { island: null },
      });
      state = this.gridResult(component, state.update, state.token);
      currentPage += 1;
    }
    return {
      mangas: state.posts.map(post => ({
        title: post.name,
        url: this.absUrl(`/g/${post.slug}`),
        thumbnailUrl: post.cover || '',
        lang: 'all',
      })),
      hasNextPage: state.hasMore,
    };
  }

  async getLatest(page = 1): Promise<SearchResult> {
    return this.getGrid(`${this.baseUrl}/g`, page);
  }

  async getSearch(query: string, page = 1): Promise<SearchResult> {
    const text = query.trim();
    const isTag = /^-?(?:artist|character|cosplayer|female|group|language|location|male|mixed|other|parody|reclass|temp):.+/.test(text);
    const url = new URL(`${this.baseUrl}/g`);
    if (isTag) {
      url.searchParams.set('tags[0][name]', text.replace(/^-/, ''));
      url.searchParams.set('tags[0][excluded]', text.startsWith('-') ? '1' : '0');
    } else if (text) {
      url.searchParams.set('search', text);
    }
    try {
      return await this.getGrid(url.toString(), page);
    } catch (error) {
      if (isTag && text && /HTTP 404/.test(String(error))) return { mangas: [], hasNextPage: false };
      throw error;
    }
  }

  async getMangaDetails(mangaUrl: string): Promise<Partial<Manga>> {
    const url = this.absUrl(mangaUrl);
    const { status, text } = await this.fetchDocument(url);
    if (status < 200 || status >= 300) throw new Error(`Naisho: HTTP ${status}`);
    const $ = this.$(text);
    const article = $('article').first();
    if (article.length === 0) return {};
    const title = article.find('header h1').first().text().trim();
    const tags: Record<string, string[]> = {};
    article.find('section div.flex-wrap').each((_, row) => {
      const element = $(row);
      if (element.children('button').length === 0) return;
      const namespace = element.children('span').first().text().trim();
      const names = element
        .children('button')
        .map((__, button) => $(button).text().trim())
        .get()
        .filter(Boolean);
      if (namespace && names.length > 0) tags[namespace] = names;
    });
    const artists = tags.Artist || [];
    const groups = tags.Group || [];
    const genres = Object.entries(tags)
      .filter(([namespace]) => namespace !== 'Category' && namespace !== 'Language')
      .flatMap(([namespace, names]) => names.map(name => `${namespace.toLowerCase()}:${name}`));
    const cover = article.find('section img').first().attr('src');
    const pagesText = article
      .find('section span')
      .filter((_, span) => $(span).text().trim() === 'Pages')
      .first()
      .next('span')
      .text()
      .trim();
    const category = (tags.Category || []).join(', ');
    const language = (tags.Language || []).join(', ');
    const altTitle = article.find('header span').first().text().trim();
    const descriptionLines: string[] = [];
    if (category) descriptionLines.push(`Category: ${category}`);
    if (language) descriptionLines.push(`Language: ${language}`);
    if (pagesText) descriptionLines.push(`Pages: ${pagesText}`);
    if (altTitle && altTitle !== title) descriptionLines.push(`Alt title: ${altTitle}`);
    return {
      title,
      url,
      thumbnailUrl: cover ? this.absUrl(cover) : undefined,
      author: groups.length > 0 ? groups.join(', ') : artists.join(', ') || undefined,
      artist: artists.join(', ') || undefined,
      genre: genres.join(', ') || undefined,
      description: descriptionLines.join('\n') || undefined,
      status: 0,
      lang: 'all',
    };
  }

  async getChapterList(mangaUrl: string): Promise<Chapter[]> {
    const url = this.absUrl(mangaUrl);
    const { status, text } = await this.fetchDocument(url);
    if (status < 200 || status >= 300) throw new Error(`Naisho: HTTP ${status}`);
    const $ = this.$(text);
    const time = $('article time').first().attr('datetime');
    let dateUpload = 0;
    if (time) {
      const parsed = Date.parse(`${time.replace(' ', 'T')}Z`);
      if (Number.isFinite(parsed)) dateUpload = parsed;
    }
    return [
      {
        name: 'Gallery',
        url: `${url}/1`,
        chapterNumber: 1,
        dateUpload,
      },
    ];
  }

  async getPageList(chapterUrl: string): Promise<Page[]> {
    const url = this.absUrl(chapterUrl);
    const { status, text } = await this.fetchDocument(url);
    if (status < 200 || status >= 300) throw new Error(`Naisho: HTTP ${status}`);
    const $ = this.$(text);
    const reader = $('[wire\\:name="pages::post-reader"]').first();
    const xData = reader.attr('x-data') || '';
    const match = xData.match(/pages: JSON\.parse\('([^']*)'\)/);
    if (!match) return [];
    let parsed: PageItem[];
    try {
      const unescaped = JSON.parse(`"${match[1]}"`) as string;
      parsed = JSON.parse(unescaped) as PageItem[];
    } catch {
      return [];
    }
    return parsed
      .filter(item => Boolean(item.src))
      .map((item, index) => ({ index, imageUrl: this.absUrl(item.src) }));
  }
}

export default NaishoScraper;
