# all/onisaga

- Fichier canonique : `scrapers/webtoons/registry/sources.jsonl`
- Verdict courant : `BLOCKED`
- Domaine upstream : `onisaga.com`
- Derniere revision : `2026-11-11`
- Issue : `#623`
- Archive integrale : `scrapers/webtoons/registry/history/SOURCES_NON_SCRAPPABLES-2026-12-29.md`

## Decision courante

**Resume** : 403 + 5 434–5 649 o, <title>Just a moment...</title>, cf-mitigated: challenge, server: cloudflare, en IPv4 et IPv6, sur /, /api/rpc/catalog/browse (GET et POST JSON) et /api/age-confirmation ; navigateur Chrome bloqué par le Turnstile «…

**Preuve complete** : `403` + **5 434–5 649 o**, `<title>Just a moment...</title>`, **`cf-mitigated: challenge`**, `server: cloudflare`, en IPv4 et IPv6, sur `/`, `/api/rpc/catalog/browse` (`GET` et `POST` JSON) et `/api/age-confirmation` ; navigateur Chrome bloqué par le Turnstile « Verify you are human ». L'upstream `OniSaga.kt` ne franchit ce mur qu'avec un cookie d'âge et l'API protégée

**Condition de revivification** : Un GET/POST sans navigateur rend le catalogue ou le JSON de l'API (challenge retiré, ou cf_clearance obtenable sans JS)

## Historique des detections

### Ligne 193

- Date de contexte : `2026-11-11`
- Issue de contexte : `#623`
- Cellules brutes : `["`all/onisaga`", "`onisaga.com` + `www.onisaga.com` + `api.onisaga.com`", "BLOCKED", "`403` + **5 434–5 649 o**, `<title>Just a moment...</title>`, **`cf-mitigated: challenge`**, `server: cloudflare`, en IPv4 et IPv6, sur `/`, `/api/rpc/catalog/browse` (`GET` et `POST` JSON) et `/api/age-confirmation` ; navigateur Chrome bloqué par le Turnstile « Verify you are human ». L'upstream `OniSaga.kt` ne franchit ce mur qu'avec un cookie d'âge et l'API protégée", "Un `GET`/`POST` sans navigateur rend le catalogue ou le JSON de l'API (challenge retiré, ou `cf_clearance` obtenable sans JS)"]`
