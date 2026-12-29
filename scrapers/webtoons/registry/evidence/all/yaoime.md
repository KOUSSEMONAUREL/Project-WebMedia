# all/yaoime

- Fichier canonique : `scrapers/webtoons/registry/sources.jsonl`
- Verdict courant : `RETIRE`
- Domaine upstream : `yaoi.me`
- Derniere revision : `2026-12-24`
- Issue : `#820`
- Archive integrale : `scrapers/webtoons/registry/history/SOURCES_NON_SCRAPPABLES-2026-12-29.md`

## Decision courante

**Resume** : /browse reste 403 Cloudflare (5 394 o, cf-mitigated: challenge), mais /rankings?page=N, /api/series-search?q= et /series/<id> répondent sans challenge avec un catalogue exploitable ; gate live OK (popular 50, latest 60, search 1, chapitres…

**Preuve complete** : Revu le **2026-12-24** (issue #820), en IPv4 (`curl -4`, UA Chrome, sans tunnel) : `/browse` reste `403` Cloudflare (`5 394 o`, `cf-mitigated: challenge`), mais `/rankings?page=N`, `/api/series-search?q=` et `/series/<id>` répondent sans challenge avec un catalogue exploitable ; gate live OK (popular 50, latest 60, search 1, chapitres 1341, pages 70). Port `all/yaoime.ts` livré. Ancienne preuve : `GET /browse?langs=en&sort=popular&dir=desc` → **403**, **5 394 o**, `<title>Just a moment...</title>`, `cf-mitigated: challenge`, `server: cloudflare`. `LIVE_UNVERIFIED: CI challenge` levé

**Condition de revivification** : n/a — source rouverte, port .ts livré le 2026-12-24

## Historique des detections

### Ligne 918

- Date de contexte : `2026-12-16`
- Issue de contexte : `#795`
- Cellules brutes : `["`all/yaoime`", "`yaoi.me`", "RETIRÉ", "Revu le **2026-12-24** (issue #820), en IPv4 (`curl -4`, UA Chrome, sans tunnel) : `/browse` reste `403` Cloudflare (`5 394 o`, `cf-mitigated: challenge`), mais `/rankings?page=N`, `/api/series-search?q=` et `/series/<id>` répondent sans challenge avec un catalogue exploitable ; gate live OK (popular 50, latest 60, search 1, chapitres 1341, pages 70). Port `all/yaoime.ts` livré. Ancienne preuve : `GET /browse?langs=en&sort=popular&dir=desc` → **403**, **5 394 o**, `<title>Just a moment...</title>`, `cf-mitigated: challenge`, `server: cloudflare`. `LIVE_UNVERIFIED: CI challenge` levé", "n/a — source rouverte, port `.ts` livré le 2026-12-24"]`
