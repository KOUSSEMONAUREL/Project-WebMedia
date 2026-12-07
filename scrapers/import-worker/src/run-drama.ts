import dotenv from 'dotenv';
import { importDramas } from './importers/drama.js';
import { syncNeonToTurso } from './sync-turso.js';

dotenv.config();

async function main() {
  const databaseUrl = process.env.NEON_DATABASE_URL || '';
  if (!databaseUrl) {
    console.error('Missing NEON_DATABASE_URL');
    process.exit(1);
  }

  const parsedLimit = parseInt(process.env.DRAMA_IMPORT_LIMIT || '50', 10);
  const limit = Number.isFinite(parsedLimit) && parsedLimit > 0 ? parsedLimit : 50;

  const { created, updated } = await importDramas(databaseUrl, limit);
  console.log(`Drama import finished: created=${created}, updated=${updated}`);

  const tursoUrl = process.env.TURSO_DATABASE_URL || '';
  const tursoToken = process.env.TURSO_AUTH_TOKEN || '';
  if (tursoUrl) {
    console.log('Syncing Neon -> Turso...');
    await syncNeonToTurso(databaseUrl, tursoUrl, tursoToken);
  } else {
    console.log('TURSO_DATABASE_URL not set, skipping Turso sync.');
  }

  process.exit(0);
}

main().catch((err) => {
  console.error('Drama import fatal error:', err);
  process.exit(1);
});
