import { Hono } from 'hono';
import { zValidator } from '@hono/zod-validator';
import { z } from 'zod';
import { getNeonDb as getNeonDbSingleton, getTursoClient } from '../db/singleton';
import { medias, episodes, liens } from '../db/turso/schema';
import { medias as neonMedias } from '../db/neon/schema';
import { eq, desc, asc, and, or, like, gte, lte, sql, ne, inArray, isNotNull, notLike } from 'drizzle-orm';
import { memoryGet, memoryPut, runInBackground } from '../lib/cache';
import { dedupeEpisodes } from '../lib/dedupe-episodes';

type Bindings = {
    KV: KVNamespace;
    HYPERDRIVE: Hyperdrive;
    NEON_DATABASE_URL: string;
    TURSO_DATABASE_URL: string;
    TURSO_AUTH_TOKEN: string;
    INTERNAL_API_KEY: string;
};

const mediaRoutes = new Hono<{ Bindings: Bindings }>();

const mapType = (t: string) => t;

const getVar = (c: any, key: string) => {
    const val = c.env?.[key] || (process.env as any)[key];
    if (!val && c.env?.ENVIRONMENT === 'production') {
        throw new Error(`Missing required environment variable: ${key}`);
    }
    return val;
};

const getTursoDb = (c: any) => {
    const url = getVar(c, 'TURSO_DATABASE_URL');
    const token = getVar(c, 'TURSO_AUTH_TOKEN');
    return getTursoClient(url, token);
};

const getNeonWriteDb = (c: any) => {
    return getNeonDbSingleton(getVar(c, 'NEON_DATABASE_URL'), c.env?.HYPERDRIVE);
};

// ========== GET /api/media/trending ==========
type TrendGroup = {
    type: string;
    limit: number;
    sources: string[];
    deniedPosterHosts: string[];
};

// Une image n'est retenue que si elle vient de la source native du type.
// Les faux matches cross-sources sont exclus : les 343 webtoons indexes par
// ComicVine pointent vers des comics occidentaux (souvent le generique
// wwww.jpg), et Gutenberg n'expose pas de couverture reelle.
const TREND_GROUPS: TrendGroup[] = [
    { type: 'film', limit: 4, sources: ['tmdb'], deniedPosterHosts: [] },
    { type: 'serie', limit: 4, sources: ['tmdb'], deniedPosterHosts: [] },
    { type: 'anime', limit: 3, sources: ['anilist', 'tmdb'], deniedPosterHosts: [] },
    { type: 'jeu', limit: 3, sources: ['igdb'], deniedPosterHosts: [] },
    { type: 'webtoon', limit: 2, sources: ['mangadex'], deniedPosterHosts: ['comicvine'] },
    { type: 'comic', limit: 2, sources: ['comicvine'], deniedPosterHosts: [] },
    { type: 'book', limit: 2, sources: ['noslivres', 'openlibrary', 'google-books'], deniedPosterHosts: ['gutenberg'] },
    { type: 'novel', limit: 1, sources: ['royalroad'], deniedPosterHosts: [] },
];

// v2 : la valeur cachee est desormais un objet { type: TrendItem[] } et non un
// tableau plat. Sans ce bump, un ancien v1 lu par le nouveau code donnerait
// pool[type] === undefined et une page d'accueil vide pendant tout le TTL.
const TREND_CACHE_KEY = 'trending:pool:v2';
const TREND_CACHE_TTL = 21600;
const TREND_MEMORY_TTL = 300;
const TREND_POOL_FACTOR = 8;

// Projection explicite : le carousel ne lit que ces 7 champs sur chaque carte.
// Un SELECT * coute ~1,4 Ko par ligne (synopsis, backdrop, trailer, studios,
// 6 ids externes, 4 timestamps) ; des que le pool complet est cache au lieu du
// seul sous-ensemble affiche, la projection fait tomber le payload stocke de
// 211 Ko a 43 Ko et la reponse servie de 26 Ko a 5 Ko.
const TREND_FIELDS = {
    id: neonMedias.id,
    slug: neonMedias.slug,
    title: neonMedias.title,
    type: neonMedias.type,
    year: neonMedias.year,
    posterUrl: neonMedias.posterUrl,
    rating: neonMedias.rating
} as const;

