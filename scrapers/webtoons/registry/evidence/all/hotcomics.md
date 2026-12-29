# all/hotcomics

- Fichier canonique : `scrapers/webtoons/registry/sources.jsonl`
- Verdict courant : `UNKNOWN`
- Domaine upstream : `hotcomics.io`
- Derniere revision : `2026-11-30`
- Issue : `#745`
- Archive integrale : `scrapers/webtoons/registry/history/SOURCES_NON_SCRAPPABLES-2026-12-29.md`

## Decision courante

**Resume** : L'upstream a déplacé en/hotcomics vers all/hotcomics. GET /en/ranking → 403, 5 593 o, <title>Just a moment...</title> ; GET /en/new → 403, 5 581 o, même défi Cloudflare. LIVE_UNVERIFIED: CI challenge, LOCAL_RECHECK: VPNGate

**Preuve complete** : L'upstream a déplacé `en/hotcomics` vers `all/hotcomics`. `GET /en/ranking` → **403**, **5 593 o**, `<title>Just a moment...</title>` ; `GET /en/new` → **403**, **5 581 o**, même défi Cloudflare. `LIVE_UNVERIFIED: CI challenge`, `LOCAL_RECHECK: VPNGate`

**Condition de revivification** : Un GET sans navigateur rend le catalogue /en/ranking ou /en/new

## Historique des detections

### Ligne 865

- Date de contexte : `2026-11-30`
- Issue de contexte : `#745`
- Cellules brutes : `["`all/hotcomics`", "`hotcomics.io`", "UNKNOWN", "L'upstream a déplacé `en/hotcomics` vers `all/hotcomics`. `GET /en/ranking` → **403**, **5 593 o**, `<title>Just a moment...</title>` ; `GET /en/new` → **403**, **5 581 o**, même défi Cloudflare. `LIVE_UNVERIFIED: CI challenge`, `LOCAL_RECHECK: VPNGate`", "Un `GET` sans navigateur rend le catalogue `/en/ranking` ou `/en/new`"]`
