import { proxyImage } from './image';

export interface EpisodeItem {
  id: string;
  season: number;
  number: number;
  title: string;
  synopsis: string;
  duration: number | null;
  airDate: string | null;
  thumb: string | null;
}

type RawEpisode = Record<string, any>;
type RawLink = Record<string, any>;

function isPresent(value: unknown): boolean {
  return value !== null && value !== undefined && value !== '';
}

function toInteger(value: unknown): number | null {
  if (value === null || value === undefined || value === '') return null;
  const n = Number(value);
  return Number.isFinite(n) ? Math.trunc(n) : null;
}

function timestamp(value: unknown): number {
  if (value instanceof Date) return value.getTime();
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  if (typeof value === 'string' && value) {
    const parsed = Date.parse(value);
    return Number.isNaN(parsed) ? 0 : parsed;
  }
  return 0;
}

function toIsoDate(value: unknown): string | null {
  if (!isPresent(value)) return null;
  if (value instanceof Date) {
    return Number.isNaN(value.getTime()) ? null : value.toISOString();
  }
  if (typeof value === 'number' && Number.isFinite(value)) {
    const ms = value > 1e12 ? value : value * 1000;
    const date = new Date(ms);
    return Number.isNaN(date.getTime()) ? null : date.toISOString();
  }
  const date = new Date(String(value));
  return Number.isNaN(date.getTime()) ? null : date.toISOString();
}

function richness(ep: RawEpisode): number {
  const fields = [
    ep.title,
    ep.synopsis,
    ep.thumbnailUrl ?? ep.thumbnail_url ?? ep.thumb,
    ep.duration,
    ep.airDate ?? ep.air_date,
  ];
  return fields.reduce<number>((score, value) => score + (isPresent(value) ? 1 : 0), 0);
}

function countActiveLinks(links: RawLink[]): Map<string, number> {
  const counts = new Map<string, number>();
  for (const link of links) {
    if (!link) continue;
    const active = link.isActive ?? link.is_active ?? true;
    if (active === false || active === 0) continue;
    const episodeId = link.episodeId ?? link.episode_id;
    if (!episodeId) continue;
    const id = String(episodeId);
    counts.set(id, (counts.get(id) || 0) + 1);
  }
  return counts;
}

function isBetter(candidate: RawEpisode, current: RawEpisode, linkCounts: Map<string, number>): boolean {
  const candidateId = String(candidate.id ?? '');
  const currentId = String(current.id ?? '');

  const candidateLinks = linkCounts.get(candidateId) || 0;
  const currentLinks = linkCounts.get(currentId) || 0;
  if (candidateLinks !== currentLinks) return candidateLinks > currentLinks;

  const candidateRichness = richness(candidate);
  const currentRichness = richness(current);
  if (candidateRichness !== currentRichness) return candidateRichness > currentRichness;

  const candidateUpdated = timestamp(candidate.updatedAt ?? candidate.updated_at);
  const currentUpdated = timestamp(current.updatedAt ?? current.updated_at);
  if (candidateUpdated !== currentUpdated) return candidateUpdated > currentUpdated;

  return candidateId.localeCompare(currentId) < 0;
}

function normalize(raw: RawEpisode, season: number, number: number): EpisodeItem {
  const rawDuration = toInteger(raw.duration);
  const thumbUrl = raw.thumbnailUrl ?? raw.thumbnail_url ?? raw.thumb;
  const proxiedThumb = thumbUrl ? proxyImage(String(thumbUrl)) : undefined;

  return {
    id: String(raw.id ?? `${season}:${number}`),
    season,
    number,
    title: raw.title ? String(raw.title) : `Épisode ${number}`,
    synopsis: raw.synopsis ? String(raw.synopsis) : '',
    duration: rawDuration !== null && rawDuration >= 0 ? rawDuration : null,
    airDate: toIsoDate(raw.airDate ?? raw.air_date),
    thumb: proxiedThumb ? String(proxiedThumb) : null,
  };
}

export function dedupeEpisodes(rawEpisodes: unknown, rawLinks: unknown = []): EpisodeItem[] {
  const episodes = Array.isArray(rawEpisodes) ? (rawEpisodes as RawEpisode[]) : [];
  const links = Array.isArray(rawLinks) ? (rawLinks as RawLink[]) : [];
  const linkCounts = countActiveLinks(links);

  const canonical = new Map<string, { raw: RawEpisode; season: number; number: number }>();

  for (const raw of episodes) {
    if (!raw) continue;
    const season = toInteger(raw.seasonNumber ?? raw.season_number ?? raw.season);
    const number = toInteger(raw.episodeNumber ?? raw.episode_number ?? raw.number ?? raw.num);
    if (season === null || number === null) continue;

    const key = `${season}:${number}`;
    const current = canonical.get(key);
    if (!current || isBetter(raw, current.raw, linkCounts)) {
      canonical.set(key, { raw, season, number });
    }
  }

  return [...canonical.values()]
    .map(({ raw, season, number }) => normalize(raw, season, number))
    .sort((a, b) => a.season - b.season || a.number - b.number || a.id.localeCompare(b.id));
}
