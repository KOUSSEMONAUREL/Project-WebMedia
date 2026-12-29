# en/hypercomic

- Fichier canonique : `scrapers/webtoons/registry/sources.jsonl`
- Verdict courant : `IGNORE`
- Domaine upstream : `play.hypercomic.io`
- Derniere revision : `2026-11-15`
- Issue : `#642`
- Archive integrale : `scrapers/webtoons/registry/history/SOURCES_NON_SCRAPPABLES-2026-12-29.md`

## Decision courante

**Resume** : POST /Webtoon/searchlist → 200 (18 mangas), fiches lisibles, mais 10 mangas × 3 chapitres non verrouillés → 0 page image ; le lecteur /Webtoon/episodeview/… exige une authentification. Le port #665 est fermé sans merge

**Preuve complete** : `POST /Webtoon/searchlist` → **200** (18 mangas), fiches lisibles, mais 10 mangas × 3 chapitres non verrouillés → **0** page image ; le lecteur `/Webtoon/episodeview/…` exige une authentification. Le port #665 est fermé sans merge

**Condition de revivification** : Une page /Webtoon/episodeview/… rend des images sans login

## Historique des detections

### Ligne 736

- Date de contexte : `2026-10-18`
- Issue de contexte : `#486`
- Cellules brutes : `["`en/hypercomic`", "`play.hypercomic.io`", "IGNORE", "Revu le **2026-11-15** (issue #642) : `POST /Webtoon/searchlist` rend **18** mangas et les fiches sont lisibles, mais **10** mangas × **3** chapitres non verrouillés renvoient **0** page image (`/Webtoon/episodeview/...` charge le lecteur après authentification). Port #665 non mergeable sans auth", "Une page `/Webtoon/episodeview/…` rend des images sans login"]`

### Ligne 838

- Date de contexte : `2026-11-15`
- Issue de contexte : `#642`
- Cellules brutes : `["`en/hypercomic`", "`play.hypercomic.io`", "IGNORE", "`POST /Webtoon/searchlist` → **200** (18 mangas), fiches lisibles, mais 10 mangas × 3 chapitres non verrouillés → **0** page image ; le lecteur `/Webtoon/episodeview/…` exige une authentification. Le port #665 est fermé sans merge"]`
