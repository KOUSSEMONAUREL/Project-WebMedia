# en/nortverse

- Fichier canonique : `scrapers/webtoons/registry/sources.jsonl`
- Verdict courant : `BLOCKED`
- Domaine upstream : `nortverse.com`
- Derniere revision : `2026-10-30`
- Issue : `#568`
- Archive integrale : `scrapers/webtoons/registry/history/SOURCES_NON_SCRAPPABLES-2026-12-29.md`

## Decision courante

**Resume** : axios et fetch → 403 + ~5,6 ko, <title>Just a moment...</title>, cf-mitigated: challenge, sur / et /wp-json/wp/v2/comic. Un lecteur navigateur (proxy de rendu) rend la page d'accueil et le JSON du catalogue : le site n'est pas mort, l'API…

**Preuve complete** : `axios` et `fetch` → `403` + ~5,6 ko, `<title>Just a moment...</title>`, `cf-mitigated: challenge`, sur `/` **et** `/wp-json/wp/v2/comic`. Un lecteur navigateur (proxy de rendu) rend la page d'accueil et le JSON du catalogue : le site n'est pas mort, l'API est seulement protégée. Aucun `.ts` commité

**Condition de revivification** : Un GET Node/fetch sans navigateur rend le catalogue ou le JSON

## Historique des detections

### Ligne 173

- Date de contexte : `2026-10-30`
- Issue de contexte : `#568`
- Cellules brutes : `["`en/nortverse`", "`nortverse.com`", "BLOCKED", "`axios` et `fetch` → `403` + ~5,6 ko, `<title>Just a moment...</title>`, `cf-mitigated: challenge`, sur `/` **et** `/wp-json/wp/v2/comic`. Un lecteur navigateur (proxy de rendu) rend la page d'accueil et le JSON du catalogue : le site n'est pas mort, l'API est seulement protégée. Aucun `.ts` commité", "Un `GET` Node/`fetch` sans navigateur rend le catalogue ou le JSON"]`
