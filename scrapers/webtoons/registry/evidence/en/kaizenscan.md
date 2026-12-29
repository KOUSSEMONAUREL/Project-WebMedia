# en/kaizenscan

- Fichier canonique : `scrapers/webtoons/registry/sources.jsonl`
- Verdict courant : `UNKNOWN`
- Domaine upstream : `kaizenscan.com`
- Derniere revision : `2026-12-12`
- Issue : `#786`
- Archive integrale : `scrapers/webtoons/registry/history/SOURCES_NON_SCRAPPABLES-2026-12-29.md`

## Decision courante

**Resume** : GET / → 403, 4 808 o, <title>Just a moment...</title>, cf-mitigated: challenge, server: cloudflare. LIVE_UNVERIFIED: CI challenge, LOCAL_RECHECK: VPNGate

**Preuve complete** : `GET /` → **403**, **4 808 o**, `<title>Just a moment...</title>`, `cf-mitigated: challenge`, `server: cloudflare`. `LIVE_UNVERIFIED: CI challenge`, `LOCAL_RECHECK: VPNGate`

**Condition de revivification** : Un GET sans navigateur rend le catalogue depuis la CI

## Historique des detections

### Ligne 886

- Date de contexte : `2026-12-12`
- Issue de contexte : `#786`
- Cellules brutes : `["`en/kaizenscan`", "`kaizenscan.com`", "UNKNOWN", "`GET /` → **403**, **4 808 o**, `<title>Just a moment...</title>`, `cf-mitigated: challenge`, `server: cloudflare`. `LIVE_UNVERIFIED: CI challenge`, `LOCAL_RECHECK: VPNGate`", "Un `GET` sans navigateur rend le catalogue depuis la CI"]`
