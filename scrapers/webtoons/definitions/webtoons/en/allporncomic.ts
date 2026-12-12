import type { AxiosRequestConfig } from 'axios';
import { requestAbortStorage } from '../../../engine/base';
import { MadaraScraper } from '../../../engine/madara';

/**
 * Port de keiyoushi `en/allporncomic` (AllPornComic.kt).
 *
 * Theme Madara modifie : les cartes d'archive utilisent
 * `h3.mdr-cg-title a` au lieu de `div.post-title a`, et les URLs de series
 * vivent sous `/porncomic/`.
 *
 * Verifie live le 12/12/2026 : `/porncomic/?m_orderby=views` 200 avec 49
 * cartes `div.page-item-detail.manga`, couvertures en `data-src`. Axios recoit
 * un 403 Cloudflare, alors que `fetch` (undici) passe : ce scraper remplace
 * donc le transport du moteur Madara par fetch.
 */
export class AllPornComicScraper extends MadaraScraper {
  constructor() {
    super('AllPornComic', 'https://allporncomic.com', 'en');
  }

  protected override readonly mangaSubString = 'porncomic';
  protected override readonly filterNonMangaItems = false;
  protected override readonly useLoadMoreRequest = 'Never';

  protected override readonly popularMangaSelectorStr = 'div.page-item-detail, .mdr-sr-card';
  protected override readonly popularMangaUrlSelector = '.mdr-cg-title a, .mdr-sr-title a';
  protected override readonly searchMangaSelectorStr = 'div.page-item-detail, .mdr-sr-card';
  protected override readonly searchMangaUrlSelector = '.mdr-cg-title a, .mdr-sr-title a';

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
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    return { data: text, status: response.status, statusText: response.statusText, headers: {}, config: config ?? {} };
  }
}
