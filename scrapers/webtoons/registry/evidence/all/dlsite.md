# all/dlsite

- Fichier canonique : `scrapers/webtoons/registry/sources.jsonl`
- Verdict courant : `IGNORE`
- Domaine upstream : `www.dlsite.com`
- Derniere revision : `2026-12-16`
- Issue : `#795`
- Archive integrale : `scrapers/webtoons/registry/history/SOURCES_NON_SCRAPPABLES-2026-12-29.md`

## Decision courante

**Resume** : Boutique payante : la lecture des oeuvres achetées passe par la bibliothèque du compte (ownedWorknos, LOGIN_MESSAGE), et les pages Play sont brouillées par tuiles (PlayInterceptor). GET / → 200, 206 112 o

**Preuve complete** : Boutique payante : la lecture des oeuvres achetées passe par la bibliothèque du compte (`ownedWorknos`, `LOGIN_MESSAGE`), et les pages Play sont brouillées par tuiles (`PlayInterceptor`). `GET /` → **200**, **206 112 o**

**Condition de revivification** : Un catalogue et des pages lisibles librement sans compte ni déchiffrement d'image natif

## Historique des detections

### Ligne 909

- Date de contexte : `2026-12-16`
- Issue de contexte : `#795`
- Cellules brutes : `["`all/dlsite`", "`www.dlsite.com`", "IGNORE", "Boutique payante : la lecture des oeuvres achetées passe par la bibliothèque du compte (`ownedWorknos`, `LOGIN_MESSAGE`), et les pages Play sont brouillées par tuiles (`PlayInterceptor`). `GET /` → **200**, **206 112 o**", "Un catalogue et des pages lisibles librement sans compte ni déchiffrement d'image natif"]`
