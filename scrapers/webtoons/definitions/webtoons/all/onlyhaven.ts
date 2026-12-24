import { BaseScraper } from '../../../engine/base';
import type { Chapter, Manga, Page, SearchResult } from '../../../engine/types';

const FEED_LIMIT = 50;
const MAX_CHAPTER_PAGES = 3;
const MAX_CHAPTER_NAME_LENGTH = 100;
const IMAGE_BASE = 'https://img.cum.st';
const CDN_BASE = 'https://cdn.cum.st';

interface CreatorRow {
  id: string;
  name: string;
  service: string;
  displayName?: string | null;
}

interface CreatorsPage {
  total: number;
  creators: CreatorRow[];
}

interface CommunityTag {
  label: string;
}

interface CreatorProfile {
  id: string;
  name: string;
  service: string;
  displayName?: string | null;
  indexed?: number;
  updated?: number;
  contentUpdated?: number;
  bookmarked?: number;
  postCount?: number | null;
  videoCount?: number | null;
  imageCount?: number | null;
  gender?: string | null;
  communityTags?: CommunityTag[];
}

interface PostAttachment {
  sha256: string;
  kind: string;
  mimeType?: string;
  variants?: Array<{ name: string }> | null;
}

interface PostListItem {
  id: string;
  title?: string | null;
  captionText?: string | null;
  published?: number;
  attachments?: PostAttachment[];
}

interface CreatorPostsPage {
  posts: PostListItem[];
}

interface PostDetail {
  attachments?: PostAttachment[];
}

function isImageAttachment(attachment: PostAttachment): boolean {
  return attachment.kind === 'image' || attachment.kind === 'gif';
}

function avatarUrl(service: string, id: string): string {
  return `${IMAGE_BASE}/creator/${service}/${id}/avatar.webp`;
}

function attachmentUrl(attachment: PostAttachment): string | null {
  if (!isImageAttachment(attachment)) return null;
  const mime = (attachment.mimeType ?? '').split(';')[0].split('/')[1] ?? '';
  const extension = mime === 'jpeg' ? 'jpg' : mime;
  const name = attachment.variants?.[0]?.name || (extension ? `original.${extension}` : '');
  if (!name) return null;
  return `${CDN_BASE}/media/${attachment.sha256}/${name}`;
}

function formatDate(seconds?: number): string | undefined {
  if (!seconds || seconds <= 0) return undefined;
  return new Date(seconds * 1000).toISOString().slice(0, 10);
}

export class OnlyHavenScraper extends BaseScraper {
  readonly name = 'OnlyHaven';
  readonly baseUrl = 'https://cum.st';
  readonly lang = 'all';

  private async fetchCreators(page: number, sort?: string, query?: string): Promise<CreatorsPage> {
    const params = new URLSearchParams({
      o: String((page - 1) * FEED_LIMIT),
      n: String(FEED_LIMIT),
    });
    if (sort) params.set('sort', sort);
    if (query?.trim()) params.set('q', query.trim());
    const res = await this.get(`${this.baseUrl}/api/v1/creators?${params.toString()}`, {
      headers: { Accept: 'application/json' },
    });
    return res.data as CreatorsPage;
  }

  private toManga(creator: CreatorRow): Manga {
    return {
      title: creator.displayName?.trim() || creator.name,
      url: `${this.baseUrl}/creators/${creator.service}/${creator.id}`,
      thumbnailUrl: avatarUrl(creator.service, creator.id),
      lang: this.lang,
      author: creator.name,
    };
  }

  private async searchCreators(page: number, query: string): Promise<SearchResult> {
    const direct = await this.fetchCreators(page, undefined, query);
    if (direct.creators?.length) {
      return {
        mangas: direct.creators.map(creator => this.toManga(creator)),
        hasNextPage: ((page - 1) * FEED_LIMIT + direct.creators.length) < direct.total,
      };
    }
    const needle = query.trim().toLowerCase();
    if (!needle) return { mangas: [], hasNextPage: false };
    const fallback = await this.fetchCreators(page);
    return {
      mangas: (fallback.creators ?? [])
        .filter(creator => (creator.displayName || creator.name).toLowerCase().includes(needle))
        .map(creator => this.toManga(creator)),
      hasNextPage: ((page - 1) * FEED_LIMIT + (fallback.creators?.length ?? 0)) < fallback.total,
    };
  }

  private parseCreatorUrl(mangaUrl: string): { service: string; id: string } {
    const segments = new URL(mangaUrl).pathname.split('/').filter(Boolean);
    const index = segments.indexOf('creators');
    if (index < 0 || !segments[index + 1] || !segments[index + 2]) {
      throw new Error(`${this.name}: invalid creator URL`);
    }
    return { service: segments[index + 1], id: segments[index + 2] };
  }

