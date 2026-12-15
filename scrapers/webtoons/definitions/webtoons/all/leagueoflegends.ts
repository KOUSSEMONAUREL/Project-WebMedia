import { BaseScraper } from '../../../engine/base';
import type { Chapter, Manga, Page, SearchResult } from '../../../engine/types';

interface LeagueImage {
  uri: string;
}

interface LeagueChampion {
  name: string;
}

interface LeagueComic {
  title?: string;
  subtitle?: string;
  index?: number;
  url?: string;
  description?: string;
  background?: LeagueImage;
  'featured-champions'?: LeagueChampion[];
}

interface LeagueHub {
  sections: {
    series: { data: LeagueComic[] };
    'one-shots': { data: LeagueComic[] };
  };
}

interface LeagueSeries {
  issues?: LeagueComic[];
}

interface LeaguePages {
  'staging-date'?: string;
  'desktop-pages'?: LeagueImage[][];
}

export class LeagueOfLegendsScraper extends BaseScraper {
  readonly name = 'League of Legends';
  readonly baseUrl = 'https://universe.leagueoflegends.com/en_us/comic/';
  readonly lang = 'en';

  private readonly meepsUrl = 'https://universe-meeps.leagueoflegends.com/v1/en_us/comics';
  private readonly comicsUrl = 'https://universe-comics.leagueoflegends.com/comics/en_us';

  private cleanDescription(value: string | undefined): string | undefined {
    if (!value) return undefined;
    const cleaned = value
      .replace(/<\/p> /g, '</p>')
      .replace(/<\/p>/g, '\n')
      .replace(/<p>/g, '')
      .trim();
    return cleaned || undefined;
  }

  private comicSlug(comic: LeagueComic): string {
    return comic.url?.split('/comic/').pop() || '';
  }

  private toManga(comic: LeagueComic): Manga | null {
    const title = comic.title?.trim();
    const slug = this.comicSlug(comic);
    if (!title || !slug) return null;
    const genres = comic.subtitle
      ? [comic.subtitle]
      : (comic['featured-champions'] || []).map(champion => champion.name);
    return {
      title,
      url: `${this.baseUrl}${slug}`,
      thumbnailUrl: comic.background?.uri || '',
      description: this.cleanDescription(comic.description),
      genre: genres.join(', ') || undefined,
      lang: this.lang,
    };
  }

  private async fetchHub(): Promise<Manga[]> {
    const response = await this.get(`${this.meepsUrl}/index.json`, {
      headers: {
        Accept: 'application/json, text/plain, */*',
        'X-Requested-With': 'XMLHttpRequest',
        Origin: 'https://universe.leagueoflegends.com',
        Referer: 'https://universe.leagueoflegends.com/',
      },
    });
    const hub = response.data as LeagueHub;
    const comics = [...(hub.sections?.series?.data || []), ...(hub.sections?.['one-shots']?.data || [])];
    return comics.map(comic => this.toManga(comic)).filter((manga): manga is Manga => manga !== null);
  }

  async getPopular(): Promise<SearchResult> {
    return { mangas: await this.fetchHub(), hasNextPage: false };
  }

  async getSearch(query: string): Promise<SearchResult> {
    const normalized = query.trim().toLowerCase();
    const mangas = await this.fetchHub();
    if (!normalized) return { mangas, hasNextPage: false };
    return {
      mangas: mangas.filter(manga => {
        const haystack = `${manga.title} ${manga.genre || ''}`.toLowerCase();
        return haystack.includes(normalized);
      }),
      hasNextPage: false,
    };
  }

  private slugFromMangaUrl(mangaUrl: string): string {
    const absolute = this.absUrl(mangaUrl);
    const index = absolute.indexOf('/comic/');
    return index >= 0 ? absolute.slice(index + '/comic/'.length).replace(/^\/+|\/+$/g, '') : absolute.replace(/^\/+|\/+$/g, '');
  }

  private async fetchPages(slug: string): Promise<LeaguePages> {
    const response = await this.get(`${this.comicsUrl}/${slug}/index.json`, {
      headers: {
        Accept: 'application/json, text/plain, */*',
        'X-Requested-With': 'XMLHttpRequest',
        Origin: 'https://universe.leagueoflegends.com',
        Referer: `${this.baseUrl}`,
      },
    });
    return response.data as LeaguePages;
  }

  async getChapterList(mangaUrl: string): Promise<Chapter[]> {
    const slug = this.slugFromMangaUrl(mangaUrl);
    if (!slug) return [];
    if (slug.includes('/')) {
      const pages = await this.fetchPages(slug);
      const timestamp = pages['staging-date'] ? Date.parse(pages['staging-date']) : 0;
      return [
        {
          name: 'One Shot',
          url: slug,
          chapterNumber: 0,
          dateUpload: Number.isFinite(timestamp) ? timestamp : 0,
        },
      ];
    }
    const response = await this.get(`${this.meepsUrl}/${slug}/index.json`, {
      headers: {
        Accept: 'application/json, text/plain, */*',
        'X-Requested-With': 'XMLHttpRequest',
        Origin: 'https://universe.leagueoflegends.com',
        Referer: 'https://universe.leagueoflegends.com/',
      },
    });
    const series = response.data as LeagueSeries;
    const issues = [...(series.issues || [])].reverse();
    const chapters: Chapter[] = [];
    for (const issue of issues) {
      const issueSlug = this.comicSlug(issue);
      if (!issueSlug || !issue.title) continue;
      const pages = await this.fetchPages(issueSlug);
      const timestamp = pages['staging-date'] ? Date.parse(pages['staging-date']) : 0;
      chapters.push({
        name: issue.title,
        url: issueSlug,
        chapterNumber: issue.index ?? -1,
        dateUpload: Number.isFinite(timestamp) ? timestamp : 0,
      });
    }
    return chapters;
  }

  async getPageList(chapterUrl: string): Promise<Page[]> {
    const slug = this.slugFromMangaUrl(chapterUrl);
    const data = await this.fetchPages(slug);
    const images = (data['desktop-pages'] || []).flat();
    return images.map((image, index) => ({ index, imageUrl: image.uri }));
  }
}

export default LeagueOfLegendsScraper;
