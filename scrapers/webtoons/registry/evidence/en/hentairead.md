# en/hentairead

- Fichier canonique : `scrapers/webtoons/registry/sources.jsonl`
- Verdict courant : `UNKNOWN`
- Domaine upstream : `hentairead.com`
- Derniere revision : `2026-10-26`
- Issue : `#544`
- Archive integrale : `scrapers/webtoons/registry/history/SOURCES_NON_SCRAPPABLES-2026-12-29.md`

## Decision courante

**Resume** : 403 + 5 458 o, challenge Cloudflare

**Preuve complete** : `403` + **5 458 o**, challenge Cloudflare

**Condition de revivification** : Un GET sans navigateur rend le catalogue

## Historique des detections

### Ligne 781

- Date de contexte : `2026-10-26`
- Issue de contexte : `#544`
- Cellules brutes : `["`en/hentairead`", "`hentairead.com`", "UNKNOWN", "`403` + **5 458 o**, challenge Cloudflare", "idem"]`

## Recheck local 2026-12-29

- Depuis une IP résidentielle coréenne (AS4766 KT) : `GET https://hentairead.com/` → `curl: (35) Recv failure: Connexion ré-initialisée par le correspondant` ; `GET http://hentairead.com/` → **302** vers `http://warning.or.kr` (filtrage ISP coréen du contenu adulte).
- Le challenge Cloudflare reste documenté côté CI/issue (`403`, `<title>Just a moment...</title>`). L'upstream `Hentairead.kt` n'a pas d'interceptor dédié. Verdict `UNKNOWN` maintenu, source non portée.
