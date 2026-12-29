# en/towerofgodmangaonline

- Fichier canonique : `scrapers/webtoons/registry/sources.jsonl`
- Verdict courant : `IGNORE`
- Domaine upstream : `w85.thetowerofgod.com`
- Derniere revision : `2026-12-24`
- Issue : `#820`
- Archive integrale : `scrapers/webtoons/registry/history/SOURCES_NON_SCRAPPABLES-2026-12-29.md`

## Decision courante

**Resume** : GET / → 200, 185 287 o. La sourceList upstream ne contient qu'une seule série, Tower of God : source mono-série sans catalogue

**Preuve complete** : `GET /` → **200**, **185 287 o**. La `sourceList` upstream ne contient qu'une seule série, `Tower of God` : source mono-série sans catalogue

**Condition de revivification** : Le site expose un catalogue contenant d'autres séries

## Historique des detections

### Ligne 942

- Date de contexte : `2026-12-24`
- Issue de contexte : `#820`
- Cellules brutes : `["`en/towerofgodmangaonline`", "`w85.thetowerofgod.com`", "IGNORE", "`GET /` → **200**, **185 287 o**. La `sourceList` upstream ne contient qu'une seule série, `Tower of God` : source mono-série sans catalogue", "Le site expose un catalogue contenant d'autres séries"]`
