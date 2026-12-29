# all/gocomics

- Fichier canonique : `scrapers/webtoons/registry/sources.jsonl`
- Verdict courant : `UNKNOWN`
- Domaine upstream : `www.gocomics.com`
- Derniere revision : `2026-12-16`
- Issue : `#795`
- Archive integrale : `scrapers/webtoons/registry/history/SOURCES_NON_SCRAPPABLES-2026-12-29.md`

## Decision courante

**Resume** : GET / → 403, 6 324 o, <title>We'll Be Right Back</title> (page de maintenance Cloudflare-like), même avec le header RSC: 1 de l'upstream. LIVE_UNVERIFIED: CI challenge, LOCAL_RECHECK: VPNGate

**Preuve complete** : `GET /` → **403**, **6 324 o**, `<title>We'll Be Right Back</title>` (page de maintenance Cloudflare-like), même avec le header `RSC: 1` de l'upstream. `LIVE_UNVERIFIED: CI challenge`, `LOCAL_RECHECK: VPNGate`

**Condition de revivification** : Le catalogue / et une fiche accessible sans la page « We'll Be Right Back » depuis la CI

## Historique des detections

### Ligne 913

- Date de contexte : `2026-12-16`
- Issue de contexte : `#795`
- Cellules brutes : `["`all/gocomics`", "`www.gocomics.com`", "UNKNOWN", "`GET /` → **403**, **6 324 o**, `<title>We'll Be Right Back</title>` (page de maintenance Cloudflare-like), même avec le header `RSC: 1` de l'upstream. `LIVE_UNVERIFIED: CI challenge`, `LOCAL_RECHECK: VPNGate`", "Le catalogue `/` et une fiche accessible sans la page « We'll Be Right Back » depuis la CI"]`
