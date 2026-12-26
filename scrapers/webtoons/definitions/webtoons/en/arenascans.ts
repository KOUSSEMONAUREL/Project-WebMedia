import type { CheerioAPI } from 'cheerio';
import { MangaThemesiaScraper } from '../../../engine/mangathemesia';
import type { Manga } from '../../../engine/types';

export class ArenaScansScraper extends MangaThemesiaScraper {
  constructor() {
    super('Arena Scans', 'https://arenascan.com', 'en', '/manga', 'MMM d, yyyy');
  }

  protected override get seriesDetailsSelector(): string {
    return '.mrc-series';
  }

  protected override get seriesArtistSelector(): string {
    return '.tsinfo .imptdt:contains(Artist) i';
  }

  protected override get seriesAuthorSelector(): string {
    return '.tsinfo .imptdt:contains(Author) i';
  }

  protected override get seriesGenreSelector(): string {
    return '.mgen a';
  }

  protected override searchMangaSelector(): string {
    return '.mrc-title, .mrc-panel--related .mrc-card';
  }

  protected override mangaDetailsParse($: CheerioAPI, mangaUrl: string): Partial<Manga> {
    const manga = super.mangaDetailsParse($, mangaUrl);
    const href = $('.tsinfo a[href*=type\\=]').first().attr('href') ?? '';
    try {
      const type = new URL(href, this.baseUrl).searchParams.get('type');
      if (type) {
        const label = type.charAt(0).toUpperCase() + type.slice(1);
        const genres = (manga.genre ?? '').split(',').map(part => part.trim()).filter(Boolean);
        if (!genres.some(genre => genre.toLowerCase() === label.toLowerCase())) {
          genres.push(label);
        }
        manga.genre = genres.join(', ') || undefined;
      }
    } catch {
      // Keep the base genres when the type link is malformed.
    }
    return manga;
  }
}
