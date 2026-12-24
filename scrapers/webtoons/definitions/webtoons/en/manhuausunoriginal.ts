import { MadaraScraper } from '../../../engine/madara';
import type { Chapter, Manga, Page, SearchResult } from '../../../engine/types';

interface MkChapterItem {
  name?: string;
  url?: string;
}

export class ManhuausUnoriginalScraper extends MadaraScraper {
  constructor() {
    super('ManhuaUS (Unoriginal)', 'https://manhuaus.club', 'en');
  }

  override async getPopular(page = 1): Promise<SearchResult> {
    const res = await this.get(`${this.baseUrl}/manga/?m_orderby=views&page=${page}`);
    return this.parseCards(res.data);
  }

  override async getLatest(page = 1): Promise<SearchResult> {
    const res = await this.get(`${this.baseUrl}/manga/?m_orderby=latest&page=${page}`);
    return this.parseCards(res.data);
  }

  private parseCards(html: string): SearchResult {
    const $ = this.$(html);
    const mangas: Manga[] = [];
    $('.acard[href]').each((_, el) => {
      const card = $(el);
      const url = this.absUrl(card.attr('href') || '');
      const title = card.attr('title')?.trim() || card.find('img').attr('alt')?.trim() || '';
      if (!url || !title) return;
      const thumbnailUrl = this.absUrl(card.find('img').attr('data-src') || card.find('img').attr('src') || '');
      mangas.push({ title, url, thumbnailUrl, lang: this.lang });
    });
    return { mangas, hasNextPage: $('a.nextpostslink, .pagination a.next, link[rel="next"]').length > 0 };
  }

  override async getMangaDetails(mangaUrl: string): Promise<Partial<Manga>> {
    const res = await this.get(mangaUrl);
    const $ = this.$(res.data);
    const statusText = $('.htag--status').first().text().trim().toLowerCase();
    const status = statusText.includes('complete') ? 0 : statusText.includes('ongoing') ? 1 : undefined;
    return {
      title: $('h1.htitle').first().text().trim() || $('meta[property="og:title"]').attr('content')?.trim(),
      url: mangaUrl,
      thumbnailUrl: this.absUrl($('meta[property="og:image"]').attr('content') || $('.hposter img').first().attr('src') || ''),
      description: $('meta[name="description"]').attr('content')?.trim() || undefined,
      genre: $('.htags .htag:not(.htag--status)').map((_, el) => $(el).text().trim()).get().filter(Boolean).join(', ') || undefined,
      status,
      lang: this.lang,
    };
  }

  override async getChapterList(mangaUrl: string): Promise<Chapter[]> {
    const res = await this.get(mangaUrl);
    const $ = this.$(res.data);
    const input = $('script#mk-chapters-data').first().text().trim();
    if (!input) return super.getChapterList(mangaUrl);
    try {
      const data = JSON.parse(input) as { items?: MkChapterItem[] };
      return (data.items ?? [])
        .map(item => ({ name: item.name?.trim() || '', url: this.absUrl(item.url || '') }))
        .filter(chapter => chapter.name && chapter.url);
    } catch {
      return super.getChapterList(mangaUrl);
    }
  }

  override async getPageList(chapterUrl: string): Promise<Page[]> {
    const res = await this.get(chapterUrl);
    const $ = this.$(res.data);
    return $('img.wp-manga-chapter-img')
      .map((_, el) => this.absUrl($(el).attr('data-src') || $(el).attr('src') || ''))
      .get()
      .filter(Boolean)
      .map((imageUrl, index) => ({ index, imageUrl }));
  }
}
