# all/gelbooru

- Fichier canonique : `scrapers/webtoons/registry/sources.jsonl`
- Verdict courant : `IGNORE`
- Domaine upstream : `gelbooru.com`
- Derniere revision : `2026-12-24`
- Issue : `#820`
- Archive integrale : `scrapers/webtoons/registry/history/SOURCES_NON_SCRAPPABLES-2026-12-29.md`

## Decision courante

**Resume** : GET / → 200, 3 383 o, server: nginx/1.26.3. Image board organisé par posts et tags : l'upstream Gelbooru.kt transforme des posts/tags en entrées, sans catalogue de séries manga avec chapitres

**Preuve complete** : `GET /` → **200**, **3 383 o**, `server: nginx/1.26.3`. Image board organisé par posts et tags : l'upstream `Gelbooru.kt` transforme des posts/tags en entrées, sans catalogue de séries manga avec chapitres

**Condition de revivification** : Un catalogue de séries manga lisible apparaît

## Historique des detections

### Ligne 939

- Date de contexte : `2026-12-24`
- Issue de contexte : `#820`
- Cellules brutes : `["`all/gelbooru`", "`gelbooru.com`", "IGNORE", "`GET /` → **200**, **3 383 o**, `server: nginx/1.26.3`. Image board organisé par posts et tags : l'upstream `Gelbooru.kt` transforme des posts/tags en entrées, sans catalogue de séries manga avec chapitres", "Un catalogue de séries manga lisible apparaît"]`
