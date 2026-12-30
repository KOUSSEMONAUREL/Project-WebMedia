# en/batcave

- Fichier canonique : `scrapers/webtoons/registry/sources.jsonl`
- Verdict courant : `UNKNOWN`
- Domaine upstream : `batcave.biz`
- Derniere revision : `2026-10-18`
- Issue : `#486`
- Archive integrale : `scrapers/webtoons/registry/history/SOURCES_NON_SCRAPPABLES-2026-12-29.md`

## Decision courante

**Resume** : 403 + 5 284 o, <title>Just a moment...</title>, server: cloudflare et cf-mitigated: challenge, identique via WARP et sans tunnel

**Preuve complete** : `403` + **5 284 o**, `<title>Just a moment...</title>`, `server: cloudflare` et **`cf-mitigated: challenge`**, identique via WARP et sans tunnel

**Condition de revivification** : Un GET sans navigateur rend le catalogue depuis la CI

## Historique des detections

### Ligne 738

- Date de contexte : `2026-10-18`
- Issue de contexte : `#486`
- Cellules brutes : `["`en/batcave`", "`batcave.biz`", "UNKNOWN", "`403` + **5 284 o**, `<title>Just a moment...</title>`, `server: cloudflare` et **`cf-mitigated: challenge`**, identique via WARP et sans tunnel", "idem"]`

## Recheck local 2026-12-29

- `GET /`, `/manga/`, `/series`, `/genre/all` → **403**, corps `403 Forbidden`, `server: cloudflare` (classement sonde `OUI (Cloudflare, HTTP 403)`) ; challenge Cloudflare déjà constaté en CI.
- L'upstream `en/batcave` embarque `BatCave.kt`, `Filters.kt`, `Dto.kt` et `DleGuardResolver.kt` (résolveur DLE). Source non portée ; verdict `UNKNOWN` maintenu faute de sonde `CHALLENGE` exploitable par le gate.

## Recheck local 2026-12-30

- `GET https://batcave.biz` → **302** vers `/_c?t=...` (challenge DLE Guard), `server: cloudflare` ; challenge anti-bot déjà constaté en CI le 30/12/2026 (`OUI (Cloudflare, HTTP 404)`).
- Upstream `en/batcave` inchangé sur le principe : `BatCave.kt` utilise `DleGuardResolver` et une synchronisation WebView. Source non portée ; verdict `UNKNOWN` maintenu.
