import { gzipSync } from 'node:zlib';
import { BaseScraper } from '../../../engine/base';
import type { Chapter, Manga, Page, SearchResult } from '../../../engine/types';

const SITE_PATH = '/kotokot-webcomics';
const MEDIA_URL = 'https://static.wixstatic.com/media';
const IMAGE_URI_REGEX = /"uri":"([^"]+)"/;

interface Comic {
  slug: string;
  title: string;
  cover: string;
}

interface WixRouter {
  urlData: {
    basePath: string;
    queryParams: string;
    appDefinitionId: string;
  };
  optionsData: {
    bodyData: {
      pageRoles: unknown;
      routerPrefix: unknown;
      config: unknown;
      roleVariations: unknown;
    };
  };
}

interface WixViewerModel {
  siteFeaturesConfigs?: {
    dynamicPages?: {
      prefixToRouterFetchData?: Record<string, WixRouter>;
    };
  };
}

interface AccessTokens {
  apps?: Record<string, { instance?: string }>;
}

interface RouterResponse {
  result?: {
    data?: {
      items?: Array<{
        mediagallery?: Array<{ src?: string }>;
      }>;
    };
  };
}

const COMICS: Comic[] = [
  { slug: 'swcensor', title: 'Safeword is Handcuffs', cover: 'cd69cd_9fc58e0c8bda4357abd8d3df2f14b6c7~mv2.jpg' },
  { slug: 'di-censor', title: 'Demon Inside', cover: 'cd69cd_4a15d2e80b58401ab4e787e1025c4307~mv2.jpg' },
  { slug: 'hccensor', title: 'Handcuffs (old)', cover: 'cd69cd_9c9a525b647b4095ab388f7b99902381~mv2.jpg' },
  { slug: 'gdcensor', title: 'Guard Dog', cover: 'cd69cd_42dfa3efb91e45608e46558211b2545c~mv2.jpg' },
  { slug: 'items-4', title: 'Handcuffs remastered', cover: 'cd69cd_d63f6d0dd6e14695813091650315524e~mv2.jpg' },
  { slug: 'soecensor', title: 'Surprise of Eternity', cover: 'cd69cd_a4e59577f1f84baf93fcc3819634988c~mv2.jpg' },
];

export class KotokotekScraper extends BaseScraper {
  readonly name = 'Kotokotek';
  readonly baseUrl = 'https://kotokotek.wixsite.com';
  readonly lang = 'en';

  private toManga(comic: Comic): Manga {
    return {
      title: comic.title,
      url: `${this.baseUrl}${SITE_PATH}/${comic.slug}`,
      thumbnailUrl: `${MEDIA_URL}/${comic.cover}`,
      lang: this.lang,
    };
  }

  override async getPopular(_page = 1): Promise<SearchResult> {
    return { mangas: COMICS.map(comic => this.toManga(comic)), hasNextPage: false };
  }

  override async getLatest(_page = 1): Promise<SearchResult> {
    return this.getPopular();
  }

  override async getSearch(query: string, _page = 1): Promise<SearchResult> {
    const trimmed = query.trim();
    if (!trimmed) return this.getPopular();
    return {
      mangas: COMICS.filter(comic => comic.title.toLowerCase().includes(trimmed.toLowerCase()))
        .map(comic => this.toManga(comic)),
      hasNextPage: false,
    };
  }

  private slugFromUrl(mangaUrl: string): string | undefined {
    try {
      const url = new URL(mangaUrl, this.baseUrl);
      const segments = url.pathname.split('/').filter(Boolean);
      const index = segments.indexOf('kotokot-webcomics');
      if (index >= 0) return segments[index + 1];
      return segments[0];
    } catch {
      return undefined;
    }
  }

  private chapterHrefs(html: string, slug: string): string[] {
    const $ = this.$(html);
    const paths: string[] = [];
    $(`a[href*='${slug}/']`).each((_index, element) => {
      const href = $(element).attr('href');
      if (!href) return;
      try {
        const path = new URL(href, this.baseUrl).pathname;
        if (path.startsWith(`${SITE_PATH}/${slug}/`) && !paths.includes(path)) paths.push(path);
      } catch {
        return;
      }
    });
    return paths;
  }

