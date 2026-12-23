import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { Hono } from 'hono';
import { rateLimit } from '../src/middleware/ratelimit';

type Env = {
    UPSTASH_REDIS_REST_URL: string;
    UPSTASH_REDIS_REST_TOKEN: string;
};

const env: Env = {
    UPSTASH_REDIS_REST_URL: 'https://redis.test',
    UPSTASH_REDIS_REST_TOKEN: 'test-token',
};

function makeApp() {
    const app = new Hono<{ Bindings: Env }>();
    app.use('/api/*', rateLimit(1, 60));
    app.get('/api/media', (c) => c.text('ok'));
    return app;
}

beforeEach(() => {
    const counts = new Map<string, number>();
    vi.stubGlobal('fetch', vi.fn(async (input: RequestInfo | URL) => {
        const url = String(input);
        if (url.includes('/INCR/')) {
            const key = url.split('/INCR/')[1];
            const count = (counts.get(key) ?? 0) + 1;
            counts.set(key, count);
            return new Response(JSON.stringify({ result: count }), { headers: { 'Content-Type': 'application/json' } });
        }
        if (url.includes('/EXPIRE/')) {
            return new Response(JSON.stringify({ result: 1 }), { headers: { 'Content-Type': 'application/json' } });
        }
        throw new Error(`Unexpected Upstash request: ${url}`);
    }));
});

afterEach(() => {
    vi.unstubAllGlobals();
});

test('applique la limite par IP publique', async () => {
    const app = makeApp();
    const headers = { 'cf-connecting-ip': '203.0.113.10' };

    const first = await app.request('/api/media', { headers }, env);
    const second = await app.request('/api/media', { headers }, env);

    expect(first.status).toBe(200);
    expect(second.status).toBe(429);
});

test.each([
    ['sans IP cliente', undefined],
    ['loopback', '127.0.0.1'],
    ['IP interne Worker', '2a06:98c0:3600::103'],
])('ignore la limite pour un sous-appel du frontend (%s)', async (_label, ip) => {
    const app = makeApp();
    const headers: Record<string, string> = { 'cf-worker': 'webmediia.cfd' };
    if (ip) headers['cf-connecting-ip'] = ip;

    const first = await app.request('/api/media', { headers }, env);
    const second = await app.request('/api/media', { headers }, env);

    expect(first.status).toBe(200);
    expect(second.status).toBe(200);
    expect(fetch).not.toHaveBeenCalled();
});

test('un Worker tiers avec IP interne reste soumis a la limite', async () => {
    const app = makeApp();
    const headers = {
        'cf-connecting-ip': '2a06:98c0:3600::103',
        'cf-worker': 'attaquant.example',
    };

    const first = await app.request('/api/media', { headers }, env);
    const second = await app.request('/api/media', { headers }, env);

    expect(first.status).toBe(200);
    expect(second.status).toBe(429);
});

test('un client direct qui usurpe CF-Worker reste soumis a la limite', async () => {
    const app = makeApp();
    const headers = {
        'cf-connecting-ip': '203.0.113.10',
        'cf-worker': 'webmediia.cfd',
    };

    const first = await app.request('/api/media', { headers }, env);
    const second = await app.request('/api/media', { headers }, env);

    expect(first.status).toBe(200);
    expect(second.status).toBe(429);
});