  async getPopular(page = 1): Promise<SearchResult> {
    const result = await this.fetchCreators(page, 'bookmarked');
    return {
      mangas: (result.creators ?? []).map(creator => this.toManga(creator)),
      hasNextPage: ((page - 1) * FEED_LIMIT + (result.creators?.length ?? 0)) < result.total,
    };
  }

  async getLatest(page = 1): Promise<SearchResult> {
    const result = await this.fetchCreators(page, 'updated');
    return {
      mangas: (result.creators ?? []).map(creator => this.toManga(creator)),
      hasNextPage: ((page - 1) * FEED_LIMIT + (result.creators?.length ?? 0)) < result.total,
    };
  }

  async getSearch(query: string, page = 1): Promise<SearchResult> {
    return this.searchCreators(page, query);
  }

  async getMangaDetails(mangaUrl: string): Promise<Partial<Manga>> {
    const { service, id } = this.parseCreatorUrl(mangaUrl);
    const res = await this.get(`${this.baseUrl}/api/v1/${service}/user/${id}/profile`, {
      headers: { Accept: 'application/json' },
    });
    const profile = res.data as CreatorProfile;
    const media = [
      profile.imageCount && profile.imageCount > 0 ? `${profile.imageCount} images` : '',
      profile.videoCount && profile.videoCount > 0 ? `${profile.videoCount} videos` : '',
    ].filter(Boolean).join(' · ');
    const details: string[] = [];
    const serviceLabel = service.charAt(0).toUpperCase() + service.slice(1);
    details.push(profile.gender ? `${serviceLabel} · ${profile.gender.replace(/_/g, ' ')}` : serviceLabel);
    if (profile.postCount != null) details.push(`Posts: ${profile.postCount}`);
    if (media) details.push(`Media: ${media}`);
    if (profile.bookmarked && profile.bookmarked > 0) details.push(`Bookmarks: ${profile.bookmarked}`);
    const updated = formatDate(profile.contentUpdated || profile.updated);
    if (updated) details.push(`Last updated: ${updated}`);
    return {
      title: profile.displayName?.trim() || profile.name,
      url: mangaUrl,
      thumbnailUrl: avatarUrl(service, id),
      author: profile.name,
      description: details.join('\n'),
      genre: (profile.communityTags ?? []).map(tag => tag.label).filter(Boolean).join(', ') || undefined,
      lang: this.lang,
      status: 0,
    };
  }

  async getChapterList(mangaUrl: string): Promise<Chapter[]> {
    const { service, id } = this.parseCreatorUrl(mangaUrl);
    const posts: PostListItem[] = [];
    for (let page = 0; page < MAX_CHAPTER_PAGES; page += 1) {
      const params = new URLSearchParams({
        o: String(page * FEED_LIMIT),
        n: String(FEED_LIMIT),
        compact: '1',
      });
      const res = await this.get(`${this.baseUrl}/api/v1/${service}/user/${id}/posts?${params.toString()}`, {
        headers: { Accept: 'application/json' },
      });
      const batch = (res.data as CreatorPostsPage)?.posts ?? [];
      posts.push(...batch);
      if (batch.length < FEED_LIMIT) break;
    }
    const withImages = posts.filter(post => (post.attachments ?? []).some(isImageAttachment));
    return withImages.map((post, index) => {
      const caption = (post.captionText ?? '').trim().replace(/\s+/g, ' ').slice(0, MAX_CHAPTER_NAME_LENGTH);
      return {
        name: post.title?.trim() || caption || `Post ${post.id}`,
        url: `${this.baseUrl}/creators/${service}/${id}/post/${post.id}`,
        chapterNumber: withImages.length - index,
        dateUpload: post.published ? post.published * 1000 : undefined,
      };
    });
  }

  async getPageList(chapterUrl: string): Promise<Page[]> {
    const segments = new URL(chapterUrl).pathname.split('/').filter(Boolean);
    const creatorIndex = segments.indexOf('creators');
    const postIndex = segments.indexOf('post');
    if (creatorIndex < 0 || postIndex < 0) throw new Error(`${this.name}: invalid post URL`);
    const service = segments[creatorIndex + 1];
    const creatorId = segments[creatorIndex + 2];
    const postId = segments[postIndex + 1];
    if (!service || !creatorId || !postId) throw new Error(`${this.name}: invalid post URL`);
    const res = await this.get(`${this.baseUrl}/api/v1/${service}/user/${creatorId}/post/${postId}`, {
      headers: { Accept: 'application/json' },
    });
    const detail = res.data as PostDetail;
    return (detail.attachments ?? [])
      .map(attachment => attachmentUrl(attachment))
      .filter((url): url is string => Boolean(url))
      .map((imageUrl, index) => ({ index, imageUrl }));
  }
}
