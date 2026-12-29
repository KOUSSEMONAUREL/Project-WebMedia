# all/cinblue

- Fichier canonique : `scrapers/webtoons/registry/sources.jsonl`
- Verdict courant : `IGNORE`
- Domaine upstream : `cin.blue`
- Derniere revision : `2026-11-08`
- Archive integrale : `scrapers/webtoons/registry/history/SOURCES_NON_SCRAPPABLES-2026-12-29.md`

## Decision courante

**Resume** : 200, titre « Download or Watch your favorite doujin » ; les liens sont /v/<id> (vidéos/doujin), /search, /fyp, /chat : c’est un site de doujin/vidéo, pas un catalogue manga/webtoon, et il n’y a aucune URL de fiche de série

**Preuve complete** : Sondé le 2026-11-08 (curl -4) : **200**, titre « Download or Watch your favorite doujin » ; les liens sont `/v/<id>` (vidéos/doujin), `/search`, `/fyp`, `/chat` : c’est un site de doujin/vidéo, **pas un catalogue manga/webtoon**, et il n’y a aucune URL de fiche de série

**Condition de revivification** : Un catalogue manga lisible apparaît

## Historique des detections

### Ligne 73

- Date de contexte : `2026-10-02`
- Issue de contexte : `inconnue`
- Cellules brutes : `["`all/cinblue`", "`cin.blue`", "IGNORE", "Sondé le 2026-11-08 (curl -4) : **200**, titre « Download or Watch your favorite doujin » ; les liens sont `/v/<id>` (vidéos/doujin), `/search`, `/fyp`, `/chat` : c’est un site de doujin/vidéo, **pas un catalogue manga/webtoon**, et il n’y a aucune URL de fiche de série", "Un catalogue manga lisible apparaît"]`
