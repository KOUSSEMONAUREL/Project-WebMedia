# all/stashapp

- Fichier canonique : `scrapers/webtoons/registry/sources.jsonl`
- Verdict courant : `IGNORE`
- Domaine upstream : `http://localhost:9999`
- Derniere revision : `2026-12-16`
- Issue : `#795`
- Archive integrale : `scrapers/webtoons/registry/history/SOURCES_NON_SCRAPPABLES-2026-12-29.md`

## Decision courante

**Resume** : build.gradle.kts cible custom("http://localhost:9999") ; médiathèque locale interrogée en GraphQL, pas de catalogue public

**Preuve complete** : `build.gradle.kts` cible `custom("http://localhost:9999")` ; médiathèque locale interrogée en GraphQL, pas de catalogue public

**Condition de revivification** : n/a, instance locale configurée par l'utilisateur

## Historique des detections

### Ligne 907

- Date de contexte : `2026-12-16`
- Issue de contexte : `#795`
- Cellules brutes : `["`all/stashapp`", "`http://localhost:9999`", "IGNORE", "`build.gradle.kts` cible `custom(\"http://localhost:9999\")` ; médiathèque locale interrogée en GraphQL, pas de catalogue public", "n/a, instance locale configurée par l'utilisateur"]`
