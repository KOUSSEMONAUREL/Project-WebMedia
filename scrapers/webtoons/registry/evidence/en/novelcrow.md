# en/novelcrow

- Fichier canonique : `scrapers/webtoons/registry/sources.jsonl`
- Verdict courant : `BLOCKED`
- Domaine upstream : `novelcrow.com`
- Derniere revision : `2026-10-30`
- Issue : `#568`
- Archive integrale : `scrapers/webtoons/registry/history/SOURCES_NON_SCRAPPABLES-2026-12-29.md`

## Decision courante

**Resume** : Même challenge côté worker (403, ~5,8 ko, cf-mitigated: challenge). En revanche curl avec UA Chrome obtient 200 + 374 406 o et 18 séries (div.page-item-detail) : le blocage repose sur l'empreinte TLS/HTTP du client Node, pas sur l'IP ni…

**Preuve complete** : Même challenge côté worker (`403`, ~5,8 ko, `cf-mitigated: challenge`). En revanche `curl` avec UA Chrome obtient **200** + 374 406 o et 18 séries (`div.page-item-detail`) : le blocage repose sur l'empreinte TLS/HTTP du client Node, pas sur l'IP ni sur le site. Aucun `.ts` commité

**Condition de revivification** : Le catalogue se charge avec axios/fetch sans navigateur (ou le worker gagne un transport type curl-impersonate)

## Historique des detections

### Ligne 174

- Date de contexte : `2026-10-30`
- Issue de contexte : `#568`
- Cellules brutes : `["`en/novelcrow`", "`novelcrow.com`", "BLOCKED", "Même challenge côté worker (`403`, ~5,8 ko, `cf-mitigated: challenge`). En revanche `curl` avec UA Chrome obtient **200** + 374 406 o et 18 séries (`div.page-item-detail`) : le blocage repose sur l'empreinte TLS/HTTP du client Node, pas sur l'IP ni sur le site. Aucun `.ts` commité", "Le catalogue se charge avec `axios`/`fetch` sans navigateur (ou le worker gagne un transport type `curl-impersonate`)"]`
