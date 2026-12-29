# en/hotcomics

- Fichier canonique : `scrapers/webtoons/registry/sources.jsonl`
- Verdict courant : `UNKNOWN`
- Domaine upstream : `hotcomics.io`
- Derniere revision : `2026-11-25`
- Issue : `#721`
- Archive integrale : `scrapers/webtoons/registry/history/SOURCES_NON_SCRAPPABLES-2026-12-29.md`

## Decision courante

**Resume** : GET /en → 403, 5 547 o, <title>Just a moment...</title> ; GET /en/new → 403, 5 581 o ; en-têtes cf-mitigated: challenge et server: cloudflare sur les deux. Le cookie hc_vfs=Y de l'upstream ne change rien. LIVE_UNVERIFIED: CI challenge…

**Preuve complete** : `GET /en` → **403**, **5 547 o**, `<title>Just a moment...</title>` ; `GET /en/new` → **403**, **5 581 o** ; en-têtes `cf-mitigated: challenge` et `server: cloudflare` sur les deux. Le cookie `hc_vfs=Y` de l'upstream ne change rien. `LIVE_UNVERIFIED: CI challenge`, `LOCAL_RECHECK: VPNGate`

**Condition de revivification** : Un GET sans navigateur rend le catalogue /en ou /en/new

## Historique des detections

### Ligne 848

- Date de contexte : `2026-11-25`
- Issue de contexte : `#721`
- Cellules brutes : `["`en/hotcomics`", "`hotcomics.io`", "UNKNOWN", "`GET /en` → **403**, **5 547 o**, `<title>Just a moment...</title>` ; `GET /en/new` → **403**, **5 581 o** ; en-têtes `cf-mitigated: challenge` et `server: cloudflare` sur les deux. Le cookie `hc_vfs=Y` de l'upstream ne change rien. `LIVE_UNVERIFIED: CI challenge`, `LOCAL_RECHECK: VPNGate`", "Un `GET` sans navigateur rend le catalogue `/en` ou `/en/new`"]`
