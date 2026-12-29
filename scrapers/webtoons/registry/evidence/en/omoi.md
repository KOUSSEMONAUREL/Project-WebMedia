# en/omoi

- Fichier canonique : `scrapers/webtoons/registry/sources.jsonl`
- Verdict courant : `RETIRE`
- Domaine upstream : `www.omoi.com`
- Derniere revision : `2026-12-29`
- Issue : `#830`
- Archive integrale : `scrapers/webtoons/registry/history/SOURCES_NON_SCRAPPABLES-2026-12-29.md`

## Decision courante

**Resume** : Doublon permanent de en/azuki.ts : même backend production.api.azuki.co et même organisation. Le port en/omoi.ts a été retiré au commit 483f0a2 après refus de la PR #474 ; l'API pages répond 451 GEO_RESTRICTED.

**Preuve complete** : `en/azuki.ts` utilise déjà `name = 'Omoi'` et `baseUrl = 'https://www.omoi.com'` ; même backend `production.api.azuki.co` et même organisation. Le port `en/omoi.ts` a été retiré au commit `483f0a2` après refus de la PR `#474`. L'API pages répond **451** `GEO_RESTRICTED`. Le domaine répond en HTTP simple (`NON`), mais la source reste un doublon permanent.

**Condition de revivification** : n/a, doublon permanent de en/azuki.ts (même backend Omoi/Azuki)

## Historique des detections

### Ligne 966

- Date de contexte : `2026-12-29`
- Issue de contexte : `#830`
- Cellules brutes : `["`en/omoi`", "`www.omoi.com`", "UNKNOWN", "`GET https://production.api.azuki.co/chapters/<uuid>/pages/v1` avec `azuki-organization-key` → **451**, **25 o**, `content-type: application/json`, `{\"code\":\"GEO_RESTRICTED\"}`. Le catalogue et la liste des chapitres répondent **200**", "L'API des pages répond **200** depuis la CI"]`
