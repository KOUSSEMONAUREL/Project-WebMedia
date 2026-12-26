import { spawn } from 'child_process';
import os from 'os';
import fs from 'fs/promises';
import path from 'path';
import { pathToFileURL } from 'url';
import axios from 'axios';
import * as dotenv from 'dotenv';
import { drizzle } from 'drizzle-orm/postgres-js';
import postgres from 'postgres';
import pLimit from 'p-limit';
import { scrapingJobs } from './db/schema.js';
import { eq } from 'drizzle-orm';
import { createLog } from './log.js';

dotenv.config();

const lncrawlBin = process.env.LNCRAWL_PATH || 'lncrawl';
const INTERNAL_API_URL = process.env.INTERNAL_API_URL || 'http://localhost:8787/api/internal';
const INTERNAL_API_KEY = process.env.INTERNAL_API_KEY || '';
function positiveIntEnv(name: string, fallback: number): number {
  const value = Number.parseInt(process.env[name] ?? '', 10);
  return Number.isFinite(value) && value > 0 ? value : fallback;
}

const CONCURRENCY = positiveIntEnv('NOVEL_CONCURRENCY', 6);
const MAX_JOBS = positiveIntEnv('NOVEL_MAX_JOBS', 120);

/**
 * Nombre d'essais avant de classer un media non scrappable. Aligne sur
 * scrapling-worker et sur le seuil historique des workers TS : au-dela on ne
 * repete plus, car le titre est absent des sources ou la source est
 * durablement en panne.
 */
const MAX_ATTEMPTS = 3;

const supabaseClient = postgres(process.env.SUPABASE_DATABASE_URL || '', {
  prepare: false,
  connect_timeout: 20,
  keep_alive: 30,
});
const sb = drizzle(supabaseClient);

const DB_RETRYABLE = new Set([
  'CONNECTION_CLOSED', 'CONNECTION_DESTROYED', 'CONNECTION_ENDED',
  'CONNECT_TIMEOUT', 'ECONNRESET', 'ETIMEDOUT', 'EPIPE', 'EAI_AGAIN', '57P01', '08006',
]);
const DB_MAX_RETRIES = 4;

async function withDbRetry<T>(label: string, run: () => Promise<T>): Promise<T> {
  for (let attempt = 1; ; attempt++) {
    try {
      return await run();
    } catch (err: any) {
      const code = String(err?.code || err?.errno || '');
      if (attempt >= DB_MAX_RETRIES || !DB_RETRYABLE.has(code)) throw err;
      const delay = 1000 * 2 ** (attempt - 1);
      console.warn(`  DB ${label}: ${code}, retry ${attempt}/${DB_MAX_RETRIES - 1} in ${delay}ms`);
      await new Promise(resolve => setTimeout(resolve, delay));
    }
  }
}

const URL_TRANSFORMS: { match: RegExp; replace: string }[] = [
  { match: /^https:\/\/novelfrance\.fr\/api\/novels\/(.+)$/, replace: 'https://novelfrance.fr/novel/$1' },
];

function transformUrl(url: string): string {
  for (const t of URL_TRANSFORMS) {
    if (t.match.test(url)) return url.replace(t.match, t.replace);
  }
  return url;
}

async function resolveApiUrl(url: string): Promise<string> {
  const transformed = transformUrl(url);
  if (transformed !== url) return transformed;
  if (!url.includes('/api/')) return url;
  try {
    const res = await fetch(url, { signal: AbortSignal.timeout(5000) });
    if (!res.headers.get('content-type')?.includes('application/json')) return url;
    const data: any = await res.json();
    const slug = data?.slug;
    if (!slug) return url;
    const origin = new URL(url).origin;
    for (const prefix of ['/novel/', '/read/', '/book/', '/series/', '/story/', '/']) {
      try {
        const candidate = `${origin}${prefix}${slug}`;
        const check = await fetch(candidate, { method: 'HEAD', signal: AbortSignal.timeout(3000) });
        if (check.ok || check.status === 429 || check.status === 403) return candidate;
      } catch {}
    }
  } catch {}
  return url;
}

