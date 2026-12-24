import { BaseScraper } from '../../../engine/base';
import type { Chapter, Manga, Page, SearchResult } from '../../../engine/types';

interface SeriesEntry {
  title: string;
  slug: string;
  subtitle?: string | null;
  origin?: string | null;
  cover?: string | null;
  chapterCount?: number;
  genres?: string[];
  tags?: string[];
  authors?: string[];
  artists?: string[];
}

interface TrendingResponse {
  window?: string;
  series?: Array<{ series: string }>;
}

interface ReaderProps {
  chapter?: {
    pages?: string[];
  };
}

function unwrapAstro(value: unknown): unknown {
  if (Array.isArray(value)) {
    if (value.length === 1 && typeof value[0] === 'number') return null;
    if (value.length === 2 && typeof value[0] === 'number') return unwrapAstro(value[1]);
    return value.map(unwrapAstro);
  }
  if (value && typeof value === 'object') {
    const output: Record<string, unknown> = {};
    for (const [key, entry] of Object.entries(value as Record<string, unknown>)) {
      output[key] = unwrapAstro(entry);
    }
    return output;
  }
  return value;
}

export class OTranslationsScraper extends BaseScraper {
  readonly name = 'OTranslations';
  readonly baseUrl = 'https://otl.moe';
  readonly lang = 'en';

  private async fetchCatalogue(): Promise<SeriesEntry[]> {
    const res = await this.get(`${this.baseUrl}/search-index.json`, {
      headers: { Accept: 'application/json' },
    });
    return Array.isArray(res.data) ? (res.data as SeriesEntry[]) : [];
  }

  private toManga(entry: SeriesEntry): Manga {
    return {
      title: entry.title,
      url: `${this.baseUrl}/series/${entry.slug}/`,
      thumbnailUrl: entry.cover ? this.absUrl(entry.cover) : '',
      lang: this.lang,
      author: (entry.authors ?? []).join(', ') || undefined,
      artist: (entry.artists ?? []).join(', ') || undefined,
      genre: [entry.origin, ...(entry.genres ?? [])].filter(Boolean).join(', ') || undefined,
    };
  }

  private rankCatalogue(catalogue: SeriesEntry[], order: string[]): Manga[] {
    const positions = new Map(order.map((slug, index) => [slug, index]));
    return [...catalogue]
      .sort((a, b) => (positions.get(a.slug) ?? order.length) - (positions.get(b.slug) ?? order.length))
      .map(entry => this.toManga(entry));
  }

  async getPopular(_page = 1): Promise<SearchResult> {
    const [trendingRes, catalogue] = await Promise.all([
      this.get(`${this.baseUrl}/api/trending?window=today`, {
        headers: { Accept: 'application/json' },
      }),
      this.fetchCatalogue(),
    ]);
    const trending = (trendingRes.data as TrendingResponse)?.series ?? [];
    return {
      mangas: this.rankCatalogue(catalogue, trending.map(item => item.series)),
      hasNextPage: false,
    };
  }

  async getLatest(_page = 1): Promise<SearchResult> {
    const [homeRes, catalogue] = await Promise.all([
      this.get(this.baseUrl),
      this.fetchCatalogue(),
    ]);
    const $ = this.$(homeRes.data);
    const order: string[] = [];
    $('[data-latest-item] a[href*="/series/"]').each((_, el) => {
      const href = $(el).attr('href') || '';
      try {
        const slug = new URL(href, this.baseUrl).pathname.split('/').filter(Boolean)[1];
        if (slug && !order.includes(slug)) order.push(slug);
      } catch {
        return;
      }
    });
    return {
      mangas: this.rankCatalogue(catalogue, order),
      hasNextPage: false,
    };
  }

  async getSearch(query: string, _page = 1): Promise<SearchResult> {
    const catalogue = await this.fetchCatalogue();
    const words = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
    if (words.length === 0) {
      return { mangas: catalogue.map(entry => this.toManga(entry)), hasNextPage: false };
    }
    const scored = catalogue.flatMap(entry => {
      const title = entry.title.toLowerCase();
      const rest = [
        entry.subtitle,
        entry.origin,
        ...(entry.genres ?? []),
        ...(entry.tags ?? []),
        ...(entry.authors ?? []),
        ...(entry.artists ?? []),
      ].filter(Boolean).join(' ').toLowerCase();
      let score = 0;
      for (const word of words) {
        if (title.includes(word)) score += 10;
        else if (rest.includes(word)) score += 3;
        else return [];
      }
      return [{ entry, score }];
    });
    scored.sort((a, b) => b.score - a.score || a.entry.title.localeCompare(b.entry.title));
    return {
      mangas: scored.map(item => this.toManga(item.entry)),
      hasNextPage: false,
    };
  }

