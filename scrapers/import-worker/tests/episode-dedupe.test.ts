import test from 'node:test';
import assert from 'node:assert';
import { selectCanonicalEpisodes } from '../src/utils/episode-dedupe';

test('selectCanonicalEpisodes keeps the row with active links', () => {
  const rows = [
    { id: 'a', seasonNumber: 1, episodeNumber: 1, title: 'Pilote', synopsis: null, thumbnailUrl: null, duration: 45, airDate: null, updatedAt: null },
    { id: 'b', seasonNumber: 1, episodeNumber: 1, title: 'Pilote', synopsis: null, thumbnailUrl: null, duration: 44, airDate: null, updatedAt: null },
    { id: 'c', seasonNumber: 1, episodeNumber: 2, title: 'Deux', synopsis: null, thumbnailUrl: null, duration: null, airDate: null, updatedAt: null },
  ];
  const links = [
    { episodeId: 'b', isActive: true },
    { episodeId: 'a', isActive: false },
  ];

  const canonical = selectCanonicalEpisodes(rows, links);

  assert.equal(canonical.get('1:1')?.id, 'b');
  assert.equal(canonical.get('1:2')?.id, 'c');
});

test('selectCanonicalEpisodes prefers richer rows and then the newest', () => {
  const rows = [
    { id: 'z', seasonNumber: 2, episodeNumber: 3, title: 'Titre', synopsis: null, thumbnailUrl: null, duration: 40, airDate: null, updatedAt: new Date('2026-01-01') },
    { id: 'y', seasonNumber: 2, episodeNumber: 3, title: 'Titre', synopsis: 'Complet', thumbnailUrl: 'thumb', duration: 40, airDate: null, updatedAt: new Date('2024-01-01') },
    { id: 'x', seasonNumber: 2, episodeNumber: 4, title: 'Titre', synopsis: null, thumbnailUrl: null, duration: 40, airDate: null, updatedAt: new Date('2024-01-01') },
    { id: 'w', seasonNumber: 2, episodeNumber: 4, title: 'Titre', synopsis: null, thumbnailUrl: null, duration: 40, airDate: null, updatedAt: new Date('2025-01-01') },
  ];

  const canonical = selectCanonicalEpisodes(rows, []);

  assert.equal(canonical.get('2:3')?.id, 'y');
  assert.equal(canonical.get('2:4')?.id, 'w');
});

test('tmdb importer updates canonical episodes instead of inserting every run', async () => {
  const fs = await import('node:fs');
  const path = await import('node:path');
  const { fileURLToPath } = await import('node:url');
  const dir = path.dirname(fileURLToPath(import.meta.url));
  const source = fs.readFileSync(path.join(dir, '..', 'src', 'importers', 'tmdb.ts'), 'utf-8');
  assert.ok(source.includes('selectCanonicalEpisodes(existingEpisodes, existingLinks)'));
  assert.ok(source.includes('db.update(episodes).set'));
  assert.ok(!source.includes('const episodeValues = epItems.map'));
});
