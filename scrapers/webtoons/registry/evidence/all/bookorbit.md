# all/bookorbit

- Fichier canonique : `scrapers/webtoons/registry/sources.jsonl`
- Verdict courant : `IGNORE`
- Domaine upstream : `http://127.0.0.1:3000`
- Derniere revision : `2026-12-16`
- Issue : `#795`
- Archive integrale : `scrapers/webtoons/registry/history/SOURCES_NON_SCRAPPABLES-2026-12-29.md`

## Decision courante

**Resume** : build.gradle.kts déclare custom("http://127.0.0.1:3000") : serveur auto-hébergé sur la boucle locale, aucune URL publique

**Preuve complete** : `build.gradle.kts` déclare `custom("http://127.0.0.1:3000")` : serveur auto-hébergé sur la boucle locale, aucune URL publique

**Condition de revivification** : n/a, instance locale configurée par l'utilisateur

## Historique des detections

### Ligne 904

- Date de contexte : `2026-12-16`
- Issue de contexte : `#795`
- Cellules brutes : `["`all/bookorbit`", "`http://127.0.0.1:3000`", "IGNORE", "`build.gradle.kts` déclare `custom(\"http://127.0.0.1:3000\")` : serveur auto-hébergé sur la boucle locale, aucune URL publique", "n/a, instance locale configurée par l'utilisateur"]`