type TrendItem = {
    id: string;
    slug: string;
    title: string;
    type: string;
    year: number | null;
    posterUrl: string | null;
    rating: string | null;
};

type TrendPool = Record<string, TrendItem[]>;

function isTrendPool(value: unknown): value is TrendPool {
    return !!value && typeof value === 'object' && !Array.isArray(value) && Object.keys(value).length > 0;
}

function shuffleTake<T>(items: T[], size: number): T[] {
    const pool = items.slice();
    for (let i = pool.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        const tmp = pool[i];
        pool[i] = pool[j];
        pool[j] = tmp;
    }
    return pool.slice(0, size);
}

// Le pool est partage et mis en cache ; c'est ce sous-ensemble, tire a chaque
// requete, qui rend la selection reellement differente d'un visiteur a l'autre.
// Cacher directement les 21 items figeait le choix pour tout le monde.
function pickTrending(pool: TrendPool): TrendItem[] {
    return TREND_GROUPS.flatMap(({ type, limit }) => shuffleTake(pool[type] ?? [], limit));
}

mediaRoutes.get('/trending', async (c) => {
    try {
        // s-maxage=0 : le sous-ensemble est tire a chaque requete, donc la
        // reponse ne peut pas etre servie par le edge Cloudflare, sinon tous
        // les visiteurs recevraient la meme selection. max-age=60 laisse le
        // navigateur reutiliser sa copie et evite de rappeler l'API en boucle.
        c.header('Cache-Control', 'public, max-age=60, s-maxage=0');

        const memPool = memoryGet<TrendPool>(TREND_CACHE_KEY);
        if (isTrendPool(memPool)) {
            const trending = pickTrending(memPool);
            return c.json({ success: true, data: trending, count: trending.length, source: 'memory' });
        }

        let cached: unknown = null;
        try {
            cached = await c.env.KV.get(TREND_CACHE_KEY, 'json');
        } catch (kvError: any) {
            console.warn(' trending: lecture KV impossible, fallback Neon:', kvError.message);
        }
        if (isTrendPool(cached)) {
            memoryPut(TREND_CACHE_KEY, cached, TREND_MEMORY_TTL);
            const trending = pickTrending(cached);
            return c.json({ success: true, data: trending, count: trending.length, source: 'neon-kv' });
        }

        const db = getNeonWriteDb(c);
        // Pool borne par type, ordonne par updated_at pour s'appuyer sur
        // idx_medias_type_updated plutot que de trier tout le sous-ensemble.
        const pool: TrendPool = {};
        await Promise.all(
            TREND_GROUPS.map(async ({ type, limit, sources, deniedPosterHosts }) => {
                const rows = await db
                    .select(TREND_FIELDS)
                    .from(neonMedias)
                    .where(and(
                        eq(neonMedias.type, type),
                        inArray(neonMedias.metadataSource, sources),
                        isNotNull(neonMedias.posterUrl),
                        sql`length(btrim(${neonMedias.posterUrl})) > 0`,
                        ...deniedPosterHosts.map((host) => notLike(neonMedias.posterUrl, `%${host}%`))
                    ))
                    .orderBy(desc(neonMedias.updatedAt))
                    .limit(limit * TREND_POOL_FACTOR);
                pool[type] = rows as TrendItem[];
            })
        );

        memoryPut(TREND_CACHE_KEY, pool, TREND_MEMORY_TTL);
        try {
            runInBackground(c, c.env.KV.put(TREND_CACHE_KEY, JSON.stringify(pool), { expirationTtl: TREND_CACHE_TTL }));
        } catch (kvError: any) {
            console.warn(' trending: ecriture KV impossible:', kvError.message);
        }

        const trending = pickTrending(pool);
        return c.json({ success: true, data: trending, count: trending.length, source: 'neon' });
    } catch (error: any) {
        console.error('Erreur trending:', error.message);
        return c.json({ success: false, error: 'Erreur lors de la recuperation des tendances' }, 500);
    }
});

