# en/crunchyrollmanga

- Fichier canonique : `scrapers/webtoons/registry/sources.jsonl`
- Verdict courant : `IGNORE`
- Domaine upstream : `www.crunchyroll.com`
- Derniere revision : `2026-12-29`
- Issue : `#830`
- Archive integrale : `scrapers/webtoons/registry/history/SOURCES_NON_SCRAPPABLES-2026-12-29.md`

## Decision courante

**Resume** : GET / → 200 ; l'API manga renvoie 403. prepare_reading échoue sans abonnement et l'upstream lève « Log in via WebView and subscribe to Crunchyroll Manga. » ; le catalogue vérifie aussi hasMangaAccess dans le jeton

**Preuve complete** : `GET /` → **200** ; l'API manga renvoie **403**. `prepare_reading` échoue sans abonnement et l'upstream lève « Log in via WebView and subscribe to Crunchyroll Manga. » ; le catalogue vérifie aussi `hasMangaAccess` dans le jeton

**Condition de revivification** : Le lecteur renvoie des pages librement, sans abonnement ni WebView

## Historique des detections

### Ligne 969

- Date de contexte : `2026-12-29`
- Issue de contexte : `#830`
- Cellules brutes : `["`en/crunchyrollmanga`", "`www.crunchyroll.com`", "IGNORE", "`GET /` → **200** ; l'API manga renvoie **403**. `prepare_reading` échoue sans abonnement et l'upstream lève « Log in via WebView and subscribe to Crunchyroll Manga. » ; le catalogue vérifie aussi `hasMangaAccess` dans le jeton", "Le lecteur renvoie des pages librement, sans abonnement ni WebView"]`
