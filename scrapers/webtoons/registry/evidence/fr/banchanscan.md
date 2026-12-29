# fr/banchanscan

- Fichier canonique : `scrapers/webtoons/registry/sources.jsonl`
- Verdict courant : `UNKNOWN`
- Domaine upstream : `banchanscan.fr`
- Derniere revision : `2026-12-29`
- Issue : `#830`
- Archive integrale : `scrapers/webtoons/registry/history/SOURCES_NON_SCRAPPABLES-2026-12-29.md`

## Decision courante

**Resume** : GET / → 403, 4 965 o, <title>Just a moment...</title>, cf-mitigated: challenge, server: cloudflare ; www.banchanscan.fr ne résout pas (curl: (6)). LIVE_UNVERIFIED: CI challenge

**Preuve complete** : `GET /` → **403**, **4 965 o**, `<title>Just a moment...</title>`, `cf-mitigated: challenge`, `server: cloudflare` ; `www.banchanscan.fr` ne résout pas (`curl: (6)`). `LIVE_UNVERIFIED: CI challenge`

**Condition de revivification** : Le catalogue répond sans challenge Cloudflare depuis la CI

## Historique des detections

### Ligne 963

- Date de contexte : `2026-12-29`
- Issue de contexte : `#830`
- Cellules brutes : `["`fr/banchanscan`", "`banchanscan.fr`", "UNKNOWN", "`GET /` → **403**, **4 965 o**, `<title>Just a moment...</title>`, `cf-mitigated: challenge`, `server: cloudflare` ; `www.banchanscan.fr` ne résout pas (`curl: (6)`). `LIVE_UNVERIFIED: CI challenge`", "Le catalogue répond sans challenge Cloudflare depuis la CI"]`

## Recheck local 2026-12-29

- `GET /`, `/manga/`, `/catalogue/` → **403**, corps `Your request was blocked.`, en-têtes Cloudflare (classement sonde `OUI (Cloudflare, HTTP 403)`).
- Aucun interceptor anti-bot dans l'upstream `fr/banchanscan`. Source non portée ; verdict `UNKNOWN` maintenu faute de sonde `CHALLENGE` exploitable par le gate.
