import { Hono } from 'hono';
import { adminMiddleware } from '../middleware/admin';
import { getSupabaseHttpClient } from '../db/singleton';
import { createClient } from '@libsql/client';

type Bindings = {
    SUPABASE_URL: string;
    SUPABASE_ANON_KEY: string;
    NEON_DATABASE_URL: string;
    TURSO_DATABASE_URL: string;
    TURSO_AUTH_TOKEN: string;
    INTERNAL_API_KEY: string;
};

type Variables = {
    user: { id: string; name: string; email: string };
    session: { userId: string };
};

type JsonObject = Record<string, unknown>;

type MediaCreateBody = {
    id?: string;
    type?: string;
    title?: string;
    slug?: string;
    synopsis?: string | null;
    year?: number | null;
    poster_url?: string | null;
    backdrop_url?: string | null;
    rating?: number | null;
    status?: string | null;
    genres?: string | null;
};

function getTursoClient(c: any): { client: import('@libsql/client').Client; url: string } | null {
  const tursoUrl = c.env?.TURSO_DATABASE_URL || process.env.TURSO_DATABASE_URL || '';
  const tursoToken = c.env?.TURSO_AUTH_TOKEN || process.env.TURSO_AUTH_TOKEN || '';
  if (!tursoUrl) return null;
  return { client: createClient({ url: tursoUrl, authToken: tursoToken }), url: tursoUrl };
}

const adminRoutes = new Hono<{ Bindings: Bindings; Variables: Variables }>();

adminRoutes.use('*', adminMiddleware);

adminRoutes.get('/check', (c) => {
    return c.json({ admin: true });
});

adminRoutes.get('/stats', async (c) => {
    try {
        const supabaseUrl = c.env?.SUPABASE_URL || process.env.SUPABASE_URL || '';
        const supabaseKey = c.env?.SUPABASE_ANON_KEY || process.env.SUPABASE_ANON_KEY || '';

        let mediaCount = 0;
        let episodeCount = 0;
        let lienCount = 0;
        let pendingJobs = 0;

        const db = getTursoClient(c);
        if (db) {
            const rs = await db.client.execute(`
                SELECT (SELECT COUNT(*) FROM medias) as medias,
                       (SELECT COUNT(*) FROM episodes) as episodes,
                       (SELECT COUNT(*) FROM liens) as liens
            `);
            const row = rs.rows[0] as any;
            mediaCount = Number(row?.medias || 0);
            episodeCount = Number(row?.episodes || 0);
            lienCount = Number(row?.liens || 0);
            db.client.close();
        }

        if (supabaseUrl && supabaseKey) {
            const supabase = getSupabaseHttpClient(supabaseUrl, supabaseKey);
            const { count, error } = await supabase
                .from('scraping_jobs')
                .select('*', { count: 'exact', head: true })
                .eq('status', 'pending');
            if (!error) pendingJobs = count || 0;
        }

        return c.json({ medias: mediaCount, episodes: episodeCount, liens: lienCount, pendingJobs });
    } catch (err) {
        console.error('[admin/stats]', err);
        return c.json({ error: 'Stats fetch failed' }, 500);
    }
});

adminRoutes.get('/recent', async (c) => {
    try {
        const db = getTursoClient(c);
        if (!db) return c.json([]);
        const rs = await db.client.execute(`
            SELECT id, title, type, poster_url AS image, created_at * 1000 AS created_at
            FROM medias
            ORDER BY created_at DESC
            LIMIT 10
        `);
        db.client.close();
        return c.json(rs.rows);
    } catch (err) {
        console.error('[admin/recent]', err);
        return c.json([]);
    }
});

adminRoutes.get('/by-type', async (c) => {
    try {
        const db = getTursoClient(c);
        if (!db) return c.json([]);
        const rs = await db.client.execute(`
            SELECT type, COUNT(*) as count
            FROM medias
            GROUP BY type
            ORDER BY count DESC
        `);
        db.client.close();
        return c.json(rs.rows);
    } catch (err) {
        console.error('[admin/by-type]', err);
        return c.json([]);
    }
});

// ========== MEDIAS CRUD ==========

adminRoutes.put('/medias/:id', async (c) => {
    try {
        const adminUser = c.get('user');
        const db = getTursoClient(c);
        if (!db) return c.json({ error: 'No DB' }, 500);
        const id = c.req.param('id');
        const body = await c.req.json<JsonObject>();
        console.log('[admin-audit]', JSON.stringify({ action: 'update-media', mediaId: id, fields: Object.keys(body), userId: adminUser?.id, userEmail: adminUser?.email, timestamp: new Date().toISOString() }));

        const setClauses: string[] = [];
        const values: any[] = [];

        const allowed = ['title', 'original_title', 'slug', 'synopsis', 'year', 'author',
            'poster_url', 'backdrop_url', 'rating', 'status', 'type', 'genres',
            'trailer_url', 'tagline', 'studios', 'episode_count', 'active_links_count'];

        for (const key of allowed) {
            if (body[key] !== undefined) {
                setClauses.push(`${key} = ?`);
                values.push(body[key]);
            }
        }

        if (setClauses.length === 0) {
            db.client.close();
            return c.json({ error: 'No fields to update' }, 400);
        }

        setClauses.push('updated_at = ?');
        values.push(Math.floor(Date.now() / 1000));
        values.push(id);

        await db.client.execute({
            sql: `UPDATE medias SET ${setClauses.join(', ')} WHERE id = ?`,
            args: values,
        });
        db.client.close();
        return c.json({ success: true });
    } catch (err) {
        console.error('[admin/medias/put]', err);
        return c.json({ error: 'Update failed' }, 500);
    }
});

