# en/alphamanga

- Fichier canonique : `scrapers/webtoons/registry/sources.jsonl`
- Verdict courant : `UNKNOWN`
- Domaine upstream : `www.alpha-manga.com`
- Derniere revision : `2026-12-12`
- Issue : `#786`
- Archive integrale : `scrapers/webtoons/registry/history/SOURCES_NON_SCRAPPABLES-2026-12-29.md`

## Decision courante

**Resume** : GET /manga/search.json?query=&page=1 → 202, 0 o, x-amzn-waf-action: challenge, server: CloudFront. La page HTML répond 200, mais l'API de catalogue est bloquée par AWS WAF. LIVE_UNVERIFIED: CI challenge, LOCAL_RECHECK: VPNGate

**Preuve complete** : `GET /manga/search.json?query=&page=1` → **202**, **0 o**, `x-amzn-waf-action: challenge`, `server: CloudFront`. La page HTML répond **200**, mais l'API de catalogue est bloquée par AWS WAF. `LIVE_UNVERIFIED: CI challenge`, `LOCAL_RECHECK: VPNGate`

**Condition de revivification** : L'API search.json répond en JSON sans challenge AWS WAF depuis la CI

## Historique des detections

### Ligne 887

- Date de contexte : `2026-12-12`
- Issue de contexte : `#786`
- Cellules brutes : `["`en/alphamanga`", "`www.alpha-manga.com`", "UNKNOWN", "`GET /manga/search.json?query=&page=1` → **202**, **0 o**, `x-amzn-waf-action: challenge`, `server: CloudFront`. La page HTML répond **200**, mais l'API de catalogue est bloquée par AWS WAF. `LIVE_UNVERIFIED: CI challenge`, `LOCAL_RECHECK: VPNGate`", "L'API `search.json` répond en JSON sans challenge AWS WAF depuis la CI"]`
