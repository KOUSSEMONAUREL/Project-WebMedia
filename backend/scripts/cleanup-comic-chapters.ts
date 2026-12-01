import 'dotenv/config';
import { createClient } from '@libsql/client';
import postgres from 'postgres';

/**
 * Supprime uniquement les anciens liens de chapitres comics.
 *
 * Cible : medias.type = 'comic' ET liens.quality = 'comic'.
 * Les liens racine de secours (quality = 'webtoon') sont conserves.
 *
 * Les comics qui se retrouvent avec 0 lien sont listes depuis Turso. Turso ne
 * contient que les medias deja scrapes/eligibles, alors que Neon contient aussi
 * les medias jamais scrapes. Avec --queue, ils sont remis dans Supabase comme
 * jobs webtoon pending, mais seulement apres --apply.
 * Le nouveau worker doit etre deploye avant que ces jobs soient consommes.
 */

type ComicRow = {
  id: string;
  title: string;
  slug: string;
};

const args = new Set(process.argv.slice(2));
const apply = args.has('--apply');
const queue = args.has('--queue');
const help = args.has('--help') || args.has('-h');

function fail(message: string): never {
  console.error(`ERREUR: ${message}`);
  process.exit(1);
}

function chunk<T>(items: T[], size: number): T[][] {
  const chunks: T[][] = [];
  for (let i = 0; i < items.length; i += size) chunks.push(items.slice(i, i + size));
  return chunks;
}

if (help) {
  console.log(`Usage: tsx scripts/cleanup-comic-chapters.ts [options]

Options:
  --apply   Supprime les liens de chapitres dans Neon et Turso, puis recalcule les compteurs.
  --queue   Requeue dans Supabase les comics qui ont 0 lien. Necessite --apply.
  --help    Affiche cette aide.

Sans --apply, le script est un dry-run: il compte et liste seulement.

Important: lancer ce script avant que le nouveau worker n'ait ajoute des pages
titre avec quality = 'comic'. Sinon elles seraient supprimees comme des chapitres.
Ordre conseille: pause du workflow webtoon, cleanup, deploy, queue, reprise.
`);
  process.exit(0);
}

if (queue && !apply) fail('--queue necessite --apply');
if (args.has('--dry-run') && apply) fail('--dry-run et --apply sont incompatibles');

const neonUrl = process.env.NEON_DATABASE_URL;
if (!neonUrl) fail('NEON_DATABASE_URL manquant');

const tursoUrl = process.env.TURSO_DATABASE_URL;
const tursoToken = process.env.TURSO_AUTH_TOKEN;
if (!tursoUrl) fail('TURSO_DATABASE_URL manquant');

const supabaseUrl = process.env.SUPABASE_DATABASE_URL;
if (queue && !supabaseUrl) fail('SUPABASE_DATABASE_URL manquant pour --queue');

const neon = postgres(neonUrl, { prepare: false, max: 1 });
const turso = createClient({ url: tursoUrl, authToken: tursoToken });

async function countComicLinks(): Promise<{ chapters: number; preserved: number }> {
  const [row] = await neon`
    SELECT
      COUNT(*) FILTER (WHERE m.type = 'comic' AND l.quality = 'comic')::int AS chapters,
      COUNT(*) FILTER (WHERE m.type = 'comic' AND l.quality IS DISTINCT FROM 'comic')::int AS preserved
    FROM liens l
    JOIN medias m ON m.id = l.media_id
  `;

  return {
    chapters: Number(row?.chapters ?? 0),
    preserved: Number(row?.preserved ?? 0),
  };
}

async function findZeroLinkComics(): Promise<ComicRow[]> {
  const result = await turso.execute(`
    SELECT m.id, m.title, m.slug
    FROM medias m
    WHERE m.type = 'comic'
      AND NOT EXISTS (
        SELECT 1
        FROM liens l
        WHERE l.media_id = m.id
          AND l.url LIKE 'http%'
          AND COALESCE(l.quality, '') <> 'comic'
      )
    ORDER BY m.title ASC
  `);

  return result.rows.map(row => ({
    id: String(row.id),
    title: String(row.title),
    slug: String(row.slug),
  }));
}

async function applyNeon(): Promise<void> {
  console.log('\nNeon: suppression des liens de chapitres...');

  await neon.begin(async tx => {
    await tx`SET LOCAL statement_timeout = '5min'`;

    const deleted = await tx`
      DELETE FROM liens l
      USING medias m
      WHERE l.media_id = m.id
        AND m.type = 'comic'
        AND l.quality = 'comic'
    `;
    console.log(`Neon: ${deleted.count} lien(s) supprime(s)`);

    const updated = await tx`
      UPDATE medias m
      SET active_links_count = COALESCE((
        SELECT COUNT(*)::int
        FROM liens l
        WHERE l.media_id = m.id
          AND l.url LIKE 'http%'
      ), 0)
      WHERE m.type = 'comic'
    `;
    console.log(`Neon: ${updated.count} compteur(s) recalcule(s)`);
  });
}

