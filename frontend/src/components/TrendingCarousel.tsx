import { useMemo, useRef, useState } from 'react';
import { MediaCard } from './MediaCard';
import type { Media } from '@/lib/api';
import { useT } from '@/lib/translate-init';

const TYPE_ORDER = ['film', 'serie', 'anime', 'drama', 'jeu', 'webtoon', 'comic', 'book', 'novel'] as const;

function hashString(value: string): number {
  let hash = 2166136261;
  for (let i = 0; i < value.length; i += 1) {
    hash ^= value.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

function createRandom(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function shuffle<T>(items: T[], seedSource: string): T[] {
  const random = createRandom(hashString(seedSource));
  const out = items.slice();
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    const tmp = out[i];
    out[i] = out[j];
    out[j] = tmp;
  }
  return out;
}

function interleave(items: Media[]): Media[] {
  const buckets = new Map<string, Media[]>();
  for (const t of TYPE_ORDER) buckets.set(t, []);
  for (const m of items) {
    const b = buckets.get(m.type);
    if (b) b.push(m);
  }
  const result: Media[] = [];
  let done = false;
  while (!done) {
    done = true;
    for (const t of TYPE_ORDER) {
      const b = buckets.get(t)!;
      if (b.length) {
        result.push(b.shift()!);
        if (b.length) done = false;
      }
    }
  }
  return result;
}

export function TrendingCarousel({ items }: { items: Media[] }) {
  // Memos pour que le melange ne soit pas recalcule sur les renders de
  // pause/drag, qui rejoueraient la liste pendant l'interaction.
  const ordered = useMemo(
    () => interleave(shuffle(items, items.map((item) => item.id).join('|'))),
    [items],
  );
  const doubled = useMemo(() => [...ordered, ...ordered], [ordered]);
  const containerRef = useRef<HTMLDivElement>(null);
  const [paused, setPaused] = useState(false);
  const reco = useT('Recommandations');
  const isDraggingRef = useRef(false);
  const dragStartX = useRef(0);
  const dragScrollX = useRef(0);

  const onPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0 || !containerRef.current) return;
    isDraggingRef.current = true;
    setPaused(true);
    dragStartX.current = e.clientX;
    dragScrollX.current = containerRef.current.scrollLeft;
    e.currentTarget.setPointerCapture(e.pointerId);
  };

  const onPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!isDraggingRef.current || !containerRef.current) return;
    const dx = e.clientX - dragStartX.current;
    containerRef.current.scrollLeft = dragScrollX.current - dx;
  };

  const onPointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    isDraggingRef.current = false;
    setPaused(false);
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }
  };

  const onPointerEnter = () => {
    setPaused(true);
  };

  const onPointerLeave = () => {
    if (!isDraggingRef.current) setPaused(false);
  };

  return (
    <section aria-labelledby="trending-heading" className="py-4 sm:py-5 lg:py-6 overflow-hidden" style={{ maskImage: 'linear-gradient(to right, transparent 0, black 4%, black 96%, transparent 100%)', WebkitMaskImage: 'linear-gradient(to right, transparent 0, black 4%, black 96%, transparent 100%)' }}>
      <div className="max-w-7xl mx-auto px-4 sm:px-6 mb-2">
        <h2 id="trending-heading" className="text-[16px] md:text-[18px] font-display font-bold text-foreground tracking-tight">
          {reco}
        </h2>
      </div>

      <div
        ref={containerRef}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerUp}
        onPointerEnter={onPointerEnter}
        onPointerLeave={onPointerLeave}
        className="trending-track flex gap-4 select-none"
        style={{
          padding: '0.75rem 0.25rem 1rem',
          animationPlayState: paused ? 'paused' : 'running',
        } as React.CSSProperties}
      >
        {doubled.map((m, i) => (
          <div key={`${m.id}-${i < ordered.length ? 0 : 1}`}>
            <MediaCard media={m} size="large" isLcp={i === 0} />
          </div>
        ))}
      </div>

      <style>
        {`
          .trending-track {
            width: max-content;
            animation: trending-scroll 60s linear infinite;
            cursor: grab;
          }
          .trending-track:active {
            cursor: grabbing;
          }
          @keyframes trending-scroll {
            0% { transform: translateX(-50%); }
            100% { transform: translateX(0); }
          }
        `}
      </style>
    </section>
  );
}
