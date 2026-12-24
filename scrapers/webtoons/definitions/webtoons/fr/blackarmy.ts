import https from 'https';
import { BaseScraper } from '../../../engine/base';
import type { Manga, Chapter, Page, SearchResult } from '../../../engine/types';

const IPV4_AGENT = new https.Agent({ family: 4, keepAlive: false });

interface BlackArmyReader {
  locked?: boolean;
  images?: string[];
}

export class BlackarmyScraper extends BaseScraper {
  readonly name = 'Black Army';
  readonly baseUrl = 'https://blackarmy.fr';
  readonly lang = 'fr';

  private async getRadar(page: number, params: Record<string, string>): Promise<SearchResult> {
    const path = page === 1 ? '/radar/' : `/radar/page/${page}/`;
    const search = new URLSearchParams(params);
    const res = await this.get(`${this.baseUrl}${path}${search.size ? `?${search.toString()}` : ''}`, { httpsAgent: IPV4_AGENT });
    const $ = this.$(res.data);
    const mangas: Manga[] = [];
    $('.radar-card').each((_: number, el: any) => {
      const card = $(el);
      const link = card.find('a.radar-cover-wrap').first();
      const href = link.attr('href') || '';
      const title = card.find('.radar-manga-title').first().text().trim();
      if (!href || !title) return;
      const thumb = (card.find('.radar-cover-wrap img').first().attr('src') || '').replace(/-\d+x\d+(?=\.\w+$)/, '');
      mangas.push({ title, url: this.absUrl(href), thumbnailUrl: this.absUrl(thumb), lang: this.lang });
    });
    return { mangas, hasNextPage: $('.radar-pagination a.next').length > 0 };
  }

  async getPopular(page = 1): Promise<SearchResult> {
    return this.getRadar(page, { r_sort: 'popular' });
  }

  async getLatest(page = 1): Promise<SearchResult> {
    return this.getRadar(page, { r_sort: 'latest' });
  }

  async getSearch(query: string, page = 1): Promise<SearchResult> {
    const params: Record<string, string> = {};
    if (query.trim()) params.r_search = query.trim().replace(/'/g, '’');
    return this.getRadar(page, params);
  }

  async getMangaDetails(mangaUrl: string): Promise<Partial<Manga>> {
    const res = await this.get(mangaUrl, { httpsAgent: IPV4_AGENT });
    const $ = this.$(res.data);
    const facts = new Map<string, string>();
    $('.serie-meta-grid .meta-group').each((_: number, el: any) => {
      const label = $(el).find('.meta-label').first().text().trim();
      const value = $(el).find('.meta-value').first().text().trim();
      if (label) facts.set(label, value);
    });
    const rawStatus = $('.stat-item:has(.fa-clock)').first().text().trim();
    const statusMap: Record<string, number> = { 'En cours': 1, Terminé: 0, Hiatus: 1 };
    const genres = $('.genre-link').toArray().map(el => $(el).text().trim()).filter(Boolean);
    return {
      title: $('h1.serie-title').first().text().trim(),
      url: mangaUrl,
      thumbnailUrl: $('meta[property="og:image"]').attr('content') || '',
      description: $('#synopsis-content').text().trim() || undefined,
      author: facts.get('Auteur') && facts.get('Auteur') !== 'Inconnu' ? facts.get('Auteur') : undefined,
      artist: facts.get('Artiste') && facts.get('Artiste') !== 'Inconnu' ? facts.get('Artiste') : undefined,
      genre: genres.join(', ') || undefined,
      status: (statusMap[rawStatus] || 0) as Manga['status'],
      lang: this.lang,
    };
  }

  async getChapterList(mangaUrl: string): Promise<Chapter[]> {
    const res = await this.get(mangaUrl, { httpsAgent: IPV4_AGENT });
    const $ = this.$(res.data);
    const chapters: Chapter[] = [];
    $('a.chapter-card').each((_: number, el: any) => {
      const a = $(el);
      if (a.find('.chapter-vip-badge').length > 0) return;
      const href = this.absUrl(a.attr('href') || '');
      const name = a.find('.chapter-card-title').first().text().trim();
      if (!href || !name) return;
      chapters.push({ name, url: href });
    });
    return chapters;
  }

  async getPageList(chapterUrl: string): Promise<Page[]> {
    const requestUrl = new URL(chapterUrl);
    requestUrl.searchParams.set('_', String(Date.now()));
    const res = await this.get(requestUrl.toString(), { httpsAgent: IPV4_AGENT });
    const $ = this.$(res.data);
    const id = new URL(chapterUrl).searchParams.get('p');
    if (!id) throw new Error(`${this.name}: missing chapter id in ${chapterUrl}`);
    const script = $('script').toArray()
      .map(el => $(el).html() || '')
      .find(text => text.includes('check_chapter')) || '';
    const checkStart = script.indexOf('check_chapter');
    const checkSnippet = checkStart >= 0 ? script.slice(checkStart, checkStart + 500) : '';
    const nonce = checkSnippet.match(/nonce['"]\s*,\s*['"]([^'"]+)['"]/)?.[1];
    if (!nonce) throw new Error(`${this.name}: missing nonce`);
    const body = new URLSearchParams({ action: 'check_chapter', chapitre_id: id, nonce });
    const requestConfig = {
      headers: {
        'Content-Type': 'application/x-www-form-urlencoded',
        Referer: chapterUrl,
      },
      httpsAgent: IPV4_AGENT,
      validateStatus: () => true,
    };
    let response = await this.post(`${this.baseUrl}/wp-admin/admin-ajax.php`, body.toString(), {
      ...requestConfig,
      maxRedirects: 0,
    });
    if (response.status >= 300 && response.status < 400) {
      const rawCookie = response.headers['set-cookie'];
      const cookies = Array.isArray(rawCookie) ? rawCookie : rawCookie ? [rawCookie] : [];
      const cookie = cookies.map(value => value.split(';')[0]).filter(Boolean).join('; ');
      if (!cookie) throw new Error(`${this.name}: challenge redirect without cookie`);
      response = await this.post(`${this.baseUrl}/wp-admin/admin-ajax.php`, body.toString(), {
        ...requestConfig,
        headers: { ...requestConfig.headers, Cookie: cookie },
        maxRedirects: 0,
      });
    }
    if (response.status !== 200) {
      throw new Error(`${this.name}: HTTP ${response.status} on reader endpoint`);
    }
    const reader = (response.data as { data?: BlackArmyReader } | undefined)?.data;
    if (!reader || reader.locked) throw new Error(`${this.name}: chapitre reserve aux VIP`);
    const images = (reader.images || []).filter(Boolean);
    if (!images.length) throw new Error(`${this.name}: empty page list`);
    return images.map((imageUrl, index) => ({ index, imageUrl }));
  }
}
