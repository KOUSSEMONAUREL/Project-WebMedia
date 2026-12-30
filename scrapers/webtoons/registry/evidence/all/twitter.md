# all/twitter

- Fichier canonique : `scrapers/webtoons/registry/sources.jsonl`
- Verdict courant : `IGNORE`
- Domaine upstream : `https://x.com`
- Derniere revision : `2026-12-31`
- Issue : `#841`
- Archive integrale : `scrapers/webtoons/registry/history/SOURCES_NON_SCRAPPABLES-2026-12-29.md`

## Decision courante

**Resume** : GET / → 200, ~29 490 o, coquille JS « X » sans catalogue ni chapitres ; l'upstream exige une session WebView (cookies ct0 et auth_token) et l'API GraphQL api.x.com (login, recherche rate-limitée)

**Preuve complete** : L'extension upstream `all/twitter` (`Twitter.kt`) interroge `https://api.x.com/graphql` avec les cookies `ct0` et `auth_token` et leve `IOException("Log in via WebView.")` sans session. `GET https://x.com/` → **200**, **29 490 o**, `<title> X</title>`, uniquement une coquille JavaScript sans catalogue ni chapitres accessibles sans authentification. Source hors modele de scraping public.

**Condition de revivification** : L'API GraphQL X expose un catalogue public sans cookies d'authentification (ct0/auth_token)

## Historique des detections

### Ligne (nouvelle source) 2026-12-30

- Date de contexte : `2026-12-30`
- Issue de contexte : `#841`
- Cellules brutes : `["`all/twitter`", "`https://x.com`", "NOUVELLE upstream - Site web", "OUI (Cloudflare)"]`

## Recheck local 2026-12-31

- `GET https://x.com/` → **200**, **29 490 o**, titre `X` ; page JS sans catalogue.
- Code upstream confirme : GraphQL `api.x.com/graphql`, cookies `ct0` + `auth_token` obligatoires, `Log in via WebView.` sinon.
