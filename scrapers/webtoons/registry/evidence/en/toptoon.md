# en/toptoon

- Fichier canonique : `scrapers/webtoons/registry/sources.jsonl`
- Verdict courant : `IGNORE`
- Domaine upstream : `global.toptoon.com`
- Derniere revision : `2026-12-29`
- Issue : `#830`
- Archive integrale : `scrapers/webtoons/registry/history/SOURCES_NON_SCRAPPABLES-2026-12-29.md`

## Decision courante

**Resume** : Catalogue GET https://api-global.toptoon.com/api/v1/search/totalsearch avec les en-têtes upstream (x-api-key, version, ua, package-name, language, x-origin, user-id: 0) → 200, 221 690 o. Mais getImageUrls exige le cookie de session WebView…

**Preuve complete** : Catalogue `GET https://api-global.toptoon.com/api/v1/search/totalsearch` avec les en-têtes upstream (`x-api-key`, `version`, `ua`, `package-name`, `language`, `x-origin`, `user-id: 0`) → **200**, **221 690 o**. Mais `getImageUrls` exige le cookie de session WebView `userSession` et le localStorage `udid` pour dériver une clé PBKDF2 : aucune page n'est lisible sans session

**Condition de revivification** : Des pages servies sans cookie de session WebView ni localStorage udid

## Historique des detections

### Ligne 967

- Date de contexte : `2026-12-29`
- Issue de contexte : `#830`
- Cellules brutes : `["`en/toptoon`", "`global.toptoon.com`", "IGNORE", "Catalogue `GET https://api-global.toptoon.com/api/v1/search/totalsearch` avec les en-têtes upstream (`x-api-key`, `version`, `ua`, `package-name`, `language`, `x-origin`, `user-id: 0`) → **200**, **221 690 o**. Mais `getImageUrls` exige le cookie de session WebView `userSession` et le localStorage `udid` pour dériver une clé PBKDF2 : aucune page n'est lisible sans session", "Des pages servies sans cookie de session WebView ni localStorage `udid`"]`
