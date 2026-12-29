# en/webnovel

- Fichier canonique : `scrapers/webtoons/registry/sources.jsonl`
- Verdict courant : `IGNORE`
- Domaine upstream : `www.webnovel.com`
- Derniere revision : `2026-12-29`
- Issue : `#830`
- Archive integrale : `scrapers/webtoons/registry/history/SOURCES_NON_SCRAPPABLES-2026-12-29.md`

## Decision courante

**Resume** : GET / → 200, 141 243 o, <title>WebNovel - Read Your Adventures | Fiction Stories | WebNovel Official</title>, cookies limités à __cf_bm ; GET /comic → 404. Chaque appel /go/pcm exige le cookie _csrfToken ; l'upstream lève « Open in WebView…

**Preuve complete** : `GET /` → **200**, **141 243 o**, `<title>WebNovel - Read Your Adventures | Fiction Stories | WebNovel Official</title>`, cookies limités à `__cf_bm` ; `GET /comic` → **404**. Chaque appel `/go/pcm` exige le cookie `_csrfToken` ; l'upstream lève « Open in WebView to set necessary cookies. » sans lui

**Condition de revivification** : L'API répond sans cookie _csrfToken ni WebView

## Historique des detections

### Ligne 968

- Date de contexte : `2026-12-29`
- Issue de contexte : `#830`
- Cellules brutes : `["`en/webnovel`", "`www.webnovel.com`", "IGNORE", "`GET /` → **200**, **141 243 o**, `<title>WebNovel - Read Your Adventures | Fiction Stories | WebNovel Official</title>`, cookies limités à `__cf_bm` ; `GET /comic` → **404**. Chaque appel `/go/pcm` exige le cookie `_csrfToken` ; l'upstream lève « Open in WebView to set necessary cookies. » sans lui", "L'API répond sans cookie `_csrfToken` ni WebView"]`
