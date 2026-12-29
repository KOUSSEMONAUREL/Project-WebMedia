# en/oppaistream

- Fichier canonique : `scrapers/webtoons/registry/sources.jsonl`
- Verdict courant : `IGNORE`
- Domaine upstream : `read.oppai.stream`
- Derniere revision : `2026-12-29`
- Issue : `#830`
- Archive integrale : `scrapers/webtoons/registry/history/SOURCES_NON_SCRAPPABLES-2026-12-29.md`

## Decision courante

**Resume** : GET / et GET /manhwa → 200, 1 490 o, <title>HTOK</title>, coquille d'app shorts (siteUrl: https://oppai.stream, shortsUrl, mediaUrl) ; GET /api-search.php?... → 404 ; /js/app.js → 1 767 o, routes /p/:id, /pl/:id, /upload, /@:username…

**Preuve complete** : `GET /` et `GET /manhwa` → **200**, **1 490 o**, `<title>HTOK</title>`, coquille d'app `shorts` (`siteUrl: https://oppai.stream`, `shortsUrl`, `mediaUrl`) ; `GET /api-search.php?...` → **404** ; `/js/app.js` → **1 767 o**, routes `/p/:id`, `/pl/:id`, `/upload`, `/@:username`, aucun catalogue manga. Les sélecteurs upstream `div.in-grid > a` et `/manhwa?m=` sont absents

**Condition de revivification** : L'ancien catalogue/API réapparaît, ou l'upstream cible le nouveau site

## Historique des detections

### Ligne 953

- Date de contexte : `2026-12-29`
- Issue de contexte : `#830`
- Cellules brutes : `["`en/oppaistream`", "`read.oppai.stream`", "IGNORE", "`GET /` et `GET /manhwa` → **200**, **1 490 o**, `<title>HTOK</title>`, coquille d'app `shorts` (`siteUrl: https://oppai.stream`, `shortsUrl`, `mediaUrl`) ; `GET /api-search.php?...` → **404** ; `/js/app.js` → **1 767 o**, routes `/p/:id`, `/pl/:id`, `/upload`, `/@:username`, aucun catalogue manga. Les sélecteurs upstream `div.in-grid > a` et `/manhwa?m=` sont absents", "L'ancien catalogue/API réapparaît, ou l'upstream cible le nouveau site"]`
