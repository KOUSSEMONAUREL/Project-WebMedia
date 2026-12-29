# fr/solarisscans

- Fichier canonique : `scrapers/webtoons/registry/sources.jsonl`
- Verdict courant : `UNKNOWN`
- Domaine upstream : `solaris-scans.fr`
- Derniere revision : `2026-12-16`
- Issue : `#807`
- Archive integrale : `scrapers/webtoons/registry/history/SOURCES_NON_SCRAPPABLES-2026-12-29.md`

## Decision courante

**Resume** : GET /, GET /manga/ et GET /manga/?sort=popular → 403, 4 551 o, <title>Attention Required! | Cloudflare</title>, server: cloudflare. LIVE_UNVERIFIED: CI challenge, LOCAL_RECHECK: VPNGate

**Preuve complete** : `GET /`, `GET /manga/` et `GET /manga/?sort=popular` → **403**, **4 551 o**, `<title>Attention Required! | Cloudflare</title>`, `server: cloudflare`. `LIVE_UNVERIFIED: CI challenge`, `LOCAL_RECHECK: VPNGate`

**Condition de revivification** : Le catalogue et une fiche série répondent sans défi Cloudflare depuis la CI

## Historique des detections

### Ligne 931

- Date de contexte : `2026-12-16`
- Issue de contexte : `#807`
- Cellules brutes : `["`fr/solarisscans`", "`solaris-scans.fr`", "UNKNOWN", "`GET /`, `GET /manga/` et `GET /manga/?sort=popular` → **403**, **4 551 o**, `<title>Attention Required! | Cloudflare</title>`, `server: cloudflare`. `LIVE_UNVERIFIED: CI challenge`, `LOCAL_RECHECK: VPNGate`", "Le catalogue et une fiche série répondent sans défi Cloudflare depuis la CI"]`
