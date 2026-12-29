# all/cubari

- Fichier canonique : `scrapers/webtoons/registry/sources.jsonl`
- Verdict courant : `IGNORE`
- Domaine upstream : `cubari.moe`
- Derniere revision : `2026-12-24`
- Issue : `#820`
- Archive integrale : `scrapers/webtoons/registry/history/SOURCES_NON_SCRAPPABLES-2026-12-29.md`

## Decision courante

**Resume** : 200, page « Cubari » qui se borne à lier des lecteurs tiers (weebcentral.com, guya.moe) ; aucun formulaire de recherche ni catalogue propre. Revu le 2026-12-24 (issue #820) après l'ajout de l'extension upstream all/cubari : GET / → 200, 24…

**Preuve complete** : Sondé le 2026-11-08 (curl -4) : **200**, page « Cubari » qui se borne à lier des lecteurs tiers (weebcentral.com, guya.moe) ; aucun formulaire de recherche ni catalogue propre. Revu le **2026-12-24** (issue #820) après l'ajout de l'extension upstream `all/cubari` : `GET /` → **200**, **24 715 o** ; `Cubari.kt` construit `getPopular`, `getLatest` et `getSearch` à partir de `runWebView` et de l'historique local `remoteStorage` (`globalHistoryHandler`), sans catalogue public

**Condition de revivification** : Le site expose son propre catalogue public lisible sans WebView et sans historique local

## Historique des detections

### Ligne 74

- Date de contexte : `2026-10-02`
- Issue de contexte : `inconnue`
- Cellules brutes : `["`all/cubari`", "`cubari.moe`", "IGNORE", "Sondé le 2026-11-08 (curl -4) : **200**, page « Cubari » qui se borne à lier des lecteurs tiers (weebcentral.com, guya.moe) ; aucun formulaire de recherche ni catalogue propre. Revu le **2026-12-24** (issue #820) après l'ajout de l'extension upstream `all/cubari` : `GET /` → **200**, **24 715 o** ; `Cubari.kt` construit `getPopular`, `getLatest` et `getSearch` à partir de `runWebView` et de l'historique local `remoteStorage` (`globalHistoryHandler`), sans catalogue public", "Le site expose son propre catalogue public lisible sans WebView et sans historique local"]`
