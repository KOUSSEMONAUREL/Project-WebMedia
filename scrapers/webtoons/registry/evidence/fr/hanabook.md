# fr/hanabook

- Fichier canonique : `scrapers/webtoons/registry/sources.jsonl`
- Verdict courant : `IGNORE`
- Domaine upstream : `www.hana-book.fr`
- Derniere revision : `2026-10-02`
- Archive integrale : `scrapers/webtoons/registry/history/SOURCES_NON_SCRAPPABLES-2026-12-29.md`

## Decision courante

**Resume** : Site vivant (200, 79 826 o) mais l'API api-ebook/v14/catalogue/?page=1 répond 403 {"success":false,"message":"Access Forbidden"} ; l'upstream exige un token de session

**Preuve complete** : Site vivant (200, 79 826 o) mais l'API `api-ebook/v14/catalogue/?page=1` répond **403** `{"success":false,"message":"Access Forbidden"}` ; l'upstream exige un token de session

**Condition de revivification** : L'API catalogue s'ouvre sans token

## Historique des detections

### Ligne 66

- Date de contexte : `2026-10-02`
- Issue de contexte : `inconnue`
- Cellules brutes : `["`fr/hanabook`", "`www.hana-book.fr` + `api.hana-book.fr`", "IGNORE", "Site vivant (200, 79 826 o) mais l'API `api-ebook/v14/catalogue/?page=1` répond **403** `{\"success\":false,\"message\":\"Access Forbidden\"}` ; l'upstream exige un token de session", "L'API catalogue s'ouvre sans token"]`