// ========== GET /api/media/all (tous les medias pour sitemap) ==========
mediaRoutes.get('/all', async (c) => {
    const CACHE_TTL = 86400;
    const MEMORY_TTL = 3600;

    try {
        c.header('Cache-Control', 'public, max-age=3600, stale-while-revalidate=86400');

        const memCached = memoryGet<any[]>('sitemap:all');
        if (memCached && Array.isArray(memCached)) {
            return c.json({ success: true, data: memCached, source: 'memory' });
        }

        const cached = await c.env.KV.get('sitemap:all', 'json');
        if (cached && Array.isArray(cached)) {
            memoryPut('sitemap:all', cached, MEMORY_TTL);
            return c.json({ success: true, data: cached, source: 'kv' });
        }

        const db = getTursoDb(c);
        const results = await db.select()
            .from(medias)
            .orderBy(desc(medias.rating), desc(medias.createdAt))
            .limit(200);

        memoryPut('sitemap:all', results, MEMORY_TTL);
        runInBackground(c, c.env.KV.put('sitemap:all', JSON.stringify(results), { expirationTtl: CACHE_TTL }));
        return c.json({ success: true, data: results, source: 'turso' });
    } catch (error: any) {
        console.error('Erreur all media:', error.message);
        return c.json({ success: false, error: 'Erreur lors de la récupération des médias' }, 500);
    }
});

// ========== GET /api/media (Listing par type + filtres) ==========
const listMediaSchema = z.object({
    type: z.enum(['film', 'serie', 'anime', 'drama', 'jeu', 'webtoon', 'comic', 'book', 'novel']),
    sort: z.enum(['created_at', 'title', 'rating', 'year']).optional().default('created_at'),
    order: z.enum(['asc', 'desc']).optional().default('desc'),
    limit: z.coerce.number().int().min(1).max(200).optional().default(20),
    offset: z.coerce.number().int().min(0).optional().default(0),
    genre: z.string().optional(),
    yearMin: z.coerce.number().int().min(1900).max(2100).optional(),
    yearMax: z.coerce.number().int().min(1900).max(2100).optional(),
    ratingMin: z.coerce.number().min(0).max(10).optional(),
});

const SORT_COLUMNS: Record<string, any> = {
    created_at: medias.createdAt,
    title: medias.title,
    rating: medias.rating,
    year: medias.year,
};

mediaRoutes.get('/', zValidator('query', listMediaSchema as any), async (c) => {
    const { type, sort, order, limit, offset, genre, yearMin, yearMax, ratingMin } = c.req.valid('query' as any);
    try {
        const db = getTursoDb(c);
        const mediaType = mapType(type);
        const orderFn = order === 'asc' ? asc : desc;
        const orderByColumn = orderFn(SORT_COLUMNS[sort]);

        const conditions: any[] = [eq(medias.type, mediaType)];
        if (genre) {
          const terms = genre.split(',').map((g: string) => g.trim()).filter(Boolean);
          if (terms.length === 1) {
            conditions.push(like(medias.genres, `%${terms[0]}%`));
          } else if (terms.length > 1) {
            conditions.push(or(...terms.map((g: string) => like(medias.genres, `%${g}%`))));
          }
        }
        if (yearMin) conditions.push(gte(medias.year, yearMin));
        if (yearMax) conditions.push(lte(medias.year, yearMax));
        if (ratingMin) conditions.push(gte(sql`cast(${medias.rating} as real)`, ratingMin));
        const where = and(...conditions);

        const [{ total }] = await db.select({ total: sql<number>`count(*)` })
            .from(medias)
            .where(where);
        const results = await db.select()
            .from(medias)
            .where(where)
            .orderBy(orderByColumn)
            .limit(limit)
            .offset(offset);
        c.header('Cache-Control', 'public, max-age=60, stale-while-revalidate=300');
        return c.json({ success: true, data: results, total, limit, offset, sort, order, source: 'turso' });
    } catch (error: any) {
        console.error(`Erreur listing ${type}:`, error.message);
        return c.json({ success: false, error: 'Erreur lors du chargement des médias' }, 500);
    }
});

