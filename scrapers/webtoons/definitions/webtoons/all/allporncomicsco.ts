import type { AxiosRequestConfig } from 'axios';
import { requestAbortStorage } from '../../../engine/base';
import { MadaraScraper } from '../../../engine/madara';

export class AllPornComicsCoScraper extends MadaraScraper {
  constructor() {
    super('AllPornComics.co', 'https://allporncomics.co', 'all', 'dd/MM/yyyy');
  }

  protected override readonly popularMangaSelectorStr = 'div.page-item-detail';
  protected override readonly popularMangaUrlSelector = '.post-title a[href*="/manga/"]';
  protected override readonly searchMangaSelectorStr = 'div.page-item-detail, div.c-tabs-item__content';
  protected override readonly searchMangaUrlSelector = '.post-title a[href*="/manga/"]';

  protected override processThumbnail(url: string | null, _fromSearch = false): string | null {
    return url?.replace(/-\d+x\d+(?=\.[a-zA-Z0-9]+(?:\?|$))/, '') ?? null;
  }

  protected override async get(pathOrUrl: string, config?: AxiosRequestConfig): Promise<any> {
    return this.fetchRequest(pathOrUrl, config);
  }

  protected override async post(pathOrUrl: string, data: unknown, config?: AxiosRequestConfig): Promise<any> {
    return this.fetchRequest(pathOrUrl, config, data);
  }

  private async fetchRequest(pathOrUrl: string, config?: AxiosRequestConfig, body?: unknown): Promise<any> {
    const url = this.absUrl(pathOrUrl);
    const headers: Record<string, string> = {
      'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36',
      Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,image/avif,image/webp,*/*;q=0.8',
      'Accept-Language': 'en-US,en;q=0.9',
      Referer: `${this.baseUrl}/`,
      ...(config?.headers as Record<string, string> | undefined),
    };
    let payload: BodyInit | undefined;
    if (body instanceof URLSearchParams) {
      payload = body;
      headers['Content-Type'] = 'application/x-www-form-urlencoded';
    } else if (body !== undefined && body !== null) {
      payload = JSON.stringify(body);
      headers['Content-Type'] = 'application/json';
    }
    const response = await fetch(url, {
      method: body === undefined ? 'GET' : 'POST',
      body: payload,
      redirect: 'follow',
      signal: (config?.signal ?? requestAbortStorage.getStore()) as AbortSignal | undefined,
      headers,
    });
    const text = await response.text();
    const validateStatus = config?.validateStatus;
    if (!response.ok && !(validateStatus ? validateStatus(response.status) : false)) {
      throw new Error(`HTTP ${response.status}`);
    }
    return { data: text, status: response.status, statusText: response.statusText, headers: {}, config: config ?? {} };
  }
}
