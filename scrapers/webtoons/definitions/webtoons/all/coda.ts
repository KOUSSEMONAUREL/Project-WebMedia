import { BaseScraper } from '../../../engine/base';
import type { Chapter, Manga, Page, SearchResult } from '../../../engine/types';

interface Edition {
  title: string;
  author: string;
  artist: string;
}

interface Work {
  id: string;
  pageCount: number;
  editions: Record<'ja' | 'en' | 'zh', Edition>;
}

const LANGS: Array<'ja' | 'en' | 'zh'> = ['ja', 'en', 'zh'];

const WORKS: Work[] = [
  {
    id: '1',
    pageCount: 4,
    editions: {
      ja: {
        title: 'マンガ家勇者よ立ち上がれ！ 海賊版撲滅の戦いは始まったばかり！',
        author: '暁月あきら',
        artist: '暁月あきら',
      },
      en: {
        title: 'Stand and Fight, Manga Hero! The Fight to End Online Piracy Has Only Just Begun!',
        author: 'Akira Akatsuki',
        artist: 'Akira Akatsuki',
      },
      zh: {
        title: '漫画家勇士啊 快站起来！消灭盗版的战斗刚刚开始！',
        author: '晓月明',
        artist: '晓月明',
      },
    },
  },
  {
    id: '2',
    pageCount: 4,
    editions: {
      ja: { title: 'ノラガミ STOP! 海賊版編', author: 'あだちとか', artist: 'あだちとか' },
      en: { title: 'Noragami: Stop Pirating!', author: 'Adachitoka', artist: 'Adachitoka' },
      zh: { title: 'ノラガミ STOP! 盗版', author: '安达渡嘉', artist: '安达渡嘉' },
    },
  },
  {
    id: '3',
    pageCount: 4,
    editions: {
      ja: { title: '違法サイトと×野郎', author: '新井理恵', artist: '新井理恵' },
      en: { title: '違法サイトと×野郎', author: 'Rie Arai', artist: 'Rie Arai' },
      zh: { title: '違法サイトと×野郎', author: '新井理惠', artist: '新井理惠' },
    },
  },
  {
    id: '4',
    pageCount: 4,
    editions: {
      ja: { title: '高嶺の蘭さん STOP! 海賊版編', author: '餡蜜', artist: '餡蜜' },
      en: { title: 'Ran the Peerless Beauty: Stop Pirating!', author: 'Ammitsu', artist: 'Ammitsu' },
      zh: { title: '高岭之兰 STOP! 盗版篇', author: '馅蜜', artist: '馅蜜' },
    },
  },
  {
    id: '5',
    pageCount: 4,
    editions: {
      ja: { title: 'プリプリちぃちゃん!! ～STOP! 海ぞく版でち～', author: '篠塚ひろむ', artist: '篠塚ひろむ' },
      en: { title: 'PriPri Chi-chan!! Stop Piracy!', author: 'Hiromu Shinozuka', artist: 'Hiromu Shinozuka' },
      zh: { title: 'プリプリちぃちゃん!! ~STOP! 盗版漫画~', author: '篠塚宏', artist: '篠塚宏' },
    },
  },
  {
    id: '6',
    pageCount: 4,
    editions: {
      ja: { title: 'なんと！でんぢゃらすじーさん ドロボーはダメじゃの巻', author: '曽山一寿', artist: '曽山一寿' },
      en: { title: 'なんと！でんぢゃらすじーさん "Theft Is Bad" Edition', author: 'Kazutoshi Soyama', artist: 'Kazutoshi Soyama' },
      zh: { title: 'なんと！でんぢゃらすじーさん 偷窃行为不可取篇', author: '曾山一寿', artist: '曾山一寿' },
    },
  },
  {
    id: '7',
    pageCount: 4,
    editions: {
      ja: { title: 'トリニティセブン 7人の魔書使い 違法行為と禁忌読書', author: 'サイトウケンジ', artist: '奈央晃徳' },
      en: { title: 'Trinity Seven: Illegal Actions and Contraindications', author: 'Kenji Saito', artist: 'Akinari Nao' },
      zh: { title: 'トリニティセブン 违法行为与非法阅读', author: '齐藤健二', artist: '奈央晃德' },
    },
  },
  {
    id: '8',
    pageCount: 4,
    editions: {
      ja: { title: 'ニーチェ先生～コンビニに、さとり世代の新人が舞い降りた～ ダメ、絶対。', author: '松駒', artist: 'ハシモト' },
      en: { title: 'Mr. Nietzsche in the Convenience Store', author: 'Matsukoma', artist: 'Hashimoto' },
      zh: { title: '尼采老师 领悟世代降临便利店 绝对不行', author: '松驹', artist: 'hashimoto' },
    },
  },
  {
    id: '9',
    pageCount: 4,
    editions: {
      ja: { title: 'ミタマセキュ霊ティ 特別編「海賊版あっちに行ってく霊」', author: '鳩胸つるん', artist: '鳩胸つるん' },
      en: { title: 'Mitama Security Special Chapter: Go A-Rei, Pirates!', author: 'Tsurun Hatomune', artist: 'Tsurun Hatomune' },
      zh: { title: 'ミタマセキュ霊ティ 特别篇《盗版恶灵给我走开》', author: 'hatomune tsurun', artist: 'hatomune tsurun' },
    },
  },
  {
    id: '10',
    pageCount: 4,
    editions: {
      ja: { title: 'ドロ刑', author: '福田秀', artist: '福田秀' },
      en: { title: 'Dorokei', author: 'Shu Fukuda', artist: 'Shu Fukuda' },
      zh: { title: 'ドロ刑', author: '福田秀', artist: '福田秀' },
    },
  },
  {
    id: '11',
    pageCount: 4,
    editions: {
      ja: { title: 'GALS!! STOP!!海賊版', author: '藤井みほな', artist: '藤井みほな' },
      en: { title: 'GALS!! Stop Piracy!!', author: 'Mihona Fujii', artist: 'Mihona Fujii' },
      zh: { title: 'GALS!! STOP!! 盗版', author: '藤井三穗南', artist: '藤井三穗南' },
    },
  },
  {
    id: '12',
    pageCount: 4,
    editions: {
      ja: {
        title: '金田一少年外伝 特別編「海賊版サイト（利用は間接的に漫画家を）殺人（することになる）事件」',
        author: '天樹征丸, 金成陽三郎, さとうふみや',
        artist: '船津紳平',
      },
      en: {
        title: 'Young Kindaichi Gaiden Special Edition: Piracy Site (Use Indirectly Leads to the) Murder (of Manga Artists) Case',
        author: 'Seimaru Amagi, Youzaburou Kanari, Fumiya Sato',
        artist: 'Shinpei Funatsu',
      },
      zh: {
        title: '金田一少年外传 特别篇 盗版网站杀人事件（使用盗版网站等于间接谋杀漫画家）',
        author: '天树征丸, 金成阳三郎, 佐藤文也',
        artist: '船津绅平',
      },
    },
  },
  {
    id: '13',
    pageCount: 4,
    editions: {
      ja: { title: 'STOP! 海賊版 ぼくらの手で未来を守れ', author: '松本ひで吉', artist: '松本ひで吉' },
      en: { title: 'Stop Pirating Manga! We Can Protect the Future!', author: 'Hidekichi Matsumoto', artist: 'Hidekichi Matsumoto' },
      zh: { title: 'STOP! 盗版 让我们捍卫自己的未来', author: '松本英吉', artist: '松本英吉' },
    },
  },
  {
    id: '14',
    pageCount: 4,
    editions: {
      ja: { title: 'ボクらのラブを正しく応援★', author: 'みなみ遥', artist: 'みなみ遥' },
      en: { title: 'ボクらのラブを正しく応援★', author: 'Haruka Minami', artist: 'Haruka Minami' },
      zh: { title: 'ボクらのラブを正しく応援★', author: 'みなみ遥', artist: 'みなみ遥' },
    },
  },
  {
    id: '15',
    pageCount: 4,
    editions: {
      ja: { title: 'ケロロ軍曹 ウマイ侵略、おしえます', author: '吉崎観音', artist: '吉崎観音' },
      en: { title: 'Keroro Gunso: A Conning Invasion', author: 'Mine Yoshizaki', artist: 'Mine Yoshizaki' },
      zh: { title: 'ケロロ軍曹 让我来教你如何侵略', author: '吉崎观音', artist: '吉崎观音' },
    },
  },
  {
    id: '16',
    pageCount: 3,
    editions: {
      ja: { title: '重版出来！－出張版－ ABJマークってなあに？', author: '松田奈緒子', artist: '松田奈緒子' },
      en: { title: '重版出来！ ABJ: What Is It?', author: 'Naoko Mazda', artist: 'Naoko Mazda' },
      zh: { title: '重版出来！ ABJ这是什么？', author: '松田奈绪子', artist: '松田奈绪子' },
    },
  },
];

