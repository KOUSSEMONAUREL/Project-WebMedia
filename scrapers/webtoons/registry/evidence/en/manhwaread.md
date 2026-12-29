# en/manhwaread

- Fichier canonique : `scrapers/webtoons/registry/sources.jsonl`
- Verdict courant : `BLOCKED`
- Domaine upstream : `manhwaread.com`
- Derniere revision : `2026-12-29`
- Issue : `#830`
- Archive integrale : `scrapers/webtoons/registry/history/SOURCES_NON_SCRAPPABLES-2026-12-29.md`

## Decision courante

**Resume** : GET https://manhwaread.com/api/manga?page=1 → 403, 5 086 o, <title>Just a moment...</title>, cf-mitigated: challenge, server: cloudflare ; challenge Cloudflare persistant en CI et localement. Anti-bot standard, pas site mort. LOCAL_RECHECK: 403 Cloudflare

**Preuve complete** : `GET https://manhwaread.com/api/manga?page=1` → **403**, **5 086 o**, `<title>Just a moment...</title>`, `cf-mitigated: challenge`, `server: cloudflare`. Challenge Cloudflare persistant en CI et localement ; aucun JSON rendu. `LOCAL_RECHECK: 403 Cloudflare`, `LIVE_UNVERIFIED: CI challenge`

**Condition de revivification** : L'API ou le catalogue répondent sans challenge Cloudflare depuis la CI

## Historique des detections

### Ligne 964

- Date de contexte : `2026-12-29`
- Issue de contexte : `#830`
- Cellules brutes : `["`en/manhwaread`", "`manhwaread.com`, `manhwaread.org`", "UNKNOWN", "`GET https://manhwaread.com/api/manga?page=1` → **403**, **5 050 o**, `<title>Just a moment...</title>`, `cf-mitigated: challenge`, `server: cloudflare`. `LIVE_UNVERIFIED: CI challenge`", "L'API ou le catalogue répond sans challenge Cloudflare depuis la CI"]`
