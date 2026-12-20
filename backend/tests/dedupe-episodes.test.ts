import { test, expect } from 'vitest';
import { dedupeEpisodes } from '../src/lib/dedupe-episodes';

test('dedupeEpisodes removes repeated episodes and prefers the one referenced by active links', () => {
  const rows = [
    { id: 'a', mediaId: 'm', seasonNumber: 1, episodeNumber: 1, title: 'Pilote', synopsis: null, thumbnailUrl: null, duration: 45, airDate: null, updatedAt: null },
    { id: 'b', mediaId: 'm', seasonNumber: 1, episodeNumber: 1, title: 'Pilote', synopsis: null, thumbnailUrl: null, duration: 44, airDate: null, updatedAt: null },
    { id: 'c', mediaId: 'm', seasonNumber: 1, episodeNumber: 1, title: 'Pilote', synopsis: null, thumbnailUrl: null, duration: 45, airDate: null, updatedAt: null },
    { id: 'd', mediaId: 'm', seasonNumber: 1, episodeNumber: 2, title: 'Deuxieme', synopsis: 'Synopsis', thumbnailUrl: 'thumb', duration: 45, airDate: null, updatedAt: null },
  ];
  const links = [
    { episodeId: 'b', isActive: true },
    { episodeId: 'b', isActive: true },
    { episodeId: 'a', isActive: false },
  ];

  const result = dedupeEpisodes(rows, links);

  expect(result).toHaveLength(2);
  expect(result[0].id).toBe('b');
  expect(result[1].id).toBe('d');
});

test('dedupeEpisodes uses deterministic ranking when there are no active links', () => {
  const rows = [
    { id: 'z', seasonNumber: 2, episodeNumber: 3, title: 'Titre', synopsis: null, thumbnailUrl: null, duration: 40, airDate: null, updatedAt: new Date('2025-01-01') },
    { id: 'y', seasonNumber: 2, episodeNumber: 3, title: 'Titre', synopsis: 'Complet', thumbnailUrl: 'thumb', duration: null, airDate: null, updatedAt: new Date('2024-01-01') },
    { id: 'x', seasonNumber: 1, episodeNumber: 5, title: 'Autre', synopsis: null, thumbnailUrl: null, duration: null, airDate: null, updatedAt: null },
    { id: 'w', seasonNumber: 2, episodeNumber: 3, title: 'Titre', synopsis: null, thumbnailUrl: null, duration: 40, airDate: null, updatedAt: new Date('2026-01-01') },
  ];

  const result = dedupeEpisodes(rows, []);

  expect(result.map((episode) => episode.id)).toEqual(['x', 'y']);
});

test('dedupeEpisodes falls back to id order for identical copies and ignores missing numbers', () => {
  const rows = [
    { id: 'id-6', seasonNumber: 1, episodeNumber: 1, title: 'Pilote', synopsis: null, thumbnailUrl: null, duration: 44, airDate: null, updatedAt: null },
    { id: 'id-2', seasonNumber: 1, episodeNumber: 1, title: 'Pilote', synopsis: null, thumbnailUrl: null, duration: 45, airDate: null, updatedAt: null },
    { id: 'id-1', seasonNumber: 1, episodeNumber: 1, title: 'Pilote', synopsis: null, thumbnailUrl: null, duration: 45, airDate: null, updatedAt: null },
    { id: 'id-9', seasonNumber: 1, episodeNumber: 1, title: 'Pilote', synopsis: null, thumbnailUrl: null, duration: 45, airDate: null, updatedAt: null },
  ];

  const result = dedupeEpisodes(rows, []);

  expect(result).toHaveLength(1);
  expect(result[0].id).toBe('id-1');
});

test('dedupeEpisodes does not collapse the same episode number across seasons', () => {
  const rows = [
    { id: 's1', seasonNumber: 1, episodeNumber: 1, title: 'S1', synopsis: null, thumbnailUrl: null, duration: null, airDate: null, updatedAt: null },
    { id: 's2', seasonNumber: 2, episodeNumber: 1, title: 'S2', synopsis: null, thumbnailUrl: null, duration: null, airDate: null, updatedAt: null },
  ];

  expect(dedupeEpisodes(rows, []).map((episode) => episode.id)).toEqual(['s1', 's2']);
});
