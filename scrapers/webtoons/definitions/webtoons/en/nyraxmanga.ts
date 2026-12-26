import type { CheerioAPI } from 'cheerio';
import { MangaThemesiaScraper } from '../../../engine/mangathemesia';
import type { Chapter, Manga } from '../../../engine/types';

export class NyraxMangaScraper extends MangaThemesiaScraper {
  constructor() {
    super('Nyrax Manga', 'https://nyraxmanga.com', 'en');
  }

  protected override chapterFromElement($el: ReturnType<CheerioAPI>): Chapter {
    const chapter = super.chapterFromElement($el);
    if ($el.hasClass('chapter-is-locked')) {
      chapter.name = `🔒 ${chapter.name}`;
    }
    return chapter;
  }

  protected override mangaDetailsParse($: CheerioAPI, mangaUrl: string): Partial<Manga> {
    const manga = super.mangaDetailsParse($, mangaUrl);
    if ($('.thumb .colored').length > 0) {
      const genres = (manga.genre ?? '').split(',').map(part => part.trim()).filter(Boolean);
      if (!genres.some(genre => genre.toLowerCase() === 'color')) genres.push('Color');
      manga.genre = genres.join(', ') || undefined;
    }
    return manga;
  }
}
