# en/omoi

- Fichier canonique : `scrapers/webtoons/registry/sources.jsonl`
- Verdict courant : `UNKNOWN`
- Domaine upstream : `www.omoi.com`
- Derniere revision : `2026-12-29`
- Issue : `#830`
- Archive integrale : `scrapers/webtoons/registry/history/SOURCES_NON_SCRAPPABLES-2026-12-29.md`

## Decision courante

**Resume** : GET https://production.api.azuki.co/chapters/<uuid>/pages/v1 avec azuki-organization-key → 451, 25 o, content-type: application/json, {"code":"GEO_RESTRICTED"}. Le catalogue et la liste des chapitres répondent 200

**Preuve complete** : `GET https://production.api.azuki.co/chapters/<uuid>/pages/v1` avec `azuki-organization-key` → **451**, **25 o**, `content-type: application/json`, `{"code":"GEO_RESTRICTED"}`. Le catalogue et la liste des chapitres répondent **200**

**Condition de revivification** : L'API des pages répond 200 depuis la CI

## Historique des detections

### Ligne 966

- Date de contexte : `2026-12-29`
- Issue de contexte : `#830`
- Cellules brutes : `["`en/omoi`", "`www.omoi.com`", "UNKNOWN", "`GET https://production.api.azuki.co/chapters/<uuid>/pages/v1` avec `azuki-organization-key` → **451**, **25 o**, `content-type: application/json`, `{\"code\":\"GEO_RESTRICTED\"}`. Le catalogue et la liste des chapitres répondent **200**", "L'API des pages répond **200** depuis la CI"]`
