# en/batcave

- Fichier canonique : `scrapers/webtoons/registry/sources.jsonl`
- Verdict courant : `IGNORE`
- Domaine upstream : `batcave.biz`
- Derniere revision : `2027-01-02`
- Issue : `#847`
- Archive integrale : `scrapers/webtoons/registry/history/SOURCES_NON_SCRAPPABLES-2026-12-29.md`

## Decision courante

**Resume** : GET /, /comics, /api/comics, /series → 404 sur /_c?t=... (21 732 o, challenge DLE Guard JavaScript) ; upstream ouvre catalogue et fiches via runWebView qui attend la fin du challenge /_c

**Preuve complete** : `GET /`, `/comics`, `/api/comics`, `/series` → **404** (~21 732 o) après redirection vers `https://batcave.biz/_c?t=...&u=...`, page de challenge JavaScript DLE Guard (`noindex,nofollow`, titre vide). L'upstream `BatCave.kt` passe par `runWebView` et son `pageScript` attend la résolution de `/_c` (`location.pathname.startsWith('/_c')`) avant de lire le catalogue ou la fiche.

**Condition de revivification** : Un GET HTTP simple rend le catalogue sans challenge JavaScript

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

## Recheck upstream 2027-01-02

- Issue `#847` (NOUVEAU upstream, delta 02/01/2027) : `GET https://batcave.biz`, `/comics`, `/api/comics`, `/series` → **404** et redirection vers `/_c?t=...` (challenge DLE Guard JavaScript, ~21 732 o), `server: cloudflare`.
- Upstream `BatCave.kt` (main) : `openPage` passe par `runWebView`; `pageScript` attend que la page guard `/_c` se résolve et vérifie `location.pathname.startsWith('/_c')` avant de retourner le HTML. Le catalogue et les fiches exigent donc un moteur navigateur.
- Verdict passé de `UNKNOWN` à `IGNORE` (source non scrapable en HTTP simple).
