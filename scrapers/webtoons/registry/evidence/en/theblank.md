# en/theblank

- Fichier canonique : `scrapers/webtoons/registry/sources.jsonl`
- Verdict courant : `BLOCKED`
- Domaine upstream : `theblank.net`
- Derniere revision : `2026-10-05`
- Archive integrale : `scrapers/webtoons/registry/history/SOURCES_NON_SCRAPPABLES-2026-12-29.md`

## Decision courante

**Resume** : 403 + 5 446 o, <title>Just a moment...</title>, en-têtes server: cloudflare et cf-mitigated: challenge (cf-ray: a45ee8144da13ce1-CDG) : challenge Cloudflare interactif, aucun catalogue dans le corps

**Preuve complete** : `403` + **5 446 o**, `<title>Just a moment...</title>`, en-têtes `server: cloudflare` et **`cf-mitigated: challenge`** (`cf-ray: a45ee8144da13ce1-CDG`) : challenge Cloudflare interactif, aucun catalogue dans le corps

**Condition de revivification** : Un GET sans navigateur rend un catalogue lisible (bascule en Defensive mode, ou cf_clearance obtenable sans JS)

## Historique des detections

### Ligne 104

- Date de contexte : `2026-10-05`
- Issue de contexte : `inconnue`
- Cellules brutes : `["`en/theblank`", "`theblank.net`", "BLOCKED", "`403` + **5 446 o**, `<title>Just a moment...</title>`, en-têtes `server: cloudflare` et **`cf-mitigated: challenge`** (`cf-ray: a45ee8144da13ce1-CDG`) : challenge Cloudflare interactif, aucun catalogue dans le corps", "Un `GET` sans navigateur rend un catalogue lisible (bascule en Defensive mode, ou `cf_clearance` obtenable sans JS)"]`
