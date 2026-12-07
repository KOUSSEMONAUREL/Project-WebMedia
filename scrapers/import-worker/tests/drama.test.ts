import test from 'node:test';
import assert from 'node:assert/strict';
import {
  cleanDramaTitle,
  deduplicateDramas,
  detectLanguage,
  evaluateDramaCandidate,
  scoreDramaLink,
  toEmbedUrl,
  type DramaCandidate,
} from '../src/importers/drama';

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

test('detectLanguage recognizes FR without [VF] tag and separates OTHER languages', () => {
  assert.equal(detectLanguage('Humilié au mariage, ce pauvre ouvrier est un trillionnaire caché', ''), 'FR');
  assert.equal(detectLanguage("Enceinte et quittée, elle épouse un PDG par vengeance", ''), 'FR');
  assert.equal(detectLanguage('The Secret Billionaire Full Drama', 'en'), 'EN');
  assert.equal(detectLanguage('Entre Gigantas | Serie Completa | Short Drama Español', 'es'), 'OTHER');
  assert.equal(detectLanguage('Acima das nuvens, ele me escolheu', 'pt'), 'OTHER');
});

test('evaluateDramaCandidate rejects .mp4 filenames, recent non-dramas, and generic titles', () => {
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

  const generic = evaluateDramaCandidate(makeCandidate({ rawTitle: 'Short Drama 353 | Full Short Drama (Eng Sub)' }));
  assert.equal(generic.ok, false);

  const shortTrailer = evaluateDramaCandidate(makeCandidate({ rawTitle: 'Bande-annonce VF', durationSec: 120 }));
  assert.equal(shortTrailer.ok, false);
});

test('deduplicateDramas prioritizes FR embed > FR external > EN embed > EN external and drops OTHER-only', () => {
  assert.ok(scoreDramaLink({ language: 'FR', mode: 'embed' }) > scoreDramaLink({ language: 'FR', mode: 'external' }));
  assert.ok(scoreDramaLink({ language: 'FR', mode: 'external' }) > scoreDramaLink({ language: 'EN', mode: 'embed' }));
  assert.ok(scoreDramaLink({ language: 'EN', mode: 'embed' }) > scoreDramaLink({ language: 'EN', mode: 'external' }));

  const deduped = deduplicateDramas([
    makeCandidate({
      externalId: 'dm:en1',
      rawTitle: 'My Beggar Husband is the Alpha | Full Short Drama',
      apiLang: 'en',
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