const VIEWER_PATH = /\/closed-sp\/manga-sp-viewer-(\d+)\.html/;

export class CodaScraper extends BaseScraper {
  readonly name = 'CODA';
  readonly baseUrl = 'https://coda-cj.jp';
  readonly lang = 'all';

  private siteLang(lang: string): 'ja' | 'en' | 'zh' {
    return lang === 'en' || lang === 'zh' ? lang : 'ja';
  }

  private imageSuffix(lang: 'ja' | 'en' | 'zh'): string {
    return lang === 'ja' ? '' : `_${lang === 'zh' ? 'cn' : lang}`;
  }

  private toManga(work: Work, lang: 'ja' | 'en' | 'zh'): Manga {
    const edition = work.editions[lang];
    return {
      title: edition.title,
      url: `/closed-sp/manga-sp-viewer-${work.id}.html?lang=${this.siteLang(lang)}`,
      thumbnailUrl: `/closed-assets/img/manga_thumb_${work.id.padStart(2, '0')}.jpg`,
      author: edition.author,
      artist: edition.artist,
      status: 0,
      lang,
    };
  }

  private allEditions(): Manga[] {
    const mangas: Manga[] = [];
    for (const work of WORKS) {
      for (const lang of LANGS) mangas.push(this.toManga(work, lang));
    }
    return mangas;
  }