async function applyTurso(): Promise<void> {
  console.log('\nTurso: suppression des liens de chapitres...');

  const deleted = await turso.execute(`
    DELETE FROM liens
    WHERE quality = 'comic'
      AND media_id IN (
        SELECT id FROM medias WHERE type = 'comic'
      )
  `);
  console.log(`Turso: ${deleted.rowsAffected} lien(s) supprime(s)`);

  const updated = await turso.execute(`
    UPDATE medias
    SET active_links_count = (
      SELECT COUNT(*)
      FROM liens
      WHERE liens.media_id = medias.id
        AND liens.url LIKE 'http%'
    )
    WHERE type = 'comic'
  `);
  console.log(`Turso: ${updated.rowsAffected} compteur(s) recalcule(s)`);
}

async function reconcileD1(): Promise<void> {
  const base = process.env.INTERNAL_API_URL?.replace(/\/$/, '');
  const key = process.env.INTERNAL_API_KEY;

  if (!base || !key) {
    console.log('\nD1 reconcile ignore: INTERNAL_API_URL ou INTERNAL_API_KEY manquant');
    return;
  }

  console.log('\nD1: reconcile des compteurs...');

  let offset = 0;
  for (;;) {
    const response = await fetch(`${base}/ingest/reconcile?limit=5000&offset=${offset}`, {
      method: 'POST',
      headers: {
        'X-Internal-API-Key': key,
        'Content-Type': 'application/json',
      },
    });

    const text = await response.text();
    if (!response.ok) {
      throw new Error(`reconcile HTTP ${response.status}: ${text}`);
    }

    const result = JSON.parse(text) as {
      success?: boolean;
      reconciled?: number;
      updated?: number;
      hasMore?: boolean;
    };

    if (!result.success) {
      throw new Error(`reconcile echoue: ${text}`);
    }

    console.log(
      `D1: offset=${offset}, ${result.reconciled ?? 0} statement(s), ` +
      `${result.updated ?? 0} compteur(s) corrige(s)`
    );

    if (!result.hasMore) break;
    offset += 5000;
  }
}

async function queueZeroLinkComics(zeroLinks: ComicRow[]): Promise<void> {
  if (!supabaseUrl) fail('SUPABASE_DATABASE_URL manquant');

  console.log('\nSupabase: requeue des comics sans lien...');
  console.warn('ATTENTION: le nouveau worker doit etre deploye avant consommation de ces jobs.');

  const supabase = postgres(supabaseUrl, { prepare: false, max: 1 });

  try {
    const existing = new Set<string>();

    for (const part of chunk(zeroLinks, 500)) {
      const ids = part.map(comic => comic.id);
      const rows = await supabase`
        SELECT media_id
        FROM scraping_jobs
        WHERE media_id = ANY(${ids})
          AND status IN ('pending', 'processing')
      `;
      for (const row of rows) existing.add(row.media_id as string);
    }

    const toQueue = zeroLinks.filter(comic => !existing.has(comic.id));
    console.log(`Supabase: ${existing.size} job(s) deja en attente/traitement, ${toQueue.length} a ajouter`);

    for (const part of chunk(toQueue, 500)) {
      const values = part.map(comic => ({
        media_id: comic.id,
        media_type: 'comic',
        worker_type: 'webtoon',
        title: comic.title,
        slug: comic.slug,
        status: 'pending',
        priority: 5,
      }));

      await supabase`
        INSERT INTO scraping_jobs ${supabase(
          values,
          'media_id',
          'media_type',
          'worker_type',
          'title',
          'slug',
          'status',
          'priority'
        )}
      `;
    }

    console.log(`Supabase: ${toQueue.length} job(s) ajoute(s)`);
  } finally {
    await supabase.end();
  }
}

async function main(): Promise<void> {
  console.log(apply ? 'MODE APPLY: ecritures activees' : 'MODE DRY-RUN: aucune ecriture');
  console.warn('Le workflow webtoon doit etre en pause. Ne pas laisser le nouveau worker ajouter des roots quality=comic avant ce cleanup.');

  const before = await countComicLinks();
  console.log(`\nLiens de chapitres comics: ${before.chapters}`);
  console.log(`Liens non-chapitres comics conserves: ${before.preserved}`);

  const predictedZero = await findZeroLinkComics();
  console.log(`Comics avec 0 lien apres suppression (Turso, deja scrapes): ${predictedZero.length}`);
  for (const comic of predictedZero.slice(0, 50)) {
    console.log(`- ${comic.title} (${comic.id})`);
  }
  if (predictedZero.length > 50) {
    console.log(`... ${predictedZero.length - 50} autre(s)`);
  }

  if (apply) {
    await applyNeon();
    await applyTurso();
    await reconcileD1();
  }

  const zeroLinks = apply ? await findZeroLinkComics() : predictedZero;

  if (queue) {
    await queueZeroLinkComics(zeroLinks);
  }

  if (!apply) {
    console.log('\nDry-run termine. Relance avec --apply pour supprimer.');
  }
}

main()
  .catch(error => {
    console.error(error instanceof Error ? error.message : error);
    process.exitCode = 1;
  })
  .finally(async () => {
    turso.close();
    await neon.end();
  });
