import { BaseScraper, requestAbortStorage } from '../../../engine/base';
import type { Manga, Chapter, Page, SearchResult } from '../../../engine/types';

/**
 * Port de https://www.scan-manga.com — webtoons et novels.
 *
 * Upstream Keiyoushi `fr/scanmanga` existe depuis le 11/12/2026. Ce port suit
 * son decoupage : TOP desktop pour `getPopular`, accueil pour `getLatest`,
 * filtrage local pour la recherche (l'API de recherche rapide `bqj` ne renvoie
 * pas de resultats en pur HTTP).
 *
 * `m.scan-manga.com` n'est qu'une redirection `302` vers `www.scan-manga.com` :
 * on vise directement le domaine canonique, sinon `player_host` serait le
 * sous-domaine mobile au lieu du vrai serveur.
 *
 * Format d'URL : `https://www.scan-manga.com/<id>/<Titre-Kebab>.html`, ou
 * `<id>-<autre-id>` quand la serie a ete fusionnee.
 *
 * Limite cote chapitres : la fiche serie expose ses chapitres en HTML, mais le
 * lecteur `/lecture-en-ligne/...` renvoie un Cloudflare challenge interactif.
 * `getChapterList` reste donc vide volontairement : la pipeline n'ingere que
 * l'URL de la serie pour `type === 'webtoon'`, et un appel `getPageList`
 * echouerait de toute facon.
 *
 * Limite de debit, mesuree : le site renvoie `403` sur une salve de requetes.
 * Axios est bloque par le filtrage TLS meme avec les bons entetes ; on utilise
 * donc `fetch` (undici), qui passe, avec un retry sur 403.
 */

type CheerioQuery = ReturnType<BaseScraper['$']>;
type CheerioInput = Parameters<CheerioQuery>[0];

const TOP_PATH = '/TOP-Manga-Webtoon-47.html';
const HOME_PATH = '/';

export class ScanMangaScraper extends BaseScraper {
  readonly name = 'Scan-Manga';
  readonly baseUrl = 'https://www.scan-manga.com';
  readonly lang = 'fr';

  private topCache?: { at: number; mangas: Manga[] };

