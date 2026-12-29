# all/comicklive

- Fichier canonique : `scrapers/webtoons/registry/sources.jsonl`
- Verdict courant : `UNKNOWN`
- Domaine upstream : `https://comick.live`
- Derniere revision : `2026-10-23`
- Issue : `#443`
- Archive integrale : `scrapers/webtoons/registry/history/SOURCES_NON_SCRAPPABLES-2026-12-29.md`

## Decision courante

**Resume** : https://comick.live → 200, 89 878 o, titre ComicK - Comick.io ; Rend un titre et une page de 89 ko, mais 0 lien manga et /comics → 404. La racine sert une coquille ; le catalogue n'est pas localise.

**Preuve complete** : `https://comick.live` → **200**, 89 878 o, titre `ComicK - Comick.io` ; Rend un titre et une page de 89 ko, mais **0 lien manga** et `/comics` → **404**. La racine sert une coquille ; le catalogue n'est pas localise.

**Condition de revivification** : Trouver le vrai chemin de catalogue et le rendre lisible en HTTP simple

## Historique des detections

### Ligne 540

- Date de contexte : `2026-10-23`
- Issue de contexte : `#443`
- Cellules brutes : `["`all/comicklive`", "`https://comick.live` → **200**, 89 878 o, titre `ComicK - Comick.io`", "Rend un titre et une page de 89 ko, mais **0 lien manga** et `/comics` → **404**. La racine sert une coquille ; le catalogue n'est pas localise."]`