adminRoutes.post('/medias', async (c) => {
    try {
        const adminUser = c.get('user');
        const db = getTursoClient(c);
        if (!db) return c.json({ error: 'No DB' }, 500);
        const body = await c.req.json<MediaCreateBody>();
        console.log('[admin-audit]', JSON.stringify({ action: 'create-media', mediaId: body.id, title: body.title, userId: adminUser?.id, userEmail: adminUser?.email, timestamp: new Date().toISOString() }));
        if (!body.id || !body.title || !body.type) {
            return c.json({ error: 'id, title, type required' }, 400);
        }

        const now = Math.floor(Date.now() / 1000);
        await db.client.execute({
            sql: `INSERT INTO medias (id, type, title, slug, synopsis, year, poster_url, backdrop_url,
                  rating, status, genres, created_at, updated_at)
                  VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
            args: [
                body.id, body.type, body.title, (body.slug || body.title.toLowerCase().replace(/[^a-z0-9]+/g, '-')).slice(0, 100),
                body.synopsis || null, body.year || null, body.poster_url || null, body.backdrop_url || null,
                body.rating || null, body.status || 'unknown', body.genres || null, now, now,
            ],
        });
        db.client.close();
        return c.json({ success: true, id: body.id });
    } catch (err) {
        console.error('[admin/medias/post]', err);
        return c.json({ error: 'Create failed' }, 500);
    }
});

adminRoutes.delete('/medias/:id', async (c) => {
    try {
        const adminUser = c.get('user');
        const db = getTursoClient(c);
        if (!db) return c.json({ error: 'No DB' }, 500);
        const id = c.req.param('id');
        console.log('[admin-audit]', JSON.stringify({ action: 'delete-media', mediaId: id, userId: adminUser?.id, userEmail: adminUser?.email, timestamp: new Date().toISOString() }));
        await db.client.execute({ sql: 'DELETE FROM medias WHERE id = ?', args: [id] });
        db.client.close();
        return c.json({ success: true });
    } catch (err) {
        console.error('[admin/medias/delete]', err);
        return c.json({ error: 'Delete failed' }, 500);
    }
});

// ========== EPISODES CRUD ==========

adminRoutes.put('/episodes/:id', async (c) => {
    try {
        const adminUser = c.get('user');
        const db = getTursoClient(c);
        if (!db) return c.json({ error: 'No DB' }, 500);
        const id = c.req.param('id');
        const body = await c.req.json<JsonObject>();
        console.log('[admin-audit]', JSON.stringify({ action: 'update-episode', episodeId: id, fields: Object.keys(body), userId: adminUser?.id, userEmail: adminUser?.email, timestamp: new Date().toISOString() }));

        const setClauses: string[] = [];
        const values: any[] = [];
        const allowed = ['media_id', 'season_number', 'episode_number', 'title', 'synopsis', 'air_date', 'thumbnail_url', 'duration'];

        for (const key of allowed) {
            if (body[key] !== undefined) {
                setClauses.push(`${key} = ?`);
                values.push(body[key]);
            }
        }

        if (setClauses.length === 0) {
            db.client.close();
            return c.json({ error: 'No fields to update' }, 400);
        }

        values.push(id);
        await db.client.execute({
            sql: `UPDATE episodes SET ${setClauses.join(', ')} WHERE id = ?`,
            args: values,
        });
        db.client.close();
        return c.json({ success: true });
    } catch (err) {
        console.error('[admin/episodes/put]', err);
        return c.json({ error: 'Update failed' }, 500);
    }
});

adminRoutes.delete('/episodes/:id', async (c) => {
    try {
        const adminUser = c.get('user');
        const db = getTursoClient(c);
        if (!db) return c.json({ error: 'No DB' }, 500);
        const id = c.req.param('id');
        console.log('[admin-audit]', JSON.stringify({ action: 'delete-episode', episodeId: id, userId: adminUser?.id, userEmail: adminUser?.email, timestamp: new Date().toISOString() }));
        await db.client.execute({ sql: 'DELETE FROM episodes WHERE id = ?', args: [id] });
        db.client.close();
        return c.json({ success: true });
    } catch (err) {
        console.error('[admin/episodes/delete]', err);
        return c.json({ error: 'Delete failed' }, 500);
    }
});

// ========== LIENS CRUD ==========

adminRoutes.put('/liens/:id', async (c) => {
    try {
        const adminUser = c.get('user');
        const db = getTursoClient(c);
        if (!db) return c.json({ error: 'No DB' }, 500);
        const id = c.req.param('id');
        const body = await c.req.json<JsonObject>();
        console.log('[admin-audit]', JSON.stringify({ action: 'update-lien', lienId: id, fields: Object.keys(body), userId: adminUser?.id, userEmail: adminUser?.email, timestamp: new Date().toISOString() }));

        const setClauses: string[] = [];
        const values: any[] = [];
        const allowed = ['media_id', 'episode_id', 'source_site', 'player_host', 'url',
            'quality', 'language', 'has_subtitles', 'is_active', 'fail_count'];

        for (const key of allowed) {
            if (body[key] !== undefined) {
                setClauses.push(`${key} = ?`);
                values.push(body[key]);
            }
        }

        if (setClauses.length === 0) {
            db.client.close();
            return c.json({ error: 'No fields to update' }, 400);
        }

        values.push(id);
        await db.client.execute({
            sql: `UPDATE liens SET ${setClauses.join(', ')} WHERE id = ?`,
            args: values,
        });
        db.client.close();
        return c.json({ success: true });
    } catch (err) {
        console.error('[admin/liens/put]', err);
        return c.json({ error: 'Update failed' }, 500);
    }
});

adminRoutes.delete('/liens/:id', async (c) => {
    try {
        const adminUser = c.get('user');
        const db = getTursoClient(c);
        if (!db) return c.json({ error: 'No DB' }, 500);
        const id = c.req.param('id');
        console.log('[admin-audit]', JSON.stringify({ action: 'delete-lien', lienId: id, userId: adminUser?.id, userEmail: adminUser?.email, timestamp: new Date().toISOString() }));
        await db.client.execute({ sql: 'DELETE FROM liens WHERE id = ?', args: [id] });
        db.client.close();
        return c.json({ success: true });
    } catch (err) {
        console.error('[admin/liens/delete]', err);
        return c.json({ error: 'Delete failed' }, 500);
    }
});

// ========== EPISODES LIST (API fallback pour admin) ==========

adminRoutes.get('/episodes', async (c) => {
    try {
        const db = getTursoClient(c);
        if (!db) return c.json([]);
        const rs = await db.client.execute(`
            SELECT e.*, m.title as media_title, m.type as media_type, m.slug as media_slug
            FROM episodes e JOIN medias m ON e.media_id = m.id
            ORDER BY m.title, e.season_number, e.episode_number
        `);
        db.client.close();
        return c.json(rs.rows);
    } catch (err) {
        console.error('[admin/episodes/list]', err);
        return c.json([]);
    }
});

// ========== LIENS LIST (API fallback pour admin) ==========

adminRoutes.get('/liens', async (c) => {
    try {
        const db = getTursoClient(c);
        if (!db) return c.json([]);
        const rs = await db.client.execute(`
            SELECT l.*, m.title as media_title, m.type as media_type
            FROM liens l JOIN medias m ON l.media_id = m.id
            ORDER BY m.title, l.source_site
        `);
        db.client.close();
        return c.json(rs.rows);
    } catch (err) {
        console.error('[admin/liens/list]', err);
        return c.json([]);
    }
});

// ========== JOBS ==========

adminRoutes.get('/jobs', async (c) => {
    try {
        const supabaseUrl = c.env?.SUPABASE_URL || process.env.SUPABASE_URL || '';
        const supabaseKey = c.env?.SUPABASE_ANON_KEY || process.env.SUPABASE_ANON_KEY || '';
        if (!supabaseUrl || !supabaseKey) return c.json([]);
        const supabase = getSupabaseHttpClient(supabaseUrl, supabaseKey);
        const { data: jobs, error } = await supabase
            .from('scraping_jobs')
            .select('*')
            .order('created_at', { ascending: false })
            .limit(200);
        if (error) throw error;
        return c.json(jobs || []);
    } catch (err) {
        console.error('[admin/jobs]', err);
        return c.json([]);
    }
});

adminRoutes.post('/jobs/:id/retry', async (c) => {
    try {
        const adminUser = c.get('user');
        const supabaseUrl = c.env?.SUPABASE_URL || process.env.SUPABASE_URL || '';
        const supabaseKey = c.env?.SUPABASE_ANON_KEY || process.env.SUPABASE_ANON_KEY || '';
        if (!supabaseUrl || !supabaseKey) return c.json({ error: 'No DB' }, 500);
        const id = c.req.param('id');
        console.log('[admin-audit]', JSON.stringify({ action: 'retry-job', jobId: id, userId: adminUser?.id, userEmail: adminUser?.email, timestamp: new Date().toISOString() }));
        const supabase = getSupabaseHttpClient(supabaseUrl, supabaseKey);
        const { error } = await supabase
            .from('scraping_jobs')
            .update({ status: 'pending', attempts: 0, last_error: null, locked_at: null })
            .eq('id', id);
        if (error) throw error;
        return c.json({ success: true });
    } catch (err) {
        console.error('[admin/jobs/retry]', err);
        return c.json({ error: 'Retry failed' }, 500);
    }
});

export default adminRoutes;