  /**
   * Axios est bloque par le filtrage TLS du site (403), alors que `fetch`
   * (undici) passe avec les memes entetes. On garde donc fetch pour ce scraper.
   */
  private async fetchHtml(path: string): Promise<string> {
    const url = this.absUrl(path);
    const response = await fetch(url, {
      redirect: 'follow',
      signal: requestAbortStorage.getStore(),
      headers: {
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36',
        Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,image/avif,image/webp,*/*;q=0.8',
        'Accept-Language': 'fr-FR,fr;q=0.9,en-US;q=0.8,en;q=0.7',
        Referer: `${this.baseUrl}/`,
      },
    });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    return response.text();
  }

  private async fetchWithRetry(path: string): Promise<string> {
    try {
      return await this.fetchHtml(path);
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      if (!/HTTP 403/.test(message)) throw error;
      await new Promise(resolve => setTimeout(resolve, 1500));
      return this.fetchHtml(path);
    }
  }

  /** Top desktop : <div id="liste_series"><div class="image_manga"><a><img title=...></a></div></div> */
  private parseTop(html: string): Manga[] {
    const $ = this.$(html);
    const mangas: Manga[] = [];

    $('#liste_series div.image_manga a[href]').each((_i, element) => {
      const $link = $(element);
      const $img = $link.find('img').first();
      const title = ($img.attr('title') ?? $link.text()).replace(/\s+/g, ' ').trim();
      const href = $link.attr('href') ?? '';
      if (!title || !href) return;

      mangas.push({
        title,
        url: this.absUrl(href),
        thumbnailUrl: this.absUrl($img.attr('data-original') ?? $img.attr('src') ?? ''),
        lang: this.lang,
      });
    });

    return mangas;
  }

  private async topMangas(): Promise<Manga[]> {
    if (this.topCache && Date.now() - this.topCache.at < 60_000) return this.topCache.mangas;
    const html = await this.fetchWithRetry(TOP_PATH);
    const mangas = this.parseTop(html);
    this.topCache = { at: Date.now(), mangas };
    return mangas;
  }

  /** Catalogue : <a href="https://www.scan-manga.com/17166/Titre.html" class="nom_manga ..."> */
  private parseCatalog(html: string): Manga[] {
    const $ = this.$(html);
    const mangas: Manga[] = [];

    $('a.nom_manga[href]').each((_i, element) => {
      const $el = $(element);
      const href = $el.attr('href') ?? '';
      if (!/\/\d+(-\d+)?\/[^/]+\.html$/i.test(href)) return;
      const title = $el.text().replace(/\s+/g, ' ').trim();
      if (!title) return;

      // La vignette est dans le <img> voisin, pas dans l'ancre.
      const $tile = $el.closest('div');
      const $img = $tile.find('img').first();
      const thumb = $img.attr('data-original') ?? $img.attr('src') ?? '';

      mangas.push({
        title,
        url: href.replace(this.absUrl('/'), '/'),
        thumbnailUrl: this.absUrl(thumb),
        lang: this.lang,
      });
    });

    return mangas;
  }

  async getPopular(): Promise<SearchResult> {
    return { mangas: await this.topMangas(), hasNextPage: false };
  }

  /** Dernieres publications : la page d'accueil expose 100 series. */
  async getLatest(): Promise<SearchResult> {
    const html = await this.fetchWithRetry(HOME_PATH);
    return { mangas: this.parseCatalog(html), hasNextPage: false };
  }

  /** Pas de recherche serveur fiable : on filtre le top, deja en cache si possible. */
  async getSearch(query: string): Promise<SearchResult> {
    const all = await this.topMangas();
    const needle = query.trim().toLowerCase();
    if (!needle) return { mangas: all, hasNextPage: false };
    return {
      mangas: all.filter(m => m.title.toLowerCase().includes(needle)),
      hasNextPage: false,
    };
  }

  async getMangaDetails(mangaUrl: string): Promise<Partial<Manga>> {
    const html = await this.fetchWithRetry(mangaUrl);
    const $ = this.$(html);
    // Le <title> se termine par « | Scan-Manga ».
    const title = $('title').first().text().replace(/\s*\|\s*Scan-Manga\s*$/i, '').trim();

    const description = $('meta[name="description"]').attr('content')
      || $('div.description, .synopsis').first().text().replace(/\s+/g, ' ').trim();

    // Genres : liens de la barre de navigation, dans le contenu de la fiche seulement.
    const genre = $('div.genre a, a.genre, .tags a')
      .toArray()
      .map(a => $(a).text().trim())
      .filter(Boolean)
      .join(', ');

    const author = $('a[href*="/auteur"], .auteur a').first().text().trim() || undefined;
    const thumb = $('meta[property="og:image"]').attr('content') ?? '';

    return {
      title: title || undefined,
      description: description || undefined,
      genre: genre || undefined,
      author,
      thumbnailUrl: this.absUrl(thumb),
    };
  }

  /**
   * Liste vide volontaire : les chapitres sont en HTML, mais le lecteur est
   * bloque par un Cloudflare challenge interactif (voir la note en tete).
   */
  async getChapterList(_mangaUrl: string): Promise<Chapter[]> {
    return [];
  }

  async getPageList(chapterUrl: string): Promise<Page[]> {
    const html = await this.fetchWithRetry(chapterUrl);
    const $ = this.$(html);
    const pages: Page[] = [];

    $('img').each((_i, element) => {
      const $img = $(element);
      const src = $img.attr('data-src') || $img.attr('src') || '';
      if (!src || src.includes('/img/manga/') || !/\.(jpe?g|png|webp|gif|avif)(\?|$)/i.test(src)) return;
      pages.push({ imageUrl: this.absUrl(src), index: pages.length });
    });

    return pages;
  }
}

export default ScanMangaScraper;