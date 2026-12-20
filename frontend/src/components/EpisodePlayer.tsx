import { useEffect, useMemo, useRef, useState } from 'react';
import {
  CalendarDays,
  ChevronLeft,
  ChevronRight,
  Clock,
  ListVideo,
  Loader2,
  MonitorPlay,
} from 'lucide-react';
import type { EpisodeItem } from '../lib/episodes';

interface EpisodePlayerProps {
  mediaId: string;
  tmdbId: number | null;
  initialEpisodes: EpisodeItem[];
}

interface PlayerSource {
  id: string;
  name: string;
  tvUrl: (tmdbId: number, season: number, episode: number) => string;
}

interface SavedProgress {
  season: number;
  episode: number;
  source: string;
}

type ViewMode = 'player' | 'list';
type FluxStatus = 'ok' | 'fail';

const SOURCES: PlayerSource[] = [
  {
    id: 'vsembed-ru',
    name: 'vsembed.ru',
    tvUrl: (tmdbId, season, episode) =>
      `https://vsembed.ru/embed/tv?tmdb=${tmdbId}&season=${season}&episode=${episode}`,
  },
  {
    id: 'vsembed-su',
    name: 'vsembed.su',
    tvUrl: (tmdbId, season, episode) =>
      `https://vsembed.su/embed/tv?tmdb=${tmdbId}&season=${season}&episode=${episode}`,
  },
  {
    id: 'vidsrcme-ru',
    name: 'vidsrcme.ru',
    tvUrl: (tmdbId, season, episode) =>
      `https://vidsrcme.ru/embed/tv?tmdb=${tmdbId}&season=${season}&episode=${episode}`,
  },
  {
    id: 'vidsrc-to',
    name: 'vidsrc.to',
    tvUrl: (tmdbId, season, episode) =>
      `https://vidsrc.to/embed/tv/${tmdbId}/${season}/${episode}`,
  },
  {
    id: '2embed-cc',
    name: '2embed.cc',
    tvUrl: (tmdbId, season, episode) =>
      `https://www.2embed.cc/embed/${tmdbId}${season}${episode}`,
  },
];

const MAX_FLUX_CHECKS = 4;
const FLUX_TTL = 12 * 60 * 60 * 1000;

function progressKey(mediaId: string): string {
  return `webmedia:last-watch:v1:${mediaId}`;
}

function loadProgress(mediaId: string): SavedProgress | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.localStorage.getItem(progressKey(mediaId));
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (
      typeof parsed?.season !== 'number' ||
      typeof parsed?.episode !== 'number' ||
      typeof parsed?.source !== 'string'
    ) {
      return null;
    }
    return parsed as SavedProgress;
  } catch {
    return null;
  }
}

function saveProgress(mediaId: string, progress: SavedProgress): void {
  try {
    window.localStorage.setItem(progressKey(mediaId), JSON.stringify(progress));
  } catch {}
}

function fluxKey(season: number, episode: number): string {
  return `${season}:${episode}`;
}

function fluxStorageKey(tmdbId: number, season: number, episode: number): string {
  return `emberchk:${tmdbId}:${season}:${episode}`;
}

function readFluxCache(tmdbId: number, season: number, episode: number): boolean | null {
  try {
    const raw = window.localStorage.getItem(fluxStorageKey(tmdbId, season, episode));
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (!parsed || Date.now() - parsed.ts > FLUX_TTL) return null;
    return Boolean(parsed.ok);
  } catch {
    return null;
  }
}

function writeFluxCache(tmdbId: number, season: number, episode: number, ok: boolean): void {
  try {
    window.localStorage.setItem(
      fluxStorageKey(tmdbId, season, episode),
      JSON.stringify({ ok, ts: Date.now() }),
    );
  } catch {}
}

