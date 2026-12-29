# en/comichubfree

- Fichier canonique : `scrapers/webtoons/registry/sources.jsonl`
- Verdict courant : `BUILD`
- Domaine upstream : `comichubfree.com`
- Derniere revision : `2026-11-23`
- Issue : `#544`
- Archive integrale : `scrapers/webtoons/registry/history/SOURCES_NON_SCRAPPABLES-2026-12-29.md`

## Decision courante

**Resume** : /popular-comic → 200, 127 114 o, 40 liens /comic/<slug> ; fiche /comic/invincible → 200, 68 719 o, div.episode-list présent et liens /invincible/issue-<n> ; aucun challenge dans le corps. Ancien verdict UNKNOWN, revival confirmé le…

**Preuve complete** : Sondé le **2026-11-23** (curl -4, UA Chrome) : `/popular-comic` → **200**, 127 114 o, **40** liens `/comic/<slug>` ; fiche `/comic/invincible` → **200**, 68 719 o, `div.episode-list` présent et liens `/invincible/issue-<n>` ; aucun challenge dans le corps. Ancien verdict `UNKNOWN`, revival confirmé le 2026-11-23

**Condition de revivification** : Construire le port .ts dans un prochain cycle (source rouverte le 2026-11-23)

## Historique des detections

### Ligne 782

- Date de contexte : `2026-10-26`
- Issue de contexte : `#544`
- Cellules brutes : `["`en/comichubfree`", "`comichubfree.com`", "BUILD", "Sondé le **2026-11-23** (curl -4, UA Chrome) : `/popular-comic` → **200**, 127 114 o, **40** liens `/comic/<slug>` ; fiche `/comic/invincible` → **200**, 68 719 o, `div.episode-list` présent et liens `/invincible/issue-<n>` ; aucun challenge dans le corps. Ancien verdict `UNKNOWN`, revival confirmé le 2026-11-23", "Construire le port `.ts` dans un prochain cycle (source rouverte le 2026-11-23)"]`
