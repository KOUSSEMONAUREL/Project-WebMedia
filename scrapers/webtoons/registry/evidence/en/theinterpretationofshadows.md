# en/theinterpretationofshadows

- Fichier canonique : `scrapers/webtoons/registry/sources.jsonl`
- Verdict courant : `IGNORE`
- Domaine upstream : `tioscomic.com`
- Derniere revision : `2026-12-24`
- Issue : `#820`
- Archive integrale : `scrapers/webtoons/registry/history/SOURCES_NON_SCRAPPABLES-2026-12-29.md`

## Decision courante

**Resume** : GET / → 200, 90 888 o. L'upstream ne retourne qu'une seule fiche codée en dur, ne cherche que ce titre et ne supporte pas latest

**Preuve complete** : `GET /` → **200**, **90 888 o**. L'upstream ne retourne qu'une seule fiche codée en dur, ne cherche que ce titre et ne supporte pas `latest`

**Condition de revivification** : Le site expose un catalogue multi-séries avec recherche

## Historique des detections

### Ligne 941

- Date de contexte : `2026-12-24`
- Issue de contexte : `#820`
- Cellules brutes : `["`en/theinterpretationofshadows`", "`tioscomic.com`", "IGNORE", "`GET /` → **200**, **90 888 o**. L'upstream ne retourne qu'une seule fiche codée en dur, ne cherche que ce titre et ne supporte pas `latest`", "Le site expose un catalogue multi-séries avec recherche"]`
