import type { ApiResponse, Media, MediaType } from './types';
import { mockTrending, mockFilms, mockSeries, mockAnimes, mockGames, mockWebtoons, allMockData, getMockByType } from './mockData';
import { cacheGet, cacheSet } from './api-cache';
import { PUBLIC_API_BASE } from './endpoints';
export { allMockData, getMockByType };

const API_BASE_URL = PUBLIC_API_BASE;
const API_KEY = import.meta.env.PUBLIC_API_KEY || '';

const TTL = { LIST: 2 * 60 * 60 * 1000, DETAIL: 12 * 60 * 60 * 1000 };
const API_TIMEOUT_MS = 8000;

function cacheKey(endpoint: string, params?: string) {
  return params ? `${endpoint}?${params}` : endpoint;
}

export function getApiHeaders(extra?: Record<string, string>): Record<string, string> {
  return { 'Content-Type': 'application/json', ...(API_KEY ? { 'X-Internal-API-Key': API_KEY } : {}), ...extra };
}

async function fetchWithTimeout(
  url: string,
  options: RequestInit,
  backend?: { fetch: typeof fetch },
): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), API_TIMEOUT_MS);
  const init = { ...options, signal: controller.signal };
  try {
    return backend ? await backend.fetch(url, init) : await fetch(url, init);
  } finally {
    clearTimeout(timer);
  }
}

async function apiFetch(endpoint: string, options: RequestInit = {}): Promise<Response> {
  const url = `${API_BASE_URL}${endpoint}`;
  const backend = (globalThis as any).__BACKEND;
  const backendFetcher = backend && typeof backend.fetch === 'function' ? backend : undefined;
  const headers = { ...getApiHeaders(), ...options.headers };
  return fetchWithTimeout(url, { ...options, headers }, backendFetcher);
}

async function apiClient<T>(endpoint: string, options: RequestInit = {}): Promise<T> {
  const response = await apiFetch(endpoint, options);
  if (!response.ok) throw new Error(`API Error: ${response.status} ${response.statusText}`);
  return await response.json();
}

function parseStringArray(val: any): string[] {
  if (!val) return [];
  if (Array.isArray(val)) return val;
  if (typeof val === 'string') {
    const trimmed = val.trim();
    if (trimmed.startsWith('[') && trimmed.endsWith(']')) {
      try {
        const parsed = JSON.parse(trimmed);
        if (Array.isArray(parsed)) return parsed;
      } catch {}
    }
    return trimmed.split(',').map(s => s.trim()).filter(Boolean);
  }
  return [];
}

function mapMedia(m: any): Media {
  if (!m) return m;
  return {
    ...m,
    type: m.type as MediaType,
    genres: parseStringArray(m.genres),
    studios: parseStringArray(m.studios),
    similar: Array.isArray(m.similar) ? m.similar.map(mapMedia) : undefined
  };
}

function mapMedias(items: any[]): Media[] {
  return items.map(mapMedia);
}

export interface MediaStats {
  total: number;
  byType: Record<string, number>;
  types: number;
  computedAt?: string;
}

export async function getMediaStats(): Promise<MediaStats | null> {
  const ck = cacheKey('/media/stats');
  const cached = await cacheGet<MediaStats>(ck, TTL.LIST);
  if (cached) return cached;
  try {
    const res = await apiClient<any>('/media/stats');
    if (!res?.success || typeof res.total !== 'number') return null;
    const out: MediaStats = { total: res.total, byType: res.byType || {}, types: res.types ?? 8, computedAt: res.computedAt };
    cacheSet(ck, out);
    return out;
  } catch { console.warn('[api] getMediaStats failed'); return null; }
}

export async function getTrending(): Promise<ApiResponse<Media[]>> {
  const ck = cacheKey('/media/trending');
  const cached = await cacheGet<ApiResponse<Media[]>>(ck, TTL.LIST);
  if (cached) return cached;
  try {
    const res = await apiClient<ApiResponse<Media[]>>('/media/trending');
    if (res.success === false) throw new Error(res.error || 'API Error');
    const data = Array.isArray(res.data) ? res.data : (res.data && Array.isArray((res.data as any).data) ? (res.data as any).data : []);
    const result: ApiResponse<Media[]> = { success: true, data: mapMedias(data) };
    cacheSet(ck, result);
    return result;
  }
  catch (error) {
    if (import.meta.env.DEV) {
      console.warn('[api] getTrending failed, using mock');
      return { success: true, data: mockTrending };
    }
    console.error('[api] getTrending failed', error);
    return { success: false, data: [] };
  }
}

