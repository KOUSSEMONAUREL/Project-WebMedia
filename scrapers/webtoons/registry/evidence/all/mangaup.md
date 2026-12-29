# all/mangaup

- Fichier canonique : `scrapers/webtoons/registry/sources.jsonl`
- Verdict courant : `IGNORE`
- Domaine upstream : `global.manga-up.com`
- Derniere revision : `2026-12-16`
- Issue : `#795`
- Archive integrale : `scrapers/webtoons/registry/history/SOURCES_NON_SCRAPPABLES-2026-12-29.md`

## Decision courante

**Resume** : GET / → 200, 228 996 o, <title>Manga UP!</title>. Upstream exige un secret obtenu par WebView (runWebView), refuse la lecture sans achat (purchase this chapter), et déchiffre les images en AES-CBC côté client (ImageInterceptor)

**Preuve complete** : `GET /` → **200**, **228 996 o**, `<title>Manga UP!</title>`. Upstream exige un `secret` obtenu par WebView (`runWebView`), refuse la lecture sans achat (`purchase this chapter`), et déchiffre les images en AES-CBC côté client (`ImageInterceptor`)

**Condition de revivification** : Des pages servies directement, sans secret WebView, achat ni déchiffrement côté client

## Historique des detections

### Ligne 910

- Date de contexte : `2026-12-16`
- Issue de contexte : `#795`
- Cellules brutes : `["`all/mangaup`", "`global.manga-up.com`", "IGNORE", "`GET /` → **200**, **228 996 o**, `<title>Manga UP!</title>`. Upstream exige un `secret` obtenu par WebView (`runWebView`), refuse la lecture sans achat (`purchase this chapter`), et déchiffre les images en AES-CBC côté client (`ImageInterceptor`)", "Des pages servies directement, sans secret WebView, achat ni déchiffrement côté client"]`