async function checkFluxAvailability(tmdbId: number, season: number, episode: number): Promise<boolean> {
  const cached = readFluxCache(tmdbId, season, episode);
  if (cached !== null) return cached;
  try {
    const controller = new AbortController();
    const timer = window.setTimeout(() => controller.abort(), 8000);
    const res = await fetch(
      `https://data.vidsrc.sh/api.php?type=tv&tmdb=${encodeURIComponent(String(tmdbId))}&season=${season}&episode=${episode}`,
      { signal: controller.signal },
    );
    window.clearTimeout(timer);
    if (!res.ok) return false;
    const json: any = await res.json();
    const ok = Boolean(json && String(json.status_code) === '200' && json.data?.file_name);
    writeFluxCache(tmdbId, season, episode, ok);
    return ok;
  } catch {
    return false;
  }
}

function readEpisodeHash(): string | null {
  try {
    const hash = window.location.hash;
    if (!hash.startsWith('#episode-')) return null;
    return decodeURIComponent(hash.slice('#episode-'.length));
  } catch {
    return null;
  }
}

function writeEpisodeHash(id: string): void {
  try {
    window.history.replaceState(null, '', `#episode-${encodeURIComponent(id)}`);
  } catch {}
}

function padNumber(value: number): string {
  return String(value).padStart(2, '0');
}

function formatAirDate(value: string | null): string | null {
  if (!value) return null;
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return null;
  return new Intl.DateTimeFormat('fr-FR', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC',
  }).format(date);
}

function episodeCountLabel(count: number): string {
  return `${count} épisode${count > 1 ? 's' : ''}`;
}

