# fr/aniverse

- Fichier canonique : `scrapers/webtoons/registry/sources.jsonl`
- Verdict courant : `RETIRE`
- Domaine upstream : `aniverse.fr`
- Derniere revision : `2026-10-08`
- Archive integrale : `scrapers/webtoons/registry/history/SOURCES_NON_SCRAPPABLES-2026-12-29.md`

## Decision courante

**Resume** : Catalogue `/manga` et fiche `/manga/<slug>` lisibles en HTTP simple ; ancien verdict IGNORE/BLOCKED errone car il jugeait le lecteur.

**Preuve complete** : Le premier verdict (`IGNORE` pour `comix`, `BLOCKED` pour `aniverse`) jugeait la source sur le lecteur du site : WebView, chiffrement, signature des requetes. Or la pipeline n'ingère que `rootUrl`, l'URL de la serie. Catalogue et URL de fiche sont lisibles en HTTP simple pour les deux

**Condition de revivification** : n/a — source retiree du registre (candidat BUILD)

## Historique des detections

### Ligne 230

- Date de contexte : `inconnue`
- Issue de contexte : `#419`
- Cellules brutes : `["`fr/aniverse`", "**candidat BUILD** — voir « Critère de portabilité »", "**Retire du registre**", "Le premier verdict (`IGNORE` pour `comix`, `BLOCKED` pour `aniverse`) jugeait la source sur le lecteur du site : WebView, chiffrement, signature des requetes. Or la pipeline n'ingère que `rootUrl`, l'URL de la serie. Catalogue et URL de fiche sont lisibles en HTTP simple pour les deux", "n/a"]`