  private parseViewerUrl(mangaUrl: string): { work: Work; lang: 'ja' | 'en' | 'zh' } | null {
    try {
      const parsed = new URL(mangaUrl, this.baseUrl);
      const id = VIEWER_PATH.exec(parsed.pathname)?.[1];
      const work = WORKS.find(candidate => candidate.id === id);
      if (!work) return null;
      return { work, lang: this.siteLang(parsed.searchParams.get('lang') ?? 'ja') };
    } catch {
      return null;
    }
  }

  override async getPopular(): Promise<SearchResult> {
    return { mangas: this.allEditions(), hasNextPage: false };
  }

  override async getSearch(query: string): Promise<SearchResult> {
    const trimmed = query.trim();
    const viewer = this.parseViewerUrl(trimmed);
    if (viewer) {
      return { mangas: [this.toManga(viewer.work, viewer.lang)], hasNextPage: false };
    }

    const needle = trimmed.toLowerCase();
    const mangas: Manga[] = [];
    for (const work of WORKS) {
      const matches = LANGS.some(lang => {
        const edition = work.editions[lang];
        return [edition.title, edition.author, edition.artist]
          .some(value => value.toLowerCase().includes(needle));
      });
      if (!matches) continue;
      for (const lang of LANGS) mangas.push(this.toManga(work, lang));
    }
    return { mangas, hasNextPage: false };
  }

  override async getMangaDetails(mangaUrl: string): Promise<Partial<Manga>> {
    const viewer = this.parseViewerUrl(mangaUrl);
    return viewer ? this.toManga(viewer.work, viewer.lang) : {};
  }

  override async getChapterList(mangaUrl: string): Promise<Chapter[]> {
    const viewer = this.parseViewerUrl(mangaUrl);
    if (!viewer) return [];
    return [{
      name: 'Chapter',
      url: this.toManga(viewer.work, viewer.lang).url,
      chapterNumber: 1,
    }];
  }

  override async getPageList(chapterUrl: string): Promise<Page[]> {
    const viewer = this.parseViewerUrl(chapterUrl);
    if (!viewer) return [];
    const suffix = this.imageSuffix(viewer.lang);
    return Array.from({ length: viewer.work.pageCount }, (_, index) => ({
      index,
      imageUrl: `${this.baseUrl}/closed-assets/img/manga${viewer.work.id}_${index + 1}${suffix}.jpg`,
    }));
  }
}