export default function EpisodePlayer({ mediaId, tmdbId, initialEpisodes }: EpisodePlayerProps) {
  const episodes = initialEpisodes;
  const firstEpisode = episodes[0];

  const [selectedSeason, setSelectedSeason] = useState(firstEpisode?.season ?? 1);
  const [selectedNumber, setSelectedNumber] = useState(firstEpisode?.number ?? 1);
  const [selectedSourceId, setSelectedSourceId] = useState(SOURCES[0].id);
  const [view, setView] = useState<ViewMode>(tmdbId ? 'player' : 'list');
  const [fluxOnly, setFluxOnly] = useState(false);
  const [fluxStatus, setFluxStatus] = useState<Record<string, FluxStatus>>({});
  const [ready, setReady] = useState(false);

  const fluxStatusRef = useRef<Record<string, FluxStatus>>({});
  const rootRef = useRef<HTMLDivElement>(null);
  const scrollToPlayerRef = useRef(false);

  const seasons = useMemo(
    () => Array.from(new Set(episodes.map((episode) => episode.season))).sort((a, b) => a - b),
    [episodes],
  );

  const seasonEpisodes = useMemo(
    () => episodes.filter((episode) => episode.season === selectedSeason),
    [episodes, selectedSeason],
  );

  const selectedEpisode =
    episodes.find(
      (episode) => episode.season === selectedSeason && episode.number === selectedNumber,
    ) ??
    seasonEpisodes[0] ??
    firstEpisode;

  const currentIndex = episodes.findIndex(
    (episode) =>
      episode.season === selectedEpisode.season && episode.number === selectedEpisode.number,
  );
  const previousEpisode = currentIndex > 0 ? episodes[currentIndex - 1] : null;
  const nextEpisode =
    currentIndex >= 0 && currentIndex < episodes.length - 1 ? episodes[currentIndex + 1] : null;

  const activeSource = SOURCES.find((source) => source.id === selectedSourceId) ?? SOURCES[0];
  const playerUrl = tmdbId
    ? activeSource.tvUrl(tmdbId, selectedEpisode.season, selectedEpisode.number)
    : '';

  const fluxOkEpisodes = seasonEpisodes.filter(
    (episode) => fluxStatus[fluxKey(episode.season, episode.number)] === 'ok',
  );
  const fluxCheckedCount = seasonEpisodes.reduce(
    (count, episode) =>
      count + (fluxStatus[fluxKey(episode.season, episode.number)] ? 1 : 0),
    0,
  );
  const fluxChecking =
    fluxOnly && Boolean(tmdbId) && fluxCheckedCount < seasonEpisodes.length;
  const visibleListEpisodes = fluxOnly ? fluxOkEpisodes : seasonEpisodes;

  const countLabel = fluxOnly
    ? fluxChecking
      ? `${fluxOkEpisodes.length}/${seasonEpisodes.length} avec flux · vérification…`
      : `${episodeCountLabel(fluxOkEpisodes.length)} avec flux / ${seasonEpisodes.length}`
    : episodeCountLabel(seasonEpisodes.length);

  useEffect(() => {
    let restored = false;
    let restoredSource: string | null = null;

    const hashId = readEpisodeHash();
    if (hashId) {
      const hashEpisode = episodes.find((episode) => episode.id === hashId);
      if (hashEpisode) {
        setSelectedSeason(hashEpisode.season);
        setSelectedNumber(hashEpisode.number);
        restored = true;
      }
    }

    const saved = loadProgress(mediaId);
    if (saved) {
      if (SOURCES.some((source) => source.id === saved.source)) {
        restoredSource = saved.source;
      }
      if (!restored) {
        const savedEpisode = episodes.find(
          (episode) => episode.season === saved.season && episode.number === saved.episode,
        );
        if (savedEpisode) {
          setSelectedSeason(savedEpisode.season);
          setSelectedNumber(savedEpisode.number);
          restored = true;
        }
      }
    }

    if (restoredSource) setSelectedSourceId(restoredSource);
    if (!tmdbId) setView('list');
    setReady(true);
  }, [episodes, mediaId, tmdbId]);

  useEffect(() => {
    if (!ready) return;
    saveProgress(mediaId, {
      season: selectedEpisode.season,
      episode: selectedEpisode.number,
      source: selectedSourceId,
    });
  }, [ready, mediaId, selectedEpisode.season, selectedEpisode.number, selectedSourceId]);

  useEffect(() => {
    const handleHashChange = () => {
      const hashId = readEpisodeHash();
      if (!hashId) return;
      const episode = episodes.find((item) => item.id === hashId);
      if (!episode) return;
      setSelectedSeason(episode.season);
      setSelectedNumber(episode.number);
      if (tmdbId) setView('player');
    };
    window.addEventListener('hashchange', handleHashChange);
    return () => window.removeEventListener('hashchange', handleHashChange);
  }, [episodes, tmdbId]);

  useEffect(() => {
    if (view === 'player' && scrollToPlayerRef.current) {
      scrollToPlayerRef.current = false;
      rootRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  }, [view]);

  useEffect(() => {
    if (!fluxOnly || !tmdbId) return;
    let cancelled = false;

    const pending: EpisodeItem[] = [];
    const cachedResults: Record<string, FluxStatus> = {};

    for (const episode of seasonEpisodes) {
      const key = fluxKey(episode.season, episode.number);
      if (fluxStatusRef.current[key]) continue;
      const cached = readFluxCache(tmdbId, episode.season, episode.number);
      if (cached !== null) {
        cachedResults[key] = cached ? 'ok' : 'fail';
      } else {
        pending.push(episode);
      }
    }

    if (Object.keys(cachedResults).length > 0) {
      fluxStatusRef.current = { ...fluxStatusRef.current, ...cachedResults };
      setFluxStatus(fluxStatusRef.current);
    }

    if (pending.length === 0) return undefined;

    let nextIndex = 0;
    const runWorker = async () => {
      while (!cancelled) {
        const index = nextIndex;
        nextIndex += 1;
        if (index >= pending.length) return;
        const episode = pending[index];
        const ok = await checkFluxAvailability(tmdbId, episode.season, episode.number);
        if (cancelled) return;
        const key = fluxKey(episode.season, episode.number);
        fluxStatusRef.current = {
          ...fluxStatusRef.current,
          [key]: ok ? 'ok' : 'fail',
        };
        setFluxStatus(fluxStatusRef.current);
      }
    };

    const workerCount = Math.min(MAX_FLUX_CHECKS, pending.length);
    for (let i = 0; i < workerCount; i += 1) {
      void runWorker();
    }

    return () => {
      cancelled = true;
    };
  }, [fluxOnly, tmdbId, seasonEpisodes]);

  const chooseEpisode = (episode: EpisodeItem, options?: { switchToPlayer?: boolean }) => {
    setSelectedSeason(episode.season);
    setSelectedNumber(episode.number);
    writeEpisodeHash(episode.id);
    if (options?.switchToPlayer) {
      scrollToPlayerRef.current = true;
      setView('player');
    }
  };

  const handleSeasonChange = (season: number) => {
    const firstOfSeason = episodes.find((episode) => episode.season === season);
    if (!firstOfSeason) return;
    setSelectedSeason(season);
    setSelectedNumber(firstOfSeason.number);
    writeEpisodeHash(firstOfSeason.id);
  };

  const handleEpisodeSelect = (value: string) => {
    const [seasonRaw, numberRaw] = value.split(':');
    const season = Number(seasonRaw);
    const number = Number(numberRaw);
    const episode = episodes.find((item) => item.season === season && item.number === number);
    if (episode) chooseEpisode(episode);
  };

  const airDateLabel = formatAirDate(selectedEpisode.airDate);

  return (
    <section className="mx-auto max-w-5xl space-y-5" data-tmdb-id={tmdbId || ''}>
      <div
        className="space-y-3 rounded-2xl p-3 sm:p-4"
        style={{
          background: 'rgba(255,255,255,0.02)',
          border: '1px solid rgba(255,255,255,0.05)',
        }}
      >
        <div className="flex flex-wrap items-end gap-3">
          <div className="grid min-w-0 flex-1 basis-[18rem] grid-cols-2 gap-3">
            <label className="flex min-w-0 flex-col gap-1.5">
              <span
                className="text-[10px] font-semibold uppercase tracking-wider"
                style={{ color: 'rgba(255,255,255,0.35)' }}
              >
                Saison
              </span>
              <select
                id="season-select"
                value={selectedSeason}
                onChange={(event) => handleSeasonChange(Number(event.target.value))}
                className="w-full min-w-0 cursor-pointer rounded-xl px-3 py-2 text-sm font-medium outline-none transition-colors duration-200 focus-visible:ring-2 focus-visible:ring-blue-500/50"
                style={{
                  background: 'rgba(255,255,255,0.04)',
                  border: '1px solid rgba(255,255,255,0.06)',
                  color: 'rgba(255,255,255,0.8)',
                  colorScheme: 'dark',
                }}
              >
                {seasons.map((season) => {
                  const count = episodes.filter((episode) => episode.season === season).length;
                  return (
                    <option
                      key={season}
                      value={season}
                      style={{ background: '#101016', color: 'rgba(255,255,255,0.85)' }}
                    >
                      Saison {season} ({count})
                    </option>
                  );
                })}
              </select>
            </label>

            <label className="flex min-w-0 flex-col gap-1.5">
              <span
                className="text-[10px] font-semibold uppercase tracking-wider"
                style={{ color: 'rgba(255,255,255,0.35)' }}
              >
                Source
              </span>
              <select
                id="source-select"
                value={selectedSourceId}
                onChange={(event) => setSelectedSourceId(event.target.value)}
                disabled={!tmdbId}
                className="w-full min-w-0 cursor-pointer rounded-xl px-3 py-2 text-sm font-medium outline-none transition-colors duration-200 focus-visible:ring-2 focus-visible:ring-blue-500/50 disabled:cursor-not-allowed disabled:opacity-40"
                style={{
                  background: 'rgba(255,255,255,0.04)',
                  border: '1px solid rgba(255,255,255,0.06)',
                  color: 'rgba(255,255,255,0.8)',
                  colorScheme: 'dark',
                }}
              >
                {SOURCES.map((source) => (
                  <option
                    key={source.id}
                    value={source.id}
                    style={{ background: '#101016', color: 'rgba(255,255,255,0.85)' }}
                  >
                    {source.name}
                  </option>
                ))}
              </select>
            </label>
          </div>

          <label
            className="flex h-[38px] shrink-0 select-none items-center gap-2"
            style={{ cursor: tmdbId ? 'pointer' : 'not-allowed' }}
          >
            <input
              id="season-filter"
              type="checkbox"
              className="sr-only peer"
              checked={fluxOnly}
              disabled={!tmdbId}
              onChange={(event) => setFluxOnly(event.target.checked)}
            />
            <span
              className="relative inline-flex h-5 w-9 rounded-full transition-colors duration-200"
              style={{
                background: fluxOnly ? 'rgba(5,99,241,0.6)' : 'rgba(255,255,255,0.1)',
                opacity: tmdbId ? 1 : 0.45,
              }}
            >
              <span
                className="absolute left-0.5 top-0.5 h-4 w-4 rounded-full bg-white transition-transform duration-200"
                style={{ transform: fluxOnly ? 'translateX(16px)' : 'translateX(0)' }}
              />
            </span>
            <span
              className="text-xs font-medium"
              style={{ color: 'rgba(255,255,255,0.55)' }}
            >
              Épisodes avec flux
            </span>
          </label>
        </div>

        <div
          className="flex flex-wrap items-center gap-3 pt-3"
          style={{ borderTop: '1px solid rgba(255,255,255,0.05)' }}
        >
          <span
            id="episode-count"
            className="text-xs font-mono"
            style={{ color: 'rgba(255,255,255,0.3)' }}
          >
            {countLabel}
          </span>

          <div
            className="ml-auto inline-flex rounded-xl p-1"
            style={{
              background: 'rgba(255,255,255,0.03)',
              border: '1px solid rgba(255,255,255,0.05)',
            }}
            role="group"
            aria-label="Mode d'affichage"
          >
            <button
              type="button"
              aria-pressed={view === 'player'}
              disabled={!tmdbId}
              onClick={() => setView('player')}
              className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors duration-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500/60 disabled:cursor-not-allowed disabled:opacity-35"
              style={{
                background: view === 'player' ? 'rgba(59,130,246,0.14)' : 'transparent',
                color: view === 'player' ? '#93C5FD' : 'rgba(255,255,255,0.45)',
              }}
            >
              <MonitorPlay className="h-3.5 w-3.5" />
              Lecteur
            </button>
            <button
              type="button"
              aria-pressed={view === 'list'}
              onClick={() => setView('list')}
              className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors duration-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500/60"
              style={{
                background: view === 'list' ? 'rgba(59,130,246,0.14)' : 'transparent',
                color: view === 'list' ? '#93C5FD' : 'rgba(255,255,255,0.45)',
              }}
            >
              <ListVideo className="h-3.5 w-3.5" />
              Épisodes
            </button>
          </div>
        </div>
      </div>

      {view === 'player' ? (
        <div ref={rootRef} className="space-y-4">
          <div
            className="overflow-hidden rounded-2xl"
            style={{
              background: 'rgba(255,255,255,0.02)',
              border: '1px solid rgba(255,255,255,0.06)',
            }}
          >
            <div className="relative aspect-video w-full" style={{ background: '#000' }}>
              {playerUrl ? (
                <iframe
                  key={`${selectedEpisode.season}:${selectedEpisode.number}:${activeSource.id}`}
                  id="ep-iframe"
                  src={playerUrl}
                  title={`${activeSource.name} · Saison ${selectedEpisode.season} épisode ${selectedEpisode.number}`}
                  className="h-full w-full"
                  allow="autoplay; encrypted-media; fullscreen"
                  allowFullScreen
                  referrerPolicy="origin"
                />
              ) : (
                <div
                  className="flex h-full w-full items-center justify-center px-6 text-center text-sm"
                  style={{ color: 'rgba(255,255,255,0.4)' }}
                >
                  Lecteur vidéo indisponible pour ce média.
                </div>
              )}
            </div>

            <div
              className="flex items-center gap-2 p-3 sm:p-4"
              style={{ borderTop: '1px solid rgba(255,255,255,0.05)' }}
            >
              <button
                type="button"
                aria-label="Épisode précédent"
                disabled={!previousEpisode}
                onClick={() =>
                  previousEpisode && chooseEpisode(previousEpisode)
                }
                className="inline-flex shrink-0 cursor-pointer items-center gap-1.5 rounded-xl px-2.5 py-2 text-xs font-semibold transition-colors duration-200 hover:bg-white/5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500/60 disabled:cursor-not-allowed disabled:opacity-35 disabled:hover:bg-transparent sm:px-3"
                style={{
                  background: 'rgba(255,255,255,0.04)',
                  border: '1px solid rgba(255,255,255,0.06)',
                  color: 'rgba(255,255,255,0.75)',
                }}
              >
                <ChevronLeft className="h-4 w-4" />
                <span className="hidden sm:inline">Précédent</span>
              </button>

              <label className="min-w-0 flex-1">
                <span className="sr-only">Épisode</span>
                <select
                  id="episode-select"
                  value={`${selectedEpisode.season}:${selectedEpisode.number}`}
                  onChange={(event) => handleEpisodeSelect(event.target.value)}
                  className="w-full min-w-0 cursor-pointer rounded-xl px-3 py-2 text-sm font-medium outline-none transition-colors duration-200 focus-visible:ring-2 focus-visible:ring-blue-500/50"
                  style={{
                    background: 'rgba(255,255,255,0.04)',
                    border: '1px solid rgba(255,255,255,0.06)',
                    color: 'rgba(255,255,255,0.85)',
                    colorScheme: 'dark',
                  }}
                >
                  {seasonEpisodes.map((episode) => (
                    <option
                      key={episode.id}
                      value={`${episode.season}:${episode.number}`}
                      style={{ background: '#101016', color: 'rgba(255,255,255,0.85)' }}
                    >
                      Épisode {episode.number} · {episode.title}
                    </option>
                  ))}
                </select>
              </label>

              <button
                type="button"
                aria-label="Épisode suivant"
                disabled={!nextEpisode}
                onClick={() => nextEpisode && chooseEpisode(nextEpisode)}
                className="inline-flex shrink-0 cursor-pointer items-center gap-1.5 rounded-xl px-2.5 py-2 text-xs font-semibold transition-colors duration-200 hover:bg-white/5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500/60 disabled:cursor-not-allowed disabled:opacity-35 disabled:hover:bg-transparent sm:px-3"
                style={{
                  background: 'rgba(255,255,255,0.04)',
                  border: '1px solid rgba(255,255,255,0.06)',
                  color: 'rgba(255,255,255,0.75)',
                }}
              >
                <span className="hidden sm:inline">Suivant</span>
                <ChevronRight className="h-4 w-4" />
              </button>
            </div>
          </div>

          <div
            className="rounded-2xl p-4 sm:p-5"
            style={{
              background: 'rgba(255,255,255,0.03)',
              border: '1px solid rgba(255,255,255,0.06)',
            }}
          >
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="min-w-0">
                <p
                  className="text-[11px] font-mono font-semibold uppercase tracking-wider"
                  style={{ color: '#60A5FA' }}
                >
                  Saison {selectedEpisode.season} · Épisode {padNumber(selectedEpisode.number)}
                </p>
                <h3
                  className="mt-1 text-lg font-bold sm:text-xl"
                  style={{ color: 'rgba(255,255,255,0.95)' }}
                >
                  {selectedEpisode.title}
                </h3>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                {selectedEpisode.duration !== null && (
                  <span
                    className="inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs"
                    style={{
                      background: 'rgba(255,255,255,0.04)',
                      color: 'rgba(255,255,255,0.55)',
                    }}
                  >
                    <Clock className="h-3.5 w-3.5" />
                    {selectedEpisode.duration} min
                  </span>
                )}
                {airDateLabel && (
                  <span
                    className="inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs"
                    style={{
                      background: 'rgba(255,255,255,0.04)',
                      color: 'rgba(255,255,255,0.55)',
                    }}
                  >
                    <CalendarDays className="h-3.5 w-3.5" />
                    {airDateLabel}
                  </span>
                )}
              </div>
            </div>

            {selectedEpisode.synopsis && (
              <p
                className="mt-3 text-sm leading-relaxed"
                style={{ color: 'rgba(255,255,255,0.6)' }}
              >
                {selectedEpisode.synopsis}
              </p>
            )}
          </div>
        </div>
      ) : (
        <div id="episodes-container" className="space-y-3">
          {visibleListEpisodes.length === 0 ? (
            <div
              className="flex items-center justify-center gap-2 rounded-2xl px-4 py-10 text-center text-sm"
              style={{
                background: 'rgba(255,255,255,0.02)',
                border: '1px solid rgba(255,255,255,0.05)',
                color: 'rgba(255,255,255,0.4)',
              }}
            >
              {fluxChecking ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  Vérification des épisodes avec flux disponibles…
                </>
              ) : (
                'Aucun épisode avec flux détecté pour cette saison.'
              )}
            </div>
          ) : (
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {visibleListEpisodes.map((episode) => {
                const isCurrent =
                  selectedEpisode.season === episode.season &&
                  selectedEpisode.number === episode.number;
                const status = fluxOnly
                  ? fluxStatus[fluxKey(episode.season, episode.number)]
                  : undefined;

                return (
                  <button
                    key={episode.id}
                    type="button"
                    onClick={() => chooseEpisode(episode, { switchToPlayer: true })}
                    className="episode-card group flex w-full cursor-pointer gap-3 rounded-xl p-3 text-left transition-all duration-200 hover:-translate-y-0.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500/60 active:scale-[0.99]"
                    style={{
                      background: isCurrent
                        ? 'rgba(59,130,246,0.08)'
                        : 'rgba(255,255,255,0.02)',
                      border: `1px solid ${isCurrent ? 'rgba(96,165,250,0.35)' : 'rgba(255,255,255,0.05)'}`,
                    }}
                  >
                    <div
                      className="relative flex aspect-video w-20 shrink-0 items-center justify-center overflow-hidden rounded-lg sm:w-28"
                      style={{
                        background: 'rgba(255,255,255,0.03)',
                        border: '1px solid rgba(255,255,255,0.05)',
                      }}
                    >
                      {episode.thumb ? (
                        <img
                          src={episode.thumb}
                          alt=""
                          loading="lazy"
                          className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-105"
                        />
                      ) : (
                        <span
                          className="font-mono text-xl font-bold"
                          style={{ color: 'rgba(255,255,255,0.08)' }}
                        >
                          {padNumber(episode.number)}
                        </span>
                      )}
                      <span className="absolute bottom-1 left-1 rounded bg-black/70 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-white/80">
                        E{padNumber(episode.number)}
                      </span>
                    </div>

                    <div className="flex min-w-0 flex-1 flex-col justify-center">
                      <div className="flex items-center gap-2">
                        <span
                          className="shrink-0 font-mono text-xs font-bold"
                          style={{ color: 'rgba(255,255,255,0.3)' }}
                        >
                          E{padNumber(episode.number)}
                        </span>
                        <h4
                          className="truncate text-sm font-semibold leading-none"
                          style={{
                            color: isCurrent
                              ? '#DBEAFE'
                              : 'rgba(255,255,255,0.8)',
                          }}
                        >
                          {episode.title}
                        </h4>
                        {episode.duration !== null && (
                          <span
                            className="ml-auto shrink-0 text-xs"
                            style={{ color: 'rgba(255,255,255,0.3)' }}
                          >
                            {episode.duration}m
                          </span>
                        )}
                      </div>

                      {episode.synopsis && (
                        <p
                          className="mt-1.5 line-clamp-1 text-xs leading-relaxed"
                          style={{ color: 'rgba(255,255,255,0.38)' }}
                        >
                          {episode.synopsis}
                        </p>
                      )}

                      {status === 'ok' && (
                        <span
                          className="mt-1.5 inline-flex items-center gap-1.5 text-xs font-medium"
                          style={{ color: '#3fdf7f' }}
                        >
                          <span
                            className="h-1.5 w-1.5 rounded-full"
                            style={{ background: '#3fdf7f' }}
                          />
                          vsembed.ru · vidsrcme.ru : flux OK
                        </span>
                      )}
                      {status === 'fail' && (
                        <span
                          className="mt-1.5 inline-flex items-center gap-1.5 text-xs"
                          style={{ color: 'rgba(255,255,255,0.3)' }}
                        >
                          aucun flux vidsrc · 2embed non vérifié
                        </span>
                      )}
                    </div>
                  </button>
                );
              })}
            </div>
          )}

          {fluxChecking && visibleListEpisodes.length > 0 && (
            <div
              className="flex items-center justify-center gap-2 pt-1 text-xs"
              style={{ color: 'rgba(255,255,255,0.35)' }}
            >
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
              Vérification des flux en cours…
            </div>
          )}
        </div>
      )}
    </section>
  );
}
