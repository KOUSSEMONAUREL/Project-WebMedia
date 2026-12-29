# en/mangacloud

- Fichier canonique : `scrapers/webtoons/registry/sources.jsonl`
- Verdict courant : `BLOCKED`
- Domaine upstream : `mangacloud.org`
- Derniere revision : `2026-10-23`
- Issue : `#500`
- Archive integrale : `scrapers/webtoons/registry/history/SOURCES_NON_SCRAPPABLES-2026-12-29.md`

## Decision courante

**Resume** : baseUrl upstream https://mangacloud.org → 200 ; catalogue en 409 sur les deux routes du port (GET https://api.mangacloud.org/comic-popular-view/today et POST https://api.mangacloud.org/comic/library, corps {"error":"Conflict"}), et…

**Preuve complete** : `baseUrl` upstream `https://mangacloud.org` → **200** ; catalogue en **409** sur les deux routes du port (`GET https://api.mangacloud.org/comic-popular-view/today` et `POST https://api.mangacloud.org/comic/library`, corps `{"error":"Conflict"}`), et l'upstream (`MangaCloud.kt`) exige un handshake `POST $API_URL/auth/handshake` avec un token Turnstile (`getTurnstileToken`, siteKey `0x4AAAAAADLVIGf7KBRQctG1`, action `guard`) — non reproductible en HTTP simple. Note : `en/mangacloud.ts` supprimé ce cycle

**Condition de revivification** : Un token Turnstile calibré sans solveur navigateur, ou un endpoint catalogue rendu en HTTP simple

## Historique des detections

### Ligne 759

- Date de contexte : `2026-10-23`
- Issue de contexte : `#500`
- Cellules brutes : `["`en/mangacloud`", "`mangacloud.org` (API `api.mangacloud.org`)", "BLOCKED", "`baseUrl` upstream `https://mangacloud.org` → **200** ; catalogue en **409** sur les deux routes du port (`GET https://api.mangacloud.org/comic-popular-view/today` et `POST https://api.mangacloud.org/comic/library`, corps `{\"error\":\"Conflict\"}`), et l'upstream (`MangaCloud.kt`) exige un handshake `POST $API_URL/auth/handshake` avec un token Turnstile (`getTurnstileToken`, siteKey `0x4AAAAAADLVIGf7KBRQctG1`, action `guard`) — non reproductible en HTTP simple. Note : `en/mangacloud.ts` supprimé ce cycle", "Un token Turnstile calibré sans solveur navigateur, ou un endpoint catalogue rendu en HTTP simple"]`