  private slugFromUrl(mangaUrl: string): string {
    const segments = new URL(mangaUrl).pathname.split('/').filter(Boolean);
    const index = segments.findIndex(segment => segment === 'series' || segment === 'read');
    const slug = index >= 0 ? segments[index + 1] : undefined;
    if (!slug) throw new Error(`${this.name}: invalid series URL`);
    return slug;
  }

  async getMangaDetails(mangaUrl: string): Promise<Partial<Manga>> {
    const res = await this.get(mangaUrl);
    const $ = this.$(res.data);
    const info = (label: string) => {
      const row = $('dl div').filter((_, el) => $(el).children('dt').first().text().trim() === label).first();
      return row.children('dd').first();
    };
    const heading = $('main h1').first();
    const genres: string[] = [];
    const type = info('Type').text().trim();
    if (type) genres.push(type);
    $('main h1 ~ ul > li').each((_, el) => {
      const text = $(el).text().trim();
      if (text) genres.push(text);
    });
    info('Tags').find('span').each((_, el) => {
      const text = $(el).text().trim();
      if (text) genres.push(text);
    });
    const statusText = info('Status').text().trim().toLowerCase();
    const statusMap: Record<string, Manga['status']> = {
      ongoing: 1,
      completed: 2,
      hiatus: 3,
      cancelled: 3,
      dropped: 3,
    };
    const descriptionParts: string[] = [];
    const meta = [info('Year').text().trim(), info('Content Rating').text().trim()].filter(Boolean);
    if (meta.length) descriptionParts.push(meta.join(' · '));
    const synopsis = $('[data-synopsis]').first().text().trim();
    if (synopsis) descriptionParts.push(synopsis);
    const altTitle = heading.prev().text().trim();
    if (altTitle) descriptionParts.push(`Alternative title: ${altTitle}`);
    const links: string[] = [];
    info('Links').find('a[href]').each((_, el) => {
      const label = $(el).text().trim();
      const href = $(el).attr('href');
      if (label && href) links.push(`- [${label}](${this.absUrl(href)})`);
    });
    if (links.length) descriptionParts.push(`Links:\n${links.join('\n')}`);
    const thumbnail = $('[data-cover-open] img').first().attr('src') || '';
    return {
      title: heading.text().trim(),
      url: mangaUrl,
      thumbnailUrl: thumbnail ? this.absUrl(thumbnail) : '',
      lang: this.lang,
      author: info('Authors').text().trim() || undefined,
      artist: info('Artists').text().trim() || undefined,
      genre: [...new Set(genres)].join(', ') || undefined,
      status: statusMap[statusText] ?? 0,
      description: descriptionParts.join('\n\n') || undefined,
    };
  }

  async getChapterList(mangaUrl: string): Promise<Chapter[]> {
    const res = await this.get(mangaUrl);
    const $ = this.$(res.data);
    const chapters: Chapter[] = [];
    $('li[data-chapter-number]').each((_, el) => {
      const element = $(el);
      const numberText = element.attr('data-chapter-number') || '';
      const title = element.attr('data-chapter-title') || '';
      const anchor = element.find('a[href]').first();
      const href = anchor.attr('href');
      if (!href) return;
      const name = !title
        ? `Chapter ${numberText}`
        : title.startsWith('Chapter ')
          ? title
          : `Chapter ${numberText}: ${title}`;
      const parsedNumber = Number.parseFloat(numberText);
      chapters.push({
        name,
        url: this.absUrl(href),
        chapterNumber: Number.isFinite(parsedNumber) ? parsedNumber : undefined,
      });
    });
    return chapters.reverse();
  }

  async getPageList(chapterUrl: string): Promise<Page[]> {
    const res = await this.get(chapterUrl);
    const $ = this.$(res.data);
    const raw = $('astro-island[component-url*="/Reader"]').first().attr('props');
    if (!raw) return [];
    const props = unwrapAstro(JSON.parse(raw)) as ReaderProps;
    return (props.chapter?.pages ?? []).map((path, index) => ({
      index,
      imageUrl: new URL(path, this.baseUrl).toString(),
    }));
  }
}
