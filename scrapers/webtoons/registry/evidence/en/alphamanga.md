# en/alphamanga

- Fichier canonique : `scrapers/webtoons/registry/sources.jsonl`
- Verdict courant : `RETIRE`
- Domaine upstream : `www.alpha-manga.com`
- Derniere revision : `2026-12-29`
- Issue : `#830`
- Archive integrale : `scrapers/webtoons/registry/history/SOURCES_NON_SCRAPPABLES-2026-12-29.md`

## Decision courante

**Resume** : Port .ts livré dans definitions/webtoons/en/alphamanga.ts ; le catalogue et l'API search.json répondent localement et le gate live passe (9 chapitres, 30 pages). L'ancien UNKNOWN AWS WAF n'est plus bloquant.

**Preuve complete** : Source rouverte et portée dans `definitions/webtoons/en/alphamanga.ts` (`AlphaMangaScraper`, `https://www.alpha-manga.com`). Le gate live passe : popular **20**, fiche **9 chapitres**, **30 pages**. Ancienne preuve AWS WAF (202) conservée ci-dessous ; la revérification du 2026-12-29 répond en HTTP simple.

**Condition de revivification** : n/a, port .ts livré (en/alphamanga.ts)

## Historique des detections

### Ligne 887

- Date de contexte : `2026-12-12`
- Issue de contexte : `#786`
- Cellules brutes : `["`en/alphamanga`", "`www.alpha-manga.com`", "UNKNOWN", "`GET /manga/search.json?query=&page=1` → **202**, **0 o**, `x-amzn-waf-action: challenge`, `server: CloudFront`. La page HTML répond **200**, mais l'API de catalogue est bloquée par AWS WAF. `LIVE_UNVERIFIED: CI challenge`, `LOCAL_RECHECK: VPNGate`", "L'API `search.json` répond en JSON sans challenge AWS WAF depuis la CI"]`
