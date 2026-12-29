# fr/toonaki

- Fichier canonique : `scrapers/webtoons/registry/sources.jsonl`
- Verdict courant : `IGNORE`
- Domaine upstream : `toonaki.com`
- Derniere revision : `2026-12-29`
- Issue : `#830`
- Archive integrale : `scrapers/webtoons/registry/history/SOURCES_NON_SCRAPPABLES-2026-12-29.md`

## Decision courante

**Resume** : GET /fr/swordmaster-s-youngest-son-4464 → 200, 393 558 o, fiche et liste de chapitres lisibles ; GET .../1 et .../226 → 200, ~100 ko, mais ReaderLockedShell et isLoggedIn:false, aucune clé "pages" ni imageUrl. L'upstream exige le cookie…

**Preuve complete** : `GET /fr/swordmaster-s-youngest-son-4464` → **200**, **393 558 o**, fiche et liste de chapitres lisibles ; `GET .../1` et `.../226` → **200**, ~**100 ko**, mais `ReaderLockedShell` et `isLoggedIn:false`, aucune clé `"pages"` ni `imageUrl`. L'upstream exige le cookie `__Secure-authjs.session-token` et échoue avec « Connectez-vous à Toonaki dans la WebView pour lire ». `toonaki.fr` ne résout pas (NXDOMAIN)

**Condition de revivification** : Le lecteur renvoie des URLs de pages sans session __Secure-authjs.session-token

## Historique des detections

### Ligne 951

- Date de contexte : `2026-12-29`
- Issue de contexte : `#830`
- Cellules brutes : `["`fr/toonaki`", "`toonaki.com`", "IGNORE", "`GET /fr/swordmaster-s-youngest-son-4464` → **200**, **393 558 o**, fiche et liste de chapitres lisibles ; `GET .../1` et `.../226` → **200**, ~**100 ko**, mais `ReaderLockedShell` et `isLoggedIn:false`, aucune clé `\"pages\"` ni `imageUrl`. L'upstream exige le cookie `__Secure-authjs.session-token` et échoue avec « Connectez-vous à Toonaki dans la WebView pour lire ». `toonaki.fr` ne résout pas (NXDOMAIN)", "Le lecteur renvoie des URLs de pages sans session `__Secure-authjs.session-token`"]`
