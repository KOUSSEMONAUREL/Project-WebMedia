# en/comicimanga

- Fichier canonique : `scrapers/webtoons/registry/sources.jsonl`
- Verdict courant : `IGNORE`
- Domaine upstream : `manga.comici.jp`
- Derniere revision : `2026-12-29`
- Issue : `#830`
- Archive integrale : `scrapers/webtoons/registry/history/SOURCES_NON_SCRAPPABLES-2026-12-29.md`

## Decision courante

**Resume** : GET / et /series/list/up → 200, 4 412 o, coquille « comici MANGA » avec le message « This service is restricted in your region and unable to use » ; aucun catalogue ni fiche accessible hors région.

**Preuve complete** : `GET /` et `GET /series/list/up` → **200**, **4 412 o**, coquille `comici MANGA` avec le message `This service is restricted in your region and unable to use.` Aucun catalogue ni fiche accessible depuis cette région ; le service est restreint géographiquement.

**Condition de revivification** : Le service Comici Manga expose catalogue et fiches sans restriction régionale

## Historique des detections

### Ligne (nouvelle source) 2026-12-29

- Date de contexte : `2026-12-29`
- Issue de contexte : `#830`
- Cellules brutes : `["`en/comicimanga`", "`manga.comici.jp`", "IGNORE", "`GET /` et `GET /series/list/up` → **200**, **4 412 o**, message « This service is restricted in your region and unable to use »", "Le service Comici Manga expose catalogue et fiches sans restriction régionale"]`
