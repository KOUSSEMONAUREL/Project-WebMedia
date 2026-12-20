export interface EpisodeLike {
  id: string;
  seasonNumber: number;
  episodeNumber: number;
  title?: string | null;
  synopsis?: string | null;
  thumbnailUrl?: string | null;
  duration?: number | null;
  airDate?: Date | string | number | null;
  updatedAt?: Date | string | number | null;
}

export interface EpisodeLinkLike {
  episodeId?: string | null;
  isActive?: boolean | null;
}

function isPresent(value: unknown): boolean {
  return value !== null && value !== undefined && value !== '';
}

function timestamp(value: Date | string | number | null | undefined): number {
  if (value instanceof Date) return value.getTime();
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  if (typeof value === 'string' && value) {
    const parsed = Date.parse(value);
    return Number.isNaN(parsed) ? 0 : parsed;
  }
  return 0;
}

function richness(episode: EpisodeLike): number {
  const fields = [
    episode.title,
    episode.synopsis,
    episode.thumbnailUrl,
    episode.duration,
    episode.airDate,
  ];
  return fields.reduce<number>((score, value) => score + (isPresent(value) ? 1 : 0), 0);
}

function countActiveLinks<L extends EpisodeLinkLike>(links: L[]): Map<string, number> {
  const counts = new Map<string, number>();
  for (const link of links) {
    if (!link || link.isActive === false || (link.isActive as unknown) === 0) continue;
    if (!link.episodeId) continue;
    const id = String(link.episodeId);
    counts.set(id, (counts.get(id) || 0) + 1);
  }
  return counts;
}

function isBetter<T extends EpisodeLike>(candidate: T, current: T, linkCounts: Map<string, number>): boolean {
  const candidateId = String(candidate.id);
  const currentId = String(current.id);

  const candidateLinks = linkCounts.get(candidateId) || 0;
  const currentLinks = linkCounts.get(currentId) || 0;
  if (candidateLinks !== currentLinks) return candidateLinks > currentLinks;

  const candidateRichness = richness(candidate);
  const currentRichness = richness(current);
  if (candidateRichness !== currentRichness) return candidateRichness > currentRichness;

  const candidateUpdated = timestamp(candidate.updatedAt);
  const currentUpdated = timestamp(current.updatedAt);
  if (candidateUpdated !== currentUpdated) return candidateUpdated > currentUpdated;

  return candidateId.localeCompare(currentId) < 0;
}

export function dedupeEpisodes<T extends EpisodeLike, L extends EpisodeLinkLike>(
  rows: T[],
  links: L[] = [],
): T[] {
  const linkCounts = countActiveLinks(links);
  const canonical = new Map<string, T>();

  for (const row of rows) {
    if (!row) continue;
    const key = `${row.seasonNumber}:${row.episodeNumber}`;
    const current = canonical.get(key);
    if (!current || isBetter(row, current, linkCounts)) {
      canonical.set(key, row);
    }
  }

  return [...canonical.values()].sort(
    (a, b) =>
      a.seasonNumber - b.seasonNumber ||
      a.episodeNumber - b.episodeNumber ||
      String(a.id).localeCompare(String(b.id)),
  );
}
