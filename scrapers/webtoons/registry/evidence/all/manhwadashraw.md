# all/manhwadashraw

- Fichier canonique : `scrapers/webtoons/registry/sources.jsonl`
- Verdict courant : `BLOCKED`
- Domaine upstream : `manhwa-raw.com`
- Derniere revision : `2026-12-29`
- Issue : `#830`
- Archive integrale : `scrapers/webtoons/registry/history/SOURCES_NON_SCRAPPABLES-2026-12-29.md`

## Decision courante

**Resume** : GET / → 403, 5 008 o, <title>Just a moment...</title>, cf-mitigated: challenge, server: cloudflare ; challenge Cloudflare persistant en CI et localement. Anti-bot standard, pas site mort. LOCAL_RECHECK: 403 Cloudflare

**Preuve complete** : `GET /` → **403**, **5 008 o**, `<title>Just a moment...</title>`, `cf-mitigated: challenge`, `server: cloudflare`. Challenge Cloudflare persistant en CI et localement ; aucun catalogue rendu. `LOCAL_RECHECK: 403 Cloudflare`, `LIVE_UNVERIFIED: CI challenge`

**Condition de revivification** : Le catalogue et les fiches répondent sans challenge Cloudflare depuis la CI

## Historique des detections

### Ligne 737

- Date de contexte : `2026-10-18`
- Issue de contexte : `#486`
- Cellules brutes : `["`all/manhwadashraw`", "`manhwa-raw.com`", "UNKNOWN", "`403` + **5 202 o**, `<title>Just a moment...</title>`, `server: cloudflare` et **`cf-mitigated: challenge`**, identique via WARP et sans tunnel", "idem"]`

### Ligne 884

- Date de contexte : `2026-12-12`
- Issue de contexte : `#786`
- Cellules brutes : `["`all/manhwadashraw`", "`manhwa-raw.com`", "UNKNOWN", "`GET /` → **403**, **4 812 o**, `<title>Just a moment...</title>`, `cf-mitigated: challenge`, `server: cloudflare`. `LIVE_UNVERIFIED: CI challenge`, `LOCAL_RECHECK: VPNGate`", "Un `GET` sans navigateur rend le catalogue depuis la CI"]`