const GENRE_MAP: Record<string, string[]> = {
  action: ['Action', 'Action & Adventure'],
  aventure: ['Aventure', 'Adventure'],
  comedie: ['Comédie', 'Comedy'],
  drame: ['Drame', 'Drama'],
  fantastique: ['Fantastique', 'Fantasy'],
  horreur: ['Horreur', 'Horror'],
  mystere: ['Mystère', 'Mystery'],
  romance: ['Romance'],
  'science-fiction': ['Science-Fiction', 'Sci-Fi'],
  thriller: ['Thriller'],
  animation: ['Animation'],
  documentaire: ['Documentaire'],
  crime: ['Crime'],
  famille: ['Familial', 'Family', 'Famille'],
  western: ['Western'],
  rpg: ['RPG'],
  'arts-martiaux': ['Arts Martiaux'],
};

// ========== GET /api/media/genre-counts ==========
mediaRoutes.get('/genre-counts', async (c) => {
  try {
    const db = getTursoDb(c);
    const rows = await db.select({ type: medias.type, genres: medias.genres })
      .from(medias)
      .where(sql`${medias.genres} IS NOT NULL`);

    const counts: Record<string, Record<string, number>> = {};
    for (const slug of Object.keys(GENRE_MAP)) {
      counts[slug] = { total: 0 };
    }

    for (const row of rows) {
      if (!row.genres) continue;
      let genreList: string[];
      try { genreList = JSON.parse(row.genres); }
      catch { continue; }
      if (!Array.isArray(genreList)) continue;

      for (const [slug, variants] of Object.entries(GENRE_MAP)) {
        if (genreList.some(g => variants.some(v => g.toLowerCase() === v.toLowerCase()))) {
          counts[slug].total++;
        }
      }
    }

    c.header('Cache-Control', 'public, max-age=300');
    return c.json({ success: true, data: counts });
  } catch (error: any) {
    console.error('Erreur genre-counts:', error.message);
    return c.json({ success: false, data: {} });
  }
});

// ========== GET /api/media/:type/:slug/similar ==========
mediaRoutes.get('/:type/:slug/similar', async (c) => {
    const { type, slug } = c.req.param();
    try {
        const db = getTursoDb(c);
        const mediaType = mapType(type);
        let [current] = await db.select()
            .from(medias)
            .where(and(eq(medias.type, mediaType), eq(medias.slug, slug)))
            .limit(1);
        if (!current) {
            const normalized = normalizeSlug(slug);
            if (normalized !== slug) {
                [current] = await db.select()
                    .from(medias)
                    .where(and(eq(medias.type, mediaType), eq(medias.slug, normalized)))
                    .limit(1);
            }
            if (!current && !slug.endsWith('-')) {
                [current] = await db.select()
                    .from(medias)
                    .where(and(eq(medias.type, mediaType), eq(medias.slug, slug + '-')))
                    .limit(1);
            }
            if (!current) return c.json({ success: false, error: 'Média non trouvé' }, 404);
        }

        const genreList: string[] = (() => {
            try { return JSON.parse(current.genres || '[]'); }
            catch { return (current.genres || '').split(',').map((g: string) => g.trim().replace(/^\["|"\]/g, '').replace(/^"|"$/g, '')).filter(Boolean); }
        })();

        let results: typeof medias.$inferSelect[] = [];
        if (genreList.length > 0) {
            const genreConditions = genreList.map((g: string) => like(medias.genres, `%${g}%`));
            results = await db.select()
                .from(medias)
                .where(and(
                    eq(medias.type, mediaType),
                    ne(medias.id, current.id),
                    or(...genreConditions),
                ))
                .orderBy(desc(medias.rating), desc(medias.createdAt))
                .limit(6);
        }

        if (results.length < 6) {
            const existingIds = [current.id, ...results.map(r => r.id)];
            const fallback = await db.select()
                .from(medias)
                .where(and(
                    eq(medias.type, mediaType),
                    ...existingIds.map((id: string) => ne(medias.id, id)),
                ))
                .orderBy(desc(medias.rating), desc(medias.createdAt))
                .limit(6 - results.length);
            results = [...results, ...fallback];
        }

        c.header('Cache-Control', 'public, max-age=300');
        return c.json({ success: true, data: results, source: 'turso' });
    } catch (error: any) {
        console.error('Erreur similaires:', error.message);
        return c.json({ success: false, error: 'Erreur lors de la récupération des médias similaires' }, 500);
    }
});

