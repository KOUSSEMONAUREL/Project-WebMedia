# fr/yureiscan

- Fichier canonique : `scrapers/webtoons/registry/sources.jsonl`
- Verdict courant : `BLOCKED`
- Domaine upstream : `yurei-scan.fr`
- Derniere revision : `2026-12-29`
- Issue : `#830`
- Archive integrale : `scrapers/webtoons/registry/history/SOURCES_NON_SCRAPPABLES-2026-12-29.md`

## Decision courante

**Resume** : GET / et GET /manga_list → 403, 5 662 o, <title>Attention Required! | Cloudflare</title>, server: cloudflare ; challenge Cloudflare persistant. Anti-bot standard, pas site mort. LOCAL_RECHECK: challenge Cloudflare

**Preuve complete** : `GET /` et `GET /manga_list` → **403**, **5 662 o**, `<title>Attention Required! | Cloudflare</title>`, `server: cloudflare`. Challenge Cloudflare persistant en CI et localement ; aucun catalogue rendu. `LOCAL_RECHECK: challenge Cloudflare`, `LIVE_UNVERIFIED: CI challenge`

**Condition de revivification** : Le catalogue et une fiche répondent sans challenge Cloudflare depuis la CI

## Historique des detections

### Ligne 962

- Date de contexte : `2026-12-29`
- Issue de contexte : `#830`
- Cellules brutes : `["`fr/yureiscan`", "`yurei-scan.fr`", "UNKNOWN", "`GET /` et `GET /manga_list` → **403**, **5 663 o**, `<title>Attention Required! | Cloudflare</title>`, `server: cloudflare`. `LIVE_UNVERIFIED: CI challenge`", "Le catalogue et une fiche répondent sans challenge Cloudflare depuis la CI"]`