  override async getMangaDetails(mangaUrl: string): Promise<Partial<Manga>> {
    const slug = this.slugFromUrl(mangaUrl);
    if (!slug) return {};
    const res = await this.get(`${this.baseUrl}${SITE_PATH}/${slug}`);
    const $ = this.$(String(res.data));
    const title = $('main h1').first().text().trim().replace(/ episodes$/, '');
    if (!title) return {};
    const imageInfo = $('main [data-image-info]').first().attr('data-image-info') ?? '';
    const match = imageInfo.match(IMAGE_URI_REGEX);
    const cover = match ? `${MEDIA_URL}/${match[1]}` : '';
    return {
      title,
      url: `${this.baseUrl}${SITE_PATH}/${slug}`,
      thumbnailUrl: cover,
      lang: this.lang,
      author: 'Kotokot',
      artist: 'Kotokot',
      status: 0,
    };
  }

  override async getChapterList(mangaUrl: string): Promise<Chapter[]> {
    const slug = this.slugFromUrl(mangaUrl);
    if (!slug) return [];
    const res = await this.get(`${this.baseUrl}${SITE_PATH}/${slug}`);
    const paths = this.chapterHrefs(String(res.data), slug);
    return paths
      .map(path => {
        const segment = path.split('/').pop() ?? '';
        const name = segment.replace(/-/g, ' ').replace(/^./, char => char.toUpperCase());
        return {
          name,
          url: `${this.baseUrl}${path}`,
        };
      })
      .reverse();
  }

  private async getAccessTokens(chapterUrl: string): Promise<AccessTokens> {
    const res = await this.get(`${this.baseUrl}${SITE_PATH}/_api/v1/access-tokens`, {
      headers: {
        Accept: 'application/json',
        'X-Requested-With': 'XMLHttpRequest',
        Referer: chapterUrl,
      },
    });
    return (typeof res.data === 'string' ? JSON.parse(res.data) : res.data) as AccessTokens;
  }

  private routerSuffix(chapterPath: string, prefix: string): string {
    return chapterPath.replace(`${SITE_PATH}/${prefix}`, '');
  }

  override async getPageList(chapterUrl: string): Promise<Page[]> {
    const url = new URL(chapterUrl, this.baseUrl);
    const chapterPath = url.pathname;
    const prefix = chapterPath.replace(`${SITE_PATH}/`, '').split('/')[0] ?? '';
    if (!prefix) return [];
    const [tokens, chapterResponse] = await Promise.all([
      this.getAccessTokens(url.href),
      this.get(url.href),
    ]);
    const $ = this.$(String(chapterResponse.data));
    const modelText = $('script#wix-viewer-model').first().text();
    if (!modelText) return [];
    const model = JSON.parse(modelText) as WixViewerModel;
    const router = model.siteFeaturesConfigs?.dynamicPages?.prefixToRouterFetchData?.[prefix];
    if (!router) return [];
    const bodyData = router.optionsData.bodyData;
    const urlParams: Record<string, string> = {};
    for (const pair of router.urlData.queryParams.split('&')) {
      if (!pair) continue;
      const index = pair.indexOf('=');
      if (index < 0) urlParams[pair] = '';
      else urlParams[pair.slice(0, index)] = pair.slice(index + 1);
    }
    const request = {
      urlParams,
      body: {
        pageRoles: bodyData.pageRoles,
        routerPrefix: bodyData.routerPrefix,
        config: bodyData.config,
        roleVariations: bodyData.roleVariations,
        requestInfo: { env: 'browser', formFactor: 'mobile' },
        routerSuffix: this.routerSuffix(chapterPath, prefix),
        fullUrl: url.href,
      },
    };
    const encoded = gzipSync(Buffer.from(JSON.stringify(request))).toString('base64url');
    const appId = router.urlData.appDefinitionId;
    const token = tokens.apps?.[appId]?.instance;
    if (!token) return [];
    const routerUrl = `${router.urlData.basePath}/pages?.r=${encoded}`;
    const res = await this.get(routerUrl, {
      headers: {
        Accept: 'application/json',
        'X-Requested-With': 'XMLHttpRequest',
        Authorization: token,
        Referer: url.href,
      },
    });
    const parsed = (typeof res.data === 'string' ? JSON.parse(res.data) : res.data) as RouterResponse;
    const media = parsed.result?.data?.items?.[0]?.mediagallery ?? [];
    const pages: Page[] = [];
    for (const item of media) {
      const src = item.src;
      if (!src) continue;
      const id = src.replace(/^wix:image:\/\/v1\//, '').split('/')[0];
      if (!id) continue;
      pages.push({ index: pages.length, imageUrl: `${MEDIA_URL}/${id}` });
    }
    return pages;
  }
}