function normalizeSlug(s: string): string {
    return s.slice(0, 100).replace(/-+$/, '');
}

// ========== GET /api/media/:type/:slug ==========
mediaRoutes.get('/:type/:slug', async (c) => {
    const { type, slug } = c.req.param();
    try {
        const db = getTursoDb(c);
        const mediaType = mapType(type);
        let result = await db.select()
            .from(medias)
            .where(and(eq(medias.type, mediaType), eq(medias.slug, slug)))
            .limit(1);
        if (result.length === 0) {
            const normalized = normalizeSlug(slug);
            if (normalized !== slug) {
                result = await db.select()
                    .from(medias)
                    .where(and(eq(medias.type, mediaType), eq(medias.slug, normalized)))
                    .limit(1);
            }
            if (result.length === 0 && !slug.endsWith('-')) {
                result = await db.select()
                    .from(medias)
                    .where(and(eq(medias.type, mediaType), eq(medias.slug, slug + '-')))
                    .limit(1);
            }
            if (result.length === 0) {
                const numericId = parseInt(slug, 10);
                if (!isNaN(numericId)) {
                    result = await db.select()
                        .from(medias)
                        .where(and(eq(medias.type, mediaType), eq(medias.tmdbId, numericId)))
                        .limit(1);
                }
            }
            if (result.length === 0) {
                return c.json({ success: false, error: 'Média non trouvé' }, 404);
            }
        }
        const media = result[0];
        const hasEpisodes = type === 'serie' || type === 'anime';
        const [mediaEpisodes, mediaLiens, similar] = await Promise.all([
            hasEpisodes
                ? db.select()
                    .from(episodes)
                    .where(eq(episodes.mediaId, media.id))
                    .orderBy(episodes.seasonNumber, episodes.episodeNumber)
                : Promise.resolve([] as (typeof episodes.$inferSelect)[]),
            db.select()
                .from(liens)
                .where(eq(liens.mediaId, media.id)),
            db.select()
                .from(medias)
                .where(and(
                    eq(medias.type, media.type),
                    ne(medias.id, media.id),
                ))
                .orderBy(desc(medias.rating), desc(medias.createdAt))
                .limit(6),
        ]);
        c.header('Cache-Control', 'public, max-age=60');
        return c.json({
            success: true,
            data: { ...media, episodes: dedupeEpisodes(mediaEpisodes, mediaLiens), links: mediaLiens, similar },
            source: 'turso'
        });
    } catch (error: any) {
        console.error('Erreur récupération média:', error.message);
        return c.json({ success: false, error: 'Erreur serveur' }, 500);
    }
});

// ========== POST /api/media ==========
const createMediaSchema = z.object({
    title: z.string().min(1).max(500),
    type: z.enum(['film', 'serie', 'anime', 'drama', 'jeu', 'webtoon', 'comic', 'book', 'novel']),
    year: z.number().int().min(1900).max(2100),
    synopsis: z.string().optional(),
    posterUrl: z.string().url().optional(),
    rating: z.number().min(0).max(10).optional(),
    tmdbId: z.number().optional(),
});

