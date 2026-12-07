import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  cleanDramaTitle,
  deduplicateDramas,
  detectLanguage,
  evaluateDramaCandidate,
  extractDramaGenres,
  extractDramaYear,
  interleaveBySource,
  scoreDramaLink,
  toEmbedUrl,
  type DramaCandidate,
} from '../src/importers/drama';

const DIR = path.dirname(fileURLToPath(import.meta.url));

function makeCandidate(overrides: Partial<DramaCandidate> = {}): DramaCandidate {
  return {
    source: 'dailymotion_video',
    feed: 'relevance',
    externalId: 'dm:x12345',
    rawTitle: 'The Secret Billionaire - Full Short Drama 2026',
    durationSec: 3600,
    apiLang: 'en',
    allowEmbed: true,
    thumbnail: 'https://example.com/thumb.jpg',
    channel: 'DramaChannel',
    url: 'https://www.dailymotion.com/video/x12345',
    embedUrl: 'https://www.dailymotion.com/embed/video/x12345',
    isMultiEpisodePlaylist: false,
    episodeCount: 1,
    episodes: [],
    ...overrides,
  };
}

test('cleanDramaTitle strips VF/FULL/NFKC/hashtags/emojis cleanly', () => {
  assert.equal(
    cleanDramaTitle('[VF] He called me fat the don called me wife - Full Short Drama 2026 | English Sub 2026'),
    'He called me fat the don called me wife'
  );
  assert.equal(
    cleanDramaTitle('VF He called me fat the don called me wife (Full Episodes) - Short Drama'),
    'He called me fat the don called me wife'
  );
  assert.equal(
    cleanDramaTitle('FULL🔥They Bullied the Wrong Cleaner! #ceo #drama'),
    'They Bullied the Wrong Cleaner!'
  );
  assert.equal(
    cleanDramaTitle('Swipe To Forever short drama full (Full Episodes) - Short Drama'),
    'Swipe To Forever'
  );
  assert.equal(
    cleanDramaTitle('Kneel Before the Dragon Queen 《 Completed 》 HD 𝗡𝗘𝗪'),
    'Kneel Before the Dragon Queen'
  );
});

test('detectLanguage keeps zh/ko dramas when FR or EN subtitles are present', () => {
  assert.equal(detectLanguage('The Dragon Queen [Eng Sub] Full Short Drama', 'zh'), 'EN');
  assert.equal(detectLanguage('La Vengeance de la Reine VOSTFR', 'ko'), 'FR');
  assert.equal(detectLanguage('Humilié au mariage, ce pauvre ouvrier est un trillionnaire caché', ''), 'FR');
  assert.equal(detectLanguage("Enceinte et quittée, elle épouse un PDG par vengeance", ''), 'FR');
  assert.equal(detectLanguage('The Secret Billionaire Full Drama', 'en'), 'EN');
  assert.equal(detectLanguage('Entre Gigantas | Serie Completa | Short Drama Español', 'es'), 'OTHER');
  assert.equal(detectLanguage('Acima das nuvens, ele me escolheu', 'pt'), 'OTHER');
});

test('evaluateDramaCandidate rejects bare generic titles like AI Drama and Chinese while keeping real titles', () => {
  assert.equal(evaluateDramaCandidate(makeCandidate({ rawTitle: 'AI Drama - Full Short Drama' })).ok, false);
  assert.equal(evaluateDramaCandidate(makeCandidate({ rawTitle: 'Short Drama Chinese | Full Vertical Drama' })).ok, false);
  assert.equal(evaluateDramaCandidate(makeCandidate({ rawTitle: 'Short Drama 353 | Full Short Drama (Eng Sub)' })).ok, false);

  const realChinese = evaluateDramaCandidate(makeCandidate({ rawTitle: "The Chinese Chef's Revenge | Full Short Drama" }));
  assert.equal(realChinese.ok, true);
  if (realChinese.ok) assert.equal(realChinese.cleanTitle, "The Chinese Chef's Revenge");

  const mp4 = evaluateDramaCandidate(makeCandidate({ rawTitle: '1ADcl3-ZgKtfhgNplo64weRg9Yjv25KMg.mp4', feed: 'recent' }));
  assert.equal(mp4.ok, false);

  const nonDramaRecent = evaluateDramaCandidate(makeCandidate({
    rawTitle: 'Relooking déco et DIY minute : transforme tout sans te ruiner',
    feed: 'recent',
    description: 'Astuces maison',
    tags: ['deco', 'diy'],
  }));
  assert.equal(nonDramaRecent.ok, false);

  const validRecent = evaluateDramaCandidate(makeCandidate({
    rawTitle: 'The CEO Secret Wife',
    feed: 'recent',
    tags: ['short drama', 'ceo'],
  }));
  assert.equal(validRecent.ok, true);
});