export async function getMediaByType(
  type: MediaType,
  opts?: { limit?: number; offset?: number; sort?: string; order?: string; genre?: string; yearMin?: number; yearMax?: number; ratingMin?: number },
): Promise<{ success: boolean; data: Media[]; total?: number }> {
  const params = new URLSearchParams({ type });
  if (opts?.limit) params.set('limit', String(opts.limit));
  if (opts?.offset) params.set('offset', String(opts.offset));
  if (opts?.sort) params.set('sort', opts.sort);
  if (opts?.order) params.set('order', opts.order);
  if (opts?.genre) params.set('genre', opts.genre);
  if (opts?.yearMin) params.set('yearMin', String(opts.yearMin));
  if (opts?.yearMax) params.set('yearMax', String(opts.yearMax));
  if (opts?.ratingMin) params.set('ratingMin', String(opts.ratingMin));
  const ps = params.toString();
  const ck = cacheKey('/media', ps);
  const cached = await cacheGet<{ success: boolean; data: Media[]; total?: number }>(ck, TTL.LIST);
  if (cached) return cached;
  try {
    const res = await apiFetch(`/media?${ps}`);
    if (!res.ok) throw new Error('API Error');
    const json: any = await res.json();
    if (json.success === false) throw new Error(json.error || 'API Error');
    if (json.data) json.data = json.data.map((m: any) => mapMedia({ ...m, type }));
    cacheSet(ck, json);
    return json;
  } catch (error) {
    if (import.meta.env.DEV) {
      console.warn('[api] getMediaByType failed, using mock for', type);
      const data = getMockByType(type);
      return { success: true, data, total: data.length };
    }
    console.error('[api] getMediaByType failed for', type, error);
    return { success: false, data: [], total: 0 };
  }
}

export async function getAllMedia(): Promise<Media[]> {
  const ck = cacheKey('/media/all');
  const cached = await cacheGet<Media[]>(ck, TTL.LIST);
  if (cached) return cached;
  try {
    const res = await apiClient<ApiResponse<Media[]>>('/media/all');
    if (res.success === false) throw new Error(res.error || 'API Error');
    const data = mapMedias(res.data);
    cacheSet(ck, data);
    return data;
  } catch (error) {
    if (import.meta.env.DEV) {
      console.warn('[api] getAllMedia failed, using allMockData');
      return allMockData;
    }
    console.error('[api] getAllMedia failed', error);
    return [];
  }
}

export async function searchMedia(query: string, filters?: {
  type?: MediaType | 'all'; year?: number; genre?: string;
}): Promise<ApiResponse<Media[]>> {
  const params = new URLSearchParams({ q: query });
  if (filters?.type && filters.type !== 'all') params.set('type', filters.type);
  if (filters?.year) params.set('year', filters.year.toString());
  const ps = params.toString();
  const ck = cacheKey('/search', ps);
  const cached = await cacheGet<ApiResponse<Media[]>>(ck, TTL.LIST);
  if (cached) return cached;
  try {
    const res = await apiClient<ApiResponse<Media[]>>(`/search?${ps}`);
    if (res.success === false) throw new Error(res.error || 'API Error');
    if (res.data) res.data = mapMedias(res.data);
    cacheSet(ck, res);
    return res;
  } catch (error) {
    if (import.meta.env.DEV) {
      console.warn('[api] searchMedia failed, using mock for', query);
      const lowerQuery = query.toLowerCase();
      let results = allMockData.filter(m => m.title?.toLowerCase().includes(lowerQuery));
      if (filters?.type && filters.type !== 'all') results = results.filter(m => m.type === filters.type);
      return { success: true, data: results };
    }
    console.error('[api] searchMedia failed', error);
    return { success: false, data: [], error: 'Recherche temporairement indisponible' };
  }
}

export async function searchAdvancedMedia(query: string, _filters?: {
  type?: MediaType | 'all';
  turnstileToken?: string;
}): Promise<ApiResponse<Media[]>> {
  return { success: false, data: [], error: 'Recherche avancee temporairement indisponible' };
}

export async function getMediaDetails(type: string, slug: string): Promise<ApiResponse<Media>> {
  const ck = cacheKey(`/media/${type}/${slug}`);
  const cached = await cacheGet<ApiResponse<Media>>(ck, TTL.DETAIL);
  if (cached) return cached;
  try {
    const res = await apiClient<ApiResponse<Media>>(`/media/${type}/${slug}`);
    if (res.success === false) throw new Error(res.error || 'API Error');
    if (res.data) {
      res.data = mapMedia(res.data);
      const similar = res.data.similar ?? [];
      if (similar.length < 10) {
        try {
          const more = await getMediaByType(res.data.type as MediaType, { limit: 12 });
          if (more.data) {
            const existingIds = new Set(similar.map((m: Media) => m.id));
            const extra = more.data.filter(m => m.id !== res.data!.id && !existingIds.has(m.id));
            res.data.similar = [...similar, ...extra].slice(0, 10);
          }
        } catch {}
      }
    }
    cacheSet(ck, res);
    return res;
  }
  catch (error) {
    if (import.meta.env.DEV) {
      console.warn('[api] getMediaDetails failed, mock fallback for', type, slug);
      const typeMap: Record<string, string> = {
        films: 'film', series: 'serie', animes: 'anime', dramas: 'drama',
        jeux: 'jeu', webtoons: 'webtoon', comics: 'comic'
      };
      const mockType = typeMap[type] || type;
      const media = allMockData.find(m => m.type === mockType && m.slug === slug);
      if (media) return { success: true, data: media };
      throw new Error('Media non trouve');
    }
    console.error('[api] getMediaDetails failed', type, slug, error);
    throw error;
  }
}

export type { Media, MediaType, LegalLink, ApiResponse } from './types';
