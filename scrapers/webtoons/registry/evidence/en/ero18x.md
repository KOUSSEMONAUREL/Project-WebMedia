# en/ero18x

- Fichier canonique : `scrapers/webtoons/registry/sources.jsonl`
- Verdict courant : `BLOCKED`
- Domaine upstream : `ero18x.com`
- Derniere revision : `2026-12-29`
- Issue : `#830`
- Archive integrale : `scrapers/webtoons/registry/history/SOURCES_NON_SCRAPPABLES-2026-12-29.md`

## Decision courante

**Resume** : GET / → 403, 4 994 o, <title>Just a moment...</title>, cf-mitigated: challenge, server: cloudflare ; challenge Cloudflare persistant en CI et localement. Anti-bot standard, pas site mort. LOCAL_RECHECK: 403 Cloudflare

**Preuve complete** : `GET /` → **403**, **4 994 o**, `<title>Just a moment...</title>`, `cf-mitigated: challenge`, `server: cloudflare`. Challenge Cloudflare persistant en CI et localement ; aucun catalogue rendu. `LOCAL_RECHECK: 403 Cloudflare`, `LIVE_UNVERIFIED: CI challenge`

**Condition de revivification** : Le catalogue et les fiches répondent sans challenge Cloudflare depuis la CI

## Historique des detections

### Ligne 885

- Date de contexte : `2026-12-12`
- Issue de contexte : `#786`
- Cellules brutes : `["`en/ero18x`", "`ero18x.com`", "UNKNOWN", "`GET /` → **403**, **4 799 o**, `<title>Just a moment...</title>`, `cf-mitigated: challenge`, `server: cloudflare`. `LIVE_UNVERIFIED: CI challenge`, `LOCAL_RECHECK: VPNGate`", "Un `GET` sans navigateur rend le catalogue depuis la CI"]`
