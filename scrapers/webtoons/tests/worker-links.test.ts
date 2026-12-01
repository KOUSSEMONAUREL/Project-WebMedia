import test from 'node:test';
import assert from 'node:assert';
import { collectRootLinks } from '../src/worker';
import type { ScrapeResult } from '../src/pipeline';

function result(overrides: Partial<ScrapeResult> = {}): ScrapeResult {
  return {
    mediaId: 'media-1',
    source: 'HariManga',
    rootUrl: 'https://example.com/comic/mechanical-buddy-universe',
    chapters: [
      { name: '1', url: 'https://example.com/comic/mechanical-buddy-universe/chapter-1' },
      { name: '2', url: 'https://example.com/comic/mechanical-buddy-universe/chapter-2' },
    ],
    pages: [],
    ...overrides,
  };
}

test('comic stores the title root URL, not chapter URLs', () => {
  const links = collectRootLinks([result()], 'comic');

  assert.strictEqual(links.length, 1);
  assert.strictEqual(links[0].url, 'https://example.com/comic/mechanical-buddy-universe');
  assert.strictEqual(links[0].qualite, 'comic');
});

test('webtoon uses the same root URL behavior', () => {
  const links = collectRootLinks([result()], 'webtoon');

  assert.strictEqual(links.length, 1);
  assert.strictEqual(links[0].url, 'https://example.com/comic/mechanical-buddy-universe');
  assert.strictEqual(links[0].qualite, 'webtoon');
});

test('one link per site, deduplicated by root URL', () => {
  const links = collectRootLinks([
    result(),
    result({ source: 'ClanManhwa' }),
    result({ source: 'Comic Asura', rootUrl: 'https://example.com/comic/mechanical-buddy-universe' }),
  ], 'comic');

  assert.strictEqual(links.length, 1);
});

test('generic roots are ignored', () => {
  const links = collectRootLinks([
    result({ rootUrl: 'https://example.com/?s=mechanical+buddy+universe' }),
    result({ source: 'Other', rootUrl: 'https://example.com/' }),
  ], 'comic');

  assert.strictEqual(links.length, 0);
});

test('invalid roots are ignored', () => {
  const links = collectRootLinks([
    result({ rootUrl: '' }),
    result({ source: 'Other', rootUrl: 'not-a-url' }),
  ], 'comic');

  assert.strictEqual(links.length, 0);
});
