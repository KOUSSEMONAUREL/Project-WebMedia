# en/xomanga

- Fichier canonique : `scrapers/webtoons/registry/sources.jsonl`
- Verdict courant : `UNKNOWN`
- Domaine upstream : `www.xomanga.site`
- Derniere revision : `2026-12-29`
- Issue : `#830`
- Archive integrale : `scrapers/webtoons/registry/history/SOURCES_NON_SCRAPPABLES-2026-12-29.md`

## Decision courante

**Resume** : GET https://www.xomanga.site/index.json → 403, 5 662 o, <title>Just a moment...</title>, cf-mitigated: challenge, server: cloudflare. Le site répond sans challenge hors plage CI (section du 2026-10-04). LIVE_UNVERIFIED: CI challenge

**Preuve complete** : `GET https://www.xomanga.site/index.json` → **403**, **5 662 o**, `<title>Just a moment...</title>`, `cf-mitigated: challenge`, `server: cloudflare`. Le site répond sans challenge hors plage CI (section du 2026-10-04). `LIVE_UNVERIFIED: CI challenge`

**Condition de revivification** : L'API ou le catalogue répond sans challenge Cloudflare depuis la CI

## Historique des detections

### Ligne 965

- Date de contexte : `2026-12-29`
- Issue de contexte : `#830`
- Cellules brutes : `["`en/xomanga`", "`www.xomanga.site`", "UNKNOWN", "`GET https://www.xomanga.site/index.json` → **403**, **5 662 o**, `<title>Just a moment...</title>`, `cf-mitigated: challenge`, `server: cloudflare`. Le site répond sans challenge hors plage CI (section du 2026-10-04). `LIVE_UNVERIFIED: CI challenge`", "L'API ou le catalogue répond sans challenge Cloudflare depuis la CI"]`
