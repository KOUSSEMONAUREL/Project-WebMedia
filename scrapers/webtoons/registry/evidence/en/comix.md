# en/comix

- Fichier canonique : `scrapers/webtoons/registry/sources.jsonl`
- Verdict courant : `BLOCKED`
- Domaine upstream : `comix.to`
- Derniere revision : `2026-10-19`
- Issue : `#500`
- Archive integrale : `scrapers/webtoons/registry/history/SOURCES_NON_SCRAPPABLES-2026-12-29.md`

## Decision courante

**Resume** : 403 + 5 281 o, <title>Just a moment...</title>, server: cloudflare et cf-mitigated: challenge, identique via WARP et sans tunnel. L'upstream a migré vers runInWebView pour la même raison

**Preuve complete** : `403` + **5 281 o**, `<title>Just a moment...</title>`, `server: cloudflare` et **`cf-mitigated: challenge`**, identique via WARP et sans tunnel. L'upstream a migré vers `runInWebView` pour la même raison

**Condition de revivification** : Un GET sans navigateur rend un catalogue lisible

## Historique des detections

### Ligne 72

- Date de contexte : `2026-10-02`
- Issue de contexte : `inconnue`
- Cellules brutes : `["`en/comix`", "**candidat BUILD** — voir « Critère de portabilité »", "**Retire du registre**", "Le premier verdict (`IGNORE` pour `comix`, `BLOCKED` pour `aniverse`) jugeait la source sur le lecteur du site : WebView, chiffrement, signature des requetes. Or la pipeline n'ingère que `rootUrl`, l'URL de la serie. Catalogue et URL de fiche sont lisibles en HTTP simple pour les deux", "n/a"]`

### Ligne 747

- Date de contexte : `2026-10-19`
- Issue de contexte : `#500`
- Cellules brutes : `["`en/comix`", "`comix.to`", "BLOCKED", "`403` + **5 281 o**, `<title>Just a moment...</title>`, `server: cloudflare` et **`cf-mitigated: challenge`**, identique via WARP et sans tunnel. L'upstream a migré vers `runInWebView` pour la même raison", "Un `GET` sans navigateur rend un catalogue lisible"]`
