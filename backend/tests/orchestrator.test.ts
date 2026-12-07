import { beforeEach, describe, expect, test, vi } from 'vitest';

const { mockSupabase, mockNeon } = vi.hoisted(() => ({
    mockSupabase: {
        pendingCounts: {} as Record<string, number>,
        insertedBatches: [] as any[][],
        from: vi.fn(),
    },
    mockNeon: {
        select: vi.fn(),
    },
}));

vi.mock('../src/db/singleton', () => ({
    getSupabaseHttpClient: () => mockSupabase,
    getNeonDb: () => mockNeon,
}));

import { OrchestratorService, MAX_PENDING_PER_WORKER } from '../src/services/orchestrator';

type FakeRow = {
    media_id: string;
    type: string;
    metadata_ok: number;
    title: string;
    slug: string;
};

function setupMocks(
    pendingByWorker: Record<string, number>,
    d1ByType: Record<string, FakeRow[]>
) {
    mockSupabase.pendingCounts = { ...pendingByWorker };
    mockSupabase.insertedBatches = [];

    mockSupabase.from.mockImplementation((table: string) => {
        if (table !== 'scraping_jobs') throw new Error(`Unexpected table: ${table}`);
        return {
            select: (_cols: string, opts?: { count?: string; head?: boolean }) => {
                if (opts?.head) {
                    let workerType = '';
                    const chain = {
                        eq: (_col: string, val: string) => {
                            workerType = val;
                            return chain;
                        },
                        in: async () => ({
                            count: mockSupabase.pendingCounts[workerType] ?? 0,
                            error: null,
                        }),
                    };
                    return chain;
                }
                const chain = {
                    in: () => chain,
                    gte: async () => ({ data: [], error: null }),
                    then: (resolve: any) => resolve({ data: [], error: null }),
                };
                return chain;
            },
            insert: async (values: any[]) => {
                mockSupabase.insertedBatches.push(values);
                return { error: null };
            },
        };
    });

    const allRows = Object.values(d1ByType).flat();
    mockNeon.select.mockImplementation(() => ({
        from: () => ({
            where: async () => allRows.map((r) => ({ id: r.media_id })),
        }),
    }));

    const d1Queries: Array<{ types: string[]; limit: number }> = [];
    const batchCalls: any[][] = [];

    const db = {
        prepare: (sql: string) => ({
            bind: (...args: any[]) => {
                if (sql.includes('FROM media_state')) {
                    const types = args.slice(1, -1) as string[];
                    const limit = args[args.length - 1] as number;
                    d1Queries.push({ types, limit });
                    const matching = types.flatMap((t) => d1ByType[t] ?? []).slice(0, limit);
                    return {
                        all: async () => ({ results: matching }),
                    };
                }
                return { sql, args };
            },
        }),
        batch: async (stmts: any[]) => {
            batchCalls.push(stmts);
            return [];
        },
    };

    return { db, d1Queries, batchCalls };
}

function makeRows(type: string, count: number): FakeRow[] {
    return Array.from({ length: count }, (_, i) => ({
        media_id: `${type}-${i + 1}`,
        type,
        metadata_ok: 1,
        title: `${type} ${i + 1}`,
        slug: `${type}-${i + 1}`,
    }));
}

describe('OrchestratorService quotas and backpressure', () => {
    beforeEach(() => {
        vi.clearAllMocks();
    });

    test('répartit équitablement les 200 places par type sans qu’un type affame les autres', async () => {
        const { db, d1Queries } = setupMocks(
            { webtoon: 0, playwright: 0, novel: 0 },
            {
                comic: makeRows('comic', 120),
                webtoon: makeRows('webtoon', 80),
                jeu: makeRows('jeu', 70),
                novel: makeRows('novel', 60),
            }
        );

        const orchestrator = new OrchestratorService({ DB: db });
        const result = await orchestrator.resolveStaleMedia();

        expect(result.processed).toBe(200);
        expect(d1Queries).toEqual([
            { types: ['comic'], limit: 50 },
            { types: ['webtoon', 'manga'], limit: 50 },
            { types: ['jeu'], limit: 50 },
            { types: ['novel'], limit: 50 },
        ]);

        const inserted = mockSupabase.insertedBatches.flat();
        const byMediaType = inserted.reduce<Record<string, number>>((acc, row) => {
            acc[row.media_type] = (acc[row.media_type] || 0) + 1;
            return acc;
        }, {});
        expect(byMediaType).toEqual({
            comic: 50,
            webtoon: 50,
            jeu: 50,
            novel: 50,
        });
    });

    test('bloque les buckets webtoon/comic sous backpressure (>= 400) mais laisse tourner jeu et novel', async () => {
        const { db, d1Queries } = setupMocks(
            { webtoon: MAX_PENDING_PER_WORKER, playwright: 10, novel: 0 },
            {
                comic: makeRows('comic', 100),
                webtoon: makeRows('webtoon', 100),
                jeu: makeRows('jeu', 50),
                novel: makeRows('novel', 50),
            }
        );

        const orchestrator = new OrchestratorService({ DB: db });
        const result = await orchestrator.resolveStaleMedia();

        expect(result.processed).toBe(100);
        expect(d1Queries).toEqual([
            { types: ['jeu'], limit: 50 },
            { types: ['novel'], limit: 50 },
        ]);

        const inserted = mockSupabase.insertedBatches.flat();
        expect(inserted.every((r) => r.worker_type !== 'webtoon')).toBe(true);
        expect(inserted.filter((r) => r.worker_type === 'playwright')).toHaveLength(50);
        expect(inserted.filter((r) => r.worker_type === 'novel')).toHaveLength(50);
    });

    test('plafonne la marge restante quand webtoon est proche du seuil (370/400)', async () => {
        const { db, d1Queries } = setupMocks(
            { webtoon: MAX_PENDING_PER_WORKER - 30, playwright: 0, novel: 0 },
            {
                comic: makeRows('comic', 100),
                webtoon: makeRows('webtoon', 100),
                jeu: makeRows('jeu', 50),
                novel: makeRows('novel', 50),
            }
        );

        const orchestrator = new OrchestratorService({ DB: db });
        const result = await orchestrator.resolveStaleMedia();

        expect(result.processed).toBe(130);
        expect(d1Queries).toEqual([
            { types: ['comic'], limit: 30 },
            { types: ['jeu'], limit: 50 },
            { types: ['novel'], limit: 50 },
        ]);
    });
});
