# en/visionhaze

- Fichier canonique : `scrapers/webtoons/registry/sources.jsonl`
- Verdict courant : `BLOCKED`
- Domaine upstream : `www.visionhaze.com`
- Derniere revision : `2026-12-29`
- Issue : `#830`
- Archive integrale : `scrapers/webtoons/registry/history/SOURCES_NON_SCRAPPABLES-2026-12-29.md`

## Decision courante

**Resume** : GET / → 403, 5 104 o, <title>Just a moment...</title>, cf-mitigated: challenge, server: cloudflare ; challenge Cloudflare persistant. Anti-bot standard, pas site mort. LOCAL_RECHECK: challenge Cloudflare

**Preuve complete** : `GET /` → **403**, **5 104 o**, `<title>Just a moment...</title>`, `cf-mitigated: challenge`, `server: cloudflare`. Challenge Cloudflare persistant en CI et localement ; aucun catalogue rendu. `LOCAL_RECHECK: challenge Cloudflare`, `LIVE_UNVERIFIED: CI challenge`

**Condition de revivification** : GET / et /archive/ répondent sans challenge Cloudflare depuis la CI

## Historique des detections

### Ligne (nouvelle source) 2026-12-29

- Date de contexte : `2026-12-29`
- Issue de contexte : `#830`
- Cellules brutes : `["`en/visionhaze`", "`www.visionhaze.com`", "BLOCKED", "`GET /` → **403**, **5 116 o**, `<title>Just a moment...</title>`, `cf-mitigated: challenge`, `server: cloudflare`", "GET / et /archive/ répondent sans challenge Cloudflare depuis la CI"]`
