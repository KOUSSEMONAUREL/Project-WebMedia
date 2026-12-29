# en/killsixbilliondemons

- Fichier canonique : `scrapers/webtoons/registry/sources.jsonl`
- Verdict courant : `BUILD`
- Domaine upstream : `killsixbilliondemons.com`
- Derniere revision : `2026-10-26`
- Issue : `#529`
- Archive integrale : `scrapers/webtoons/registry/history/SOURCES_NON_SCRAPPABLES-2026-12-29.md`

## Decision courante

**Resume** : Le 2026-10-26 (issue #529), GET / en HTTP simple rend 200 et 46 428 o avec le contenu de la série : l'interstitiel LiteSpeed « One moment, please... » n'apparaît plus. Le port en/killsixbilliondemons.ts a été validé en direct…

**Preuve complete** : Le 2026-10-26 (issue #529), `GET /` en HTTP simple rend **200** et **46 428 o** avec le contenu de la série : l'interstitiel LiteSpeed « One moment, please... » n'apparaît plus. Le port `en/killsixbilliondemons.ts` a été validé en direct (popular/search/chapitres/pages) sur l'archive WordPress paginée et `#comic img`

**Condition de revivification** : Le port cesse de parser l'archive ou le site repasse derrière un interstitiel

## Historique des detections

### Ligne 739

- Date de contexte : `2026-10-18`
- Issue de contexte : `#486`
- Cellules brutes : `["`en/killsixbilliondemons`", "`killsixbilliondemons.com`", "BUILD", "Le 2026-10-26 (issue #529), `GET /` en HTTP simple rend **200** et **46 428 o** avec le contenu de la série : l'interstitiel LiteSpeed « One moment, please... » n'apparaît plus. Le port `en/killsixbilliondemons.ts` a été validé en direct (popular/search/chapitres/pages) sur l'archive WordPress paginée et `#comic img`", "Le port cesse de parser l'archive ou le site repasse derrière un interstitiel"]`
