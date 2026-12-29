# all/deviantart

- Fichier canonique : `scrapers/webtoons/registry/sources.jsonl`
- Verdict courant : `IGNORE`
- Domaine upstream : `www.deviantart.com`
- Derniere revision : `2026-10-27`
- Issue : `#555`
- Archive integrale : `scrapers/webtoons/registry/history/SOURCES_NON_SCRAPPABLES-2026-12-29.md`

## Decision courante

**Resume** : Extension upstream de type galerie (gallery:<user>/<folder>), pas de catalogue popular/search standard ; getPopularManga upstream lève UnsupportedOperationException. Aucun catalogue générique ingérable par le pipeline webtoon. Reconfirmé…

**Preuve complete** : Extension upstream de type galerie (`gallery:<user>/<folder>`), pas de catalogue popular/search standard ; `getPopularManga` upstream lève `UnsupportedOperationException`. Aucun catalogue générique ingérable par le pipeline webtoon. Reconfirmé le 2026-10-27 (issue #555) : les ajouts upstream (`Dto.kt`, `ImageInterceptor.kt`, `Parsing.kt`) ne concernent que la lecture des écarts d'une galerie, les deux méthodes de catalogue lèvent toujours

**Condition de revivification** : L'extension upstream expose un catalogue popular/search générique

## Historique des detections

### Ligne 749

- Date de contexte : `2026-10-19`
- Issue de contexte : `#500`
- Cellules brutes : `["`all/deviantart`", "`www.deviantart.com`", "IGNORE", "Extension upstream de type galerie (`gallery:<user>/<folder>`), pas de catalogue popular/search standard ; `getPopularManga` upstream lève `UnsupportedOperationException`. Aucun catalogue générique ingérable par le pipeline webtoon. Reconfirmé le 2026-10-27 (issue #555) : les ajouts upstream (`Dto.kt`, `ImageInterceptor.kt`, `Parsing.kt`) ne concernent que la lecture des écarts d'une galerie, les deux méthodes de catalogue lèvent toujours", "L'extension upstream expose un catalogue popular/search générique"]`