test('deduplicateDramas prioritizes FR embed > FR external > EN embed > EN external and keeps zh+EngSub', () => {
  assert.ok(scoreDramaLink({ language: 'FR', mode: 'embed' }) > scoreDramaLink({ language: 'FR', mode: 'external' }));
  assert.ok(scoreDramaLink({ language: 'FR', mode: 'external' }) > scoreDramaLink({ language: 'EN', mode: 'embed' }));
  assert.ok(scoreDramaLink({ language: 'EN', mode: 'embed' }) > scoreDramaLink({ language: 'EN', mode: 'external' }));

  const deduped = deduplicateDramas([
    makeCandidate({
      externalId: 'dm:en1',
      rawTitle: 'My Beggar Husband is the Alpha | Full Short Drama | Eng Sub',
      apiLang: 'zh',
      allowEmbed: true,
      url: 'https://www.dailymotion.com/video/en1',
    }),
    makeCandidate({
      externalId: 'dm:fr1',
      rawTitle: '[VF] My Beggar Husband is the Alpha - Full Short Drama',
      apiLang: 'fr',
      allowEmbed: false,
      url: 'https://www.dailymotion.com/video/fr1',
    }),
    makeCandidate({
      externalId: 'dm:es1',
      rawTitle: 'Entre Gigantas | Short Drama Español',
      apiLang: 'es',
      allowEmbed: true,
      url: 'https://www.dailymotion.com/video/es1',
    }),
  ]);

  assert.equal(deduped.length, 1);
  assert.equal(deduped[0].primaryLanguage, 'FR');
  assert.deepEqual(deduped[0].links.map((l) => `${l.language}:${l.mode}`), ['FR:external', 'EN:embed']);
});

test('interleaveBySource alternates Dailymotion and YouTube entries', () => {
  const mixed = interleaveBySource([
    { id: 'd1', metadataSource: 'dailymotion' as const },
    { id: 'd2', metadataSource: 'dailymotion' as const },
    { id: 'd3', metadataSource: 'dailymotion' as const },
    { id: 'y1', metadataSource: 'youtube' as const },
    { id: 'y2', metadataSource: 'youtube' as const },
  ]);
  assert.deepEqual(mixed.map((x) => x.id), ['d1', 'y1', 'd2', 'y2', 'd3']);
});

test('extractDramaGenres and extractDramaYear detect Film/Série, sub-genres, and year', () => {
  assert.equal(
    extractDramaGenres('The Mafia Boss Married a Billionaire Bride', [], false),
    'Short Drama, Film, Romance, Mafia, Billionaire'
  );
  assert.equal(
    extractDramaGenres('Kneel Before the Dragon Queen', [], true),
    'Short Drama, Série, Fantasy'
  );
  assert.equal(extractDramaYear('[VF] Wrong Vows 2026', 1765000000), 2026);
  assert.equal(extractDramaYear('The Night Pardoner', 1767225600), 2026);
});

test('toEmbedUrl converts Dailymotion and YouTube canonical URLs cleanly', () => {
  assert.equal(
    toEmbedUrl('https://www.dailymotion.com/video/xc35h4e'),
    'https://www.dailymotion.com/embed/video/xc35h4e'
  );
  assert.equal(
    toEmbedUrl('https://www.youtube.com/watch?v=PqBWNDtCYGQ'),
    'https://www.youtube.com/embed/PqBWNDtCYGQ'
  );
  assert.equal(
    toEmbedUrl('https://www.youtube.com/playlist?list=PLAiIljcJwBVI'),
    'https://www.youtube.com/embed/videoseries?list=PLAiIljcJwBVI'
  );
  assert.equal(toEmbedUrl('https://example.com/other'), null);
});

test('importDramas is wired into Master Metadata Import index.ts', () => {
  const idxSrc = fs.readFileSync(path.join(DIR, '..', 'src', 'index.ts'), 'utf-8');
  assert.ok(idxSrc.includes('importDramas'));
  assert.ok(idxSrc.includes("run('Drama'"));
});
