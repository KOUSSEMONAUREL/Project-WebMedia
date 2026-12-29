# fr/ono

- Fichier canonique : `scrapers/webtoons/registry/sources.jsonl`
- Verdict courant : `BLOCKED`
- Domaine upstream : `www.ono.live`
- Derniere revision : `2026-12-29`
- Issue : `#830`
- Archive integrale : `scrapers/webtoons/registry/history/SOURCES_NON_SCRAPPABLES-2026-12-29.md`

## Decision courante

**Resume** : POST https://ws.ono.live/graphql et GET https://www.ono.live/webtoon/abysses → 202, 0 o, x-amzn-waf-action: challenge, server: CloudFront. Le RETIRÉ du 2026-12-07 est masqué par un challenge AWS WAF actuel, pas par une impossibilité du site. LOCAL_RECHECK: AWS WAF

**Preuve complete** : Rebond local du **2026-12-29** en IPv4, UA Chrome : `POST https://ws.ono.live/graphql` et `GET https://www.ono.live/webtoon/abysses` → **202**, **0 o**, `x-amzn-waf-action: challenge`, `server: CloudFront`, `x-amz-cf-pop: SEA73-P2`. L'ancien verdict `RETIRÉ` du 2026-12-07 (GraphQL public 200) est masqué par le challenge WAF, pas par une impossibilité du site. `LOCAL_RECHECK: AWS WAF`, `LIVE_UNVERIFIED: CI challenge`

**Condition de revivification** : GraphQL et RSC répondent en 200 JSON/HTML sans challenge AWS WAF depuis la CI

## Historique des detections

### Ligne 68

- Date de contexte : `2026-10-02`
- Issue de contexte : `inconnue`
- Cellules brutes : `["`fr/ono`", "`www.ono.live` + `ws.ono.live`", "RETIRÉ", "Revu le **2026-12-07** (issue #779, Phase 0) : `POST https://ws.ono.live/graphql` **sans en-tête `Authorization`** → **200**, JSON `getCatalogRanking` avec **100** séries (`slug`, `title`, `contentType`) ; fiche `https://www.ono.live/webtoon/abysses` → **200**, **745 474 o**. Ancienne preuve : HTTP **202 à 0 octet** (CloudFront anti-bot), l'API GraphQL exigeait un JWT Cognito", "n/a — source rouverte (candidat `NOUVEAU`/`BUILD`)"]`

### Ligne 954

- Date de contexte : `2026-12-29`
- Issue de contexte : `#830`
- Cellules brutes : `["`fr/ono`", "`www.ono.live` + `ws.ono.live`", "UNKNOWN", "Rebond du **2026-12-29** en IPv4, UA Chrome : `POST https://ws.ono.live/graphql` et `GET https://www.ono.live/webtoon/abysses` → **202**, **0 o**, `x-amzn-waf-action: challenge`, `server: CloudFront`, `x-amz-cf-pop: SEA73-P2`. L'ancien verdict `RETIRÉ` du 2026-12-07 (GraphQL public 200) est masqué par le challenge WAF, pas par une impossibilité du site. `LIVE_UNVERIFIED: AWS WAF`, `LOCAL_RECHECK: hors CI`", "GraphQL et RSC répondent en 200 JSON/HTML sans challenge AWS WAF depuis la CI"]`
