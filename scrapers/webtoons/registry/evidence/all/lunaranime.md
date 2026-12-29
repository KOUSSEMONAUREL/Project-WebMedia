# all/lunaranime

- Fichier canonique : `scrapers/webtoons/registry/sources.jsonl`
- Verdict courant : `RETIRE`
- Domaine upstream : `lunarx.to`
- Derniere revision : `2026-11-26`
- Issue : `#726`
- Archive integrale : `scrapers/webtoons/registry/history/SOURCES_NON_SCRAPPABLES-2026-12-29.md`

## Decision courante

**Resume** : L'extension upstream s'appelle Lunar Manga et son catalogue est une API ouverte : GET https://api.lunarx.to/api/manga/search?page=1&limit=3 → 200, JSON, total: 6699, champs slug/title ; GET…

**Preuve complete** : L'extension upstream s'appelle **Lunar Manga** et son catalogue est une API ouverte : `GET https://api.lunarx.to/api/manga/search?page=1&limit=3` → **200**, JSON, `total: 6699`, champs `slug`/`title` ; `GET https://api.lunarx.to/api/manga/recent?page=1&limit=3` → **200**, `our_mangas`. Fiche : `https://lunarx.to/manga/<slug>` (ex. `https://lunarx.to/manga/the-cliff` → 200 via fetch externe, titre « The Cliff »). Le port `.ts` est livré et vérifié le **2026-11-26** (issue #726) : `getPopular(1)` → **30** mangas, `getSearch()` → **30**. Le lecteur exige Turnstile + DPoP + AES (`LunarSerenity.kt`, `LunarDecryptor.kt`), sans impact sur la pipeline qui n'ingère que `rootUrl`. Note CI : l'API est instable depuis le runner (3,6 s / 5,8 s puis timeout 30 s sur trois appels successifs ; le run ciblé a néanmoins rendu 30 résultats), donc `LIVE_UNVERIFIED: CI network flakiness` + `LOCAL_RECHECK: VPNGate`

**Condition de revivification** : n/a — port livré, le lecteur n'est pas requis par la pipeline

## Historique des detections

### Ligne 748

- Date de contexte : `2026-10-19`
- Issue de contexte : `#500`
- Cellules brutes : `["`all/lunaranime`", "`lunarx.to`", "UNKNOWN", "`403` + **5 282 o**, `<title>Just a moment...</title>`, `server: cloudflare` et **`cf-mitigated: challenge`**, identique via WARP et sans tunnel. Rejugé le **2026-10-23** : candidat `BUILD` via l'API `api.lunarx.to` (voir ci-dessous)", "Un `GET` sans navigateur rend un catalogue lisible"]`

### Ligne 760

- Date de contexte : `2026-10-23`
- Issue de contexte : `#500`
- Cellules brutes : `["`all/lunaranime`", "`lunarx.to` + `api.lunarx.to`", "RETIRÉ", "L'extension upstream s'appelle **Lunar Manga** et son catalogue est une API ouverte : `GET https://api.lunarx.to/api/manga/search?page=1&limit=3` → **200**, JSON, `total: 6699`, champs `slug`/`title` ; `GET https://api.lunarx.to/api/manga/recent?page=1&limit=3` → **200**, `our_mangas`. Fiche : `https://lunarx.to/manga/<slug>` (ex. `https://lunarx.to/manga/the-cliff` → 200 via fetch externe, titre « The Cliff »). Le port `.ts` est livré et vérifié le **2026-11-26** (issue #726) : `getPopular(1)` → **30** mangas, `getSearch()` → **30**. Le lecteur exige Turnstile + DPoP + AES (`LunarSerenity.kt`, `LunarDecryptor.kt`), sans impact sur la pipeline qui n'ingère que `rootUrl`. Note CI : l'API est instable depuis le runner (3,6 s / 5,8 s puis timeout 30 s sur trois appels successifs ; le run ciblé a néanmoins rendu 30 résultats), donc `LIVE_UNVERIFIED: CI network flakiness` + `LOCAL_RECHECK: VPNGate`", "n/a — port livré, le lecteur n'est pas requis par la pipeline"]`
