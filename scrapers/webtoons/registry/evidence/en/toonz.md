# en/toonz

- Fichier canonique : `scrapers/webtoons/registry/sources.jsonl`
- Verdict courant : `BLOCKED`
- Domaine upstream : `toonz.to`
- Derniere revision : `2026-10-22`
- Issue : `#500`
- Archive integrale : `scrapers/webtoons/registry/history/SOURCES_NON_SCRAPPABLES-2026-12-29.md`

## Decision courante

**Resume** : /manga/most-popular → 403 + 5 677 o, <title>Just a moment...</title>, server: cloudflare et cf-mitigated: challenge ; la home / répond 200 (190 903 o) tantôt, tantôt le défi — blocage instable, en amont d'un catalogue /manga/... servi…

**Preuve complete** : `/manga/most-popular` → `403` + **5 677 o**, `<title>Just a moment...</title>`, `server: cloudflare` et **`cf-mitigated: challenge`** ; la home `/` répond `200` (190 903 o) tantôt, tantôt le défi — blocage instable, en amont d'un catalogue `/manga/...` servi parfois. Le jour du cycle upstream (2026-10-22), le moniteur a aussi reçu `403` sur `/` et `/manga/most-popular`

**Condition de revivification** : Un GET sans navigateur rend le catalogue /manga/most-popular lisible

## Historique des detections

### Ligne 758

- Date de contexte : `2026-10-23`
- Issue de contexte : `#500`
- Cellules brutes : `["`en/toonz`", "`toonz.to`", "BLOCKED", "`/manga/most-popular` → `403` + **5 677 o**, `<title>Just a moment...</title>`, `server: cloudflare` et **`cf-mitigated: challenge`** ; la home `/` répond `200` (190 903 o) tantôt, tantôt le défi — blocage instable, en amont d'un catalogue `/manga/...` servi parfois. Le jour du cycle upstream (2026-10-22), le moniteur a aussi reçu `403` sur `/` et `/manga/most-popular`", "Un `GET` sans navigateur rend le catalogue `/manga/most-popular` lisible"]`
