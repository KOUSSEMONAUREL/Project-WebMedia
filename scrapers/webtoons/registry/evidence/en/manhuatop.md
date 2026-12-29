# en/manhuatop

- Fichier canonique : `scrapers/webtoons/registry/sources.jsonl`
- Verdict courant : `BUILD`
- Domaine upstream : `manhuatop.org`
- Derniere revision : `2026-10-27`
- Issue : `#555`
- Archive integrale : `scrapers/webtoons/registry/history/SOURCES_NON_SCRAPPABLES-2026-12-29.md`

## Decision courante

**Resume** : Re-sonde du 2026-10-27 depuis une IP résidentielle (France) : /series/ -> 200, 222 614 o, <title>Manga Archive - Manhua Top</title>, liens de catalogue (/series/?sort=latest_update). /api/discovery?path=/series/ reste 403 Cloudflare même…

**Preuve complete** : Re-sonde du **2026-10-27** depuis une IP résidentielle (France) : `/series/` -> **200**, 222 614 o, `<title>Manga Archive - Manhua Top</title>`, liens de catalogue (`/series/?sort=latest_update`). `/api/discovery?path=/series/` reste `403` Cloudflare même localement : seul le catalogue HTML est vérifié. `LOCAL_RECHECK: residential`. Port custom à faire

**Condition de revivification** : Construire le port .ts et le valider par le gate

## Historique des detections

### Ligne 819

- Date de contexte : `2026-10-27`
- Issue de contexte : `#555`
- Cellules brutes : `["`en/manhuatop`", "`manhuatop.org`", "BUILD", "Re-sonde du **2026-10-27** depuis une IP résidentielle (France) : `/series/` -> **200**, 222 614 o, `<title>Manga Archive - Manhua Top</title>`, liens de catalogue (`/series/?sort=latest_update`). `/api/discovery?path=/series/` reste `403` Cloudflare même localement : seul le catalogue HTML est vérifié. `LOCAL_RECHECK: residential`. Port custom à faire"]`