function jaccard(a: string, b: string): number {
  const wordsA = new Set(a.toLowerCase().split(/[\s\[\]\(\)\-:,!?']+/).filter(w => w.length > 2));
  const wordsB = new Set(b.toLowerCase().split(/[\s\[\]\(\)\-:,!?']+/).filter(w => w.length > 2));
  if (wordsA.size === 0 || wordsB.size === 0) return 0;
  let intersect = 0;
  for (const w of wordsA) if (wordsB.has(w)) intersect++;
  return intersect / (wordsA.size + wordsB.size - intersect);
}

function parseLncrawlOutput(stdout: string, searchTitle: string): { url: string; site: string }[] {
  const sections: { title: string; count: number; lines: string[] }[] = [];
  let current: { title: string; count: number; lines: string[] } | null = null;
  for (const line of stdout.split('\n')) {
    const m = line.match(/^📖\s+(.+?)\s+\((\d+)\s+results\)/);
    if (m) {
      if (current) sections.push(current);
      current = { title: m[1].trim(), count: parseInt(m[2]), lines: [] };
    } else if (current) {
      current.lines.push(line);
    }
  }
  if (current) sections.push(current);

  let best: typeof current = null;
  let bestScore = 0;
  for (const s of sections) {
    const score = jaccard(s.title, searchTitle);
    if (score > bestScore) { bestScore = score; best = s; }
  }
  if (!best || bestScore <= 0.2) return [];

  const seen = new Set<string>();
  const urls: { url: string; site: string }[] = [];
  for (const line of best.lines) {
    const u = line.match(/➡\s*(https?:\/\/[^\s]+)/);
    if (u) {
      const url = u[1].replace(/\|$/, '').trim();
      if (url && !seen.has(url)) {
        seen.add(url);
        try { urls.push({ url, site: new URL(url).hostname.replace(/^www\./, '') }); } catch {}
      }
    }
  }
  return urls;
}

function runSearch(title: string, tempDir: string): Promise<{ url: string; site: string }[]> {
  return new Promise((resolve, reject) => {
    const configPath = path.join(tempDir, 'lncrawl-config.json');
    const sqlitePath = path.join(tempDir, 'isolated.db');

    fs.writeFile(configPath, JSON.stringify({
      database: { url: `sqlite:///${sqlitePath}` }
    })).then(() => {
      const env: Record<string, string> = {
        PATH: process.env.PATH || '',
        LNCRAWL_CONFIG: configPath,
        LNCRAWL_DATA_PATH: tempDir,
        COLUMNS: '9999',
      };

      const proc = spawn(lncrawlBin, ['search', title, '--timeout', '15'], {
        env, timeout: 30000, stdio: ['ignore', 'pipe', 'ignore'],
      });

      let stdout = '';
      proc.stdout.on('data', (chunk: Buffer) => { stdout += chunk.toString(); });

      proc.on('close', (code) => {
        resolve(parseLncrawlOutput(stdout, title));
      });
      proc.on('error', reject);
    }).catch(reject);
  });
}

async function sendToIngest(mediaId: string, urls: { url: string; site: string }[]) {
  await axios.post(`${INTERNAL_API_URL}/ingest/liens`, {
    mediaId,
    links: urls.map(s => ({
      source_site: s.site,
      player_host: new URL(s.url).hostname,
      url: s.url,
      qualite: 'Novel',
      langue: 'EN',
    }))
  }, {
    headers: { 'X-Internal-API-Key': INTERNAL_API_KEY },
    timeout: 15000,
  });
}

async function processJob(job: any, log: ReturnType<typeof createLog>): Promise<void> {
  const tempDir = path.join('/tmp', `novel-worker-${job.id}`);
  let urls: { url: string; site: string }[] = [];

  try {
    await fs.mkdir(tempDir, { recursive: true });

    if (job.slug && job.slug.startsWith('http')) {
      urls.push({ url: job.slug, site: 'Source' });
    } else {
      urls = await runSearch(job.title, tempDir);
    }

    // Aucun des sites interroges ne porte ce titre. Traite comme no_match et
    // non comme echec : le job a bien ete execute, le media n'est simplement pas
    // dans les sources, ou pas sous ce nom. Sans cette branche, le message partait
    // dans le catch plus bas et devenait `failed`, donc transitoire pour
    // l'orchestrateur -- et comme chaque cycle recreait la ligne avec
    // attempts=0, le media repartait pour 3 essais a l'infini.
    if (urls.length === 0) {
      if (job.attempts >= MAX_ATTEMPTS) {
        await withDbRetry('mark no_match', () => sb.update(scrapingJobs)
          .set({
            status: 'no_match',
            lastError: 'No novel source carries this title',
            updatedAt: new Date(),
          })
          .where(eq(scrapingJobs.id, job.id)));
        log.warn(`no_match apres ${job.attempts} tentatives (aucune source)`);
        return;
      }
      await withDbRetry('release no_match', () => sb.update(scrapingJobs)
        .set({ status: 'pending', updatedAt: new Date() })
        .where(eq(scrapingJobs.id, job.id)));
      log.retry(`Aucune source pour "${job.title}"`, job.attempts, MAX_ATTEMPTS);
      return;
    }

    urls = await Promise.all(urls.map(async (u) => {
      const resolvedUrl = await resolveApiUrl(u.url);
      return { url: resolvedUrl, site: new URL(resolvedUrl).hostname.replace(/^www\./, '') };
    }));

    await sendToIngest(job.media_id, urls);

    await withDbRetry('mark completed', () => sb.update(scrapingJobs)
      .set({ status: 'completed', updatedAt: new Date() })
      .where(eq(scrapingJobs.id, job.id)));

  } catch (error: any) {
    try {
      await sb.update(scrapingJobs)
        .set({ status: 'failed', lastError: error.message || 'Unknown error', updatedAt: new Date() })
        .where(eq(scrapingJobs.id, job.id));
    } catch { /* ignore */ }
    throw error;
  } finally {
    await fs.rm(tempDir, { recursive: true, force: true }).catch(() => {});
  }
}

async function claimJob(): Promise<any> {
  const [job] = await withDbRetry('claim job', () => supabaseClient`
    UPDATE scraping_jobs
    SET status = 'processing', locked_at = NOW(), attempts = attempts + 1
    WHERE id = (
      SELECT id FROM scraping_jobs
      WHERE status = 'pending' AND worker_type = 'novel'
      ORDER BY priority DESC, created_at ASC
      LIMIT 1
      FOR UPDATE SKIP LOCKED
    )
    RETURNING id, media_id, media_type, title, slug, attempts
  `);
  return job || null;
}

async function runOneShot() {
  const log = createLog('Novel Worker', 'one-shot');
  log.header();

  const limit = pLimit(CONCURRENCY);
  const tasks: Promise<void>[] = [];
  let claimed = 0;

  for (let i = 0; i < MAX_JOBS; i++) {
    const job = await claimJob();
    if (!job) break;
    claimed++;

    tasks.push(limit(async () => {
      log.start(`Processing`, { title: job.title, id: job.id });
      try {
        await processJob(job, log);
        log.success(`Completed: ${job.title}`);
      } catch (err: any) {
        log.error(err.message);
      }
    }));
  }

  await Promise.all(tasks);
  log.summary(claimed, 0);
  process.exit(0);
}

async function runSearchDirect(title: string) {
  const log = createLog('Novel Worker', 'direct');
  log.header();
  log.info(`Searching novel sources for: ${title}`);

  const tempDir = await fs.mkdtemp(path.join(os.tmpdir(), 'novel-search-'));
  try {
    const urls = await runSearch(title, tempDir);
    if (urls.length > 0) {
      console.log(`[DIRECT] Found ${urls.length} link(s) for '${title}':`);
      for (const u of urls) {
        console.log(`  - ${u.url} (${u.site})`);
      }
    } else {
      console.log(`[DIRECT] No results found for '${title}'`);
    }
  } finally {
    await fs.rm(tempDir, { recursive: true, force: true }).catch(() => {});
  }
  process.exit(0);
}

const titleArg = process.argv.find(a => a.startsWith('--title=')) || (
  process.argv.includes('--title') && process.argv.indexOf('--title') + 1 < process.argv.length
    ? `--title=${process.argv[process.argv.indexOf('--title') + 1]}`
    : null
);

const isEntrypoint = process.argv[1]
  ? import.meta.url === pathToFileURL(process.argv[1]).href
  : false;

if (isEntrypoint) {
  if (titleArg) {
    runSearchDirect(titleArg.split('=', 2)[1] || '');
  } else {
    runOneShot();
  }
}
