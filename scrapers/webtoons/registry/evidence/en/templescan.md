# en/templescan

- Fichier canonique : `scrapers/webtoons/registry/sources.jsonl`
- Verdict courant : `BLOCKED`
- Domaine upstream : `templetoons.com`
- Derniere revision : `2026-10-06`
- Issue : `#443`
- Archive integrale : `scrapers/webtoons/registry/history/SOURCES_NON_SCRAPPABLES-2026-12-29.md`

## Decision courante

**Resume** : 307 -> /challenge?redirect=%2F, puis 200 / 14 771 o avec marqueur de challenge ; aucun catalogue rendu

**Preuve complete** : `307` -> `/challenge?redirect=%2F`, puis `200` / **14 771 o** avec marqueur de challenge ; aucun catalogue rendu

**Condition de revivification** : La racine rend un catalogue lisible en HTTP simple (défi retiré, ou passage en Defensive mode)

## Historique des detections

### Ligne 512

- Date de contexte : `2026-10-06`
- Issue de contexte : `#443`
- Cellules brutes : `["`en/templescan`", "`templetoons.com`", "BLOCKED", "`307` -> `/challenge?redirect=%2F`, puis `200` / **14 771 o** avec marqueur de challenge ; aucun catalogue rendu", "La racine rend un catalogue lisible en HTTP simple (défi retiré, ou passage en Defensive mode)"]`