mediaRoutes.post('/', async (c, next) => {
    const apiKey = c.req.header('X-Internal-API-Key');
    const secretKey = getVar(c, 'INTERNAL_API_KEY');
    if (!apiKey || apiKey !== secretKey) {
        return c.json({ error: 'Unauthorized (Internal API Key required)' }, 401);
    }
    return next();
}, zValidator('json', createMediaSchema as any), async (c) => {
    const data = c.req.valid('json' as any);
    try {
        const db = getNeonWriteDb(c);
        const baseSlug = data.title
            .toLowerCase()
            .normalize('NFD').replace(/[\u0300-\u036f]/g, '')
            .trim()
            .replace(/\s+/g, '-')
            .replace(/[^\w-]+/g, '')
            .replace(/--+/g, '-');
        const slug = `${baseSlug}-${data.year || new Date().getFullYear()}`.slice(0, 100);

        const result = await db.insert(neonMedias).values({
            ...data,
            slug,
            rating: data.rating?.toString() || "0"
        } as any).returning();

        return c.json({
            success: true,
            message: 'Média créé avec succès',
            data: result[0],
            source: 'neon'
        }, 201);
    } catch (error: any) {
        console.error('Erreur création média:', error.message);
        return c.json({ success: false, error: 'Erreur lors de la création du média' }, 500);
    }
});

// ========== GET /api/media/stats ==========
// Compteurs par type pour l'accueil. Un seul GROUP BY (les medias sont lus sur
// Turso comme le reste du catalogue), et un cache KV long : le free est a
// 100 000 lectures/jour, donc la reponse est aussi mise en cache edge via
// s-maxage pour que le KV ne soit lu qu'une fois par fenetre et non une fois
// par affichage de page.
const STATS_KV_KEY = 'media:stats:v1';
const STATS_TTL_S = 7 * 24 * 60 * 60; // 7 jours

const STATS_TYPES = ['film', 'serie', 'anime', 'drama', 'jeu', 'book', 'novel', 'comic', 'webtoon'] as const;

// Les compteurs changent une fois par semaine : on laisse le cache edge servir
// 1 jour. C'est ce qui evite d'epuiser les 100 000 lectures KV/jour du free,
// chaque affichage de page passant par l'edge au lieu de toucher le KV.
const withEdgeCache = <T>(c: any, body: T) => {
    c.header('Cache-Control', 'public, max-age=300, s-maxage=86400, stale-while-revalidate=604800');
    return c.json(body);
};

mediaRoutes.get('/stats', async (c) => {
    try {
        const memCached = memoryGet<any>(STATS_KV_KEY);
        if (memCached && typeof memCached === 'object' && typeof memCached.total === 'number') {
            return withEdgeCache(c, memCached);
        }

        const cached = await c.env.KV.get(STATS_KV_KEY, 'json');
        if (cached && typeof cached === 'object' && typeof (cached as any).total === 'number') {
            memoryPut(STATS_KV_KEY, cached, 3600);
            return withEdgeCache(c, cached);
        }

        const db = getTursoDb(c);
        const rows = await db
            .select({ type: medias.type, count: sql<number>`count(*)` })
            .from(medias)
            .groupBy(medias.type);

        const byType: Record<string, number> = {};
        for (const t of STATS_TYPES) byType[t] = 0;
        let total = 0;
        for (const r of rows) {
            const n = Number(r.count) || 0;
            byType[r.type] = (byType[r.type] || 0) + n;
            total += n;
        }

        const payload = { success: true, total, byType, types: STATS_TYPES.length, computedAt: new Date().toISOString() };
        memoryPut(STATS_KV_KEY, payload, 3600);
        runInBackground(c, c.env.KV.put(STATS_KV_KEY, JSON.stringify(payload), { expirationTtl: STATS_TTL_S }));
        return withEdgeCache(c, payload);
    } catch (error: any) {
        console.error('Erreur media stats:', error?.message);
        return c.json({ success: false, error: 'Erreur lors du calcul des statistiques' }, 500);
    }
});

export default mediaRoutes;
