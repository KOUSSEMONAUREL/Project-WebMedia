# fr/astralmanga

- Fichier canonique : `scrapers/webtoons/registry/sources.jsonl`
- Verdict courant : `RETIRE`
- Domaine upstream : `astral-manga.fr`
- Derniere revision : `2026-12-26`
- Issue : `#786`
- Archive integrale : `scrapers/webtoons/registry/history/SOURCES_NON_SCRAPPABLES-2026-12-29.md`

## Decision courante

**Resume** : GET / → 200, 372 135 o, catalogue Next.js avec liens /manga/<uuid> ; fiche /manga/84152553-d710-43b3-9677-a07df2778972 → 200, 411 754 o, titre « Juujika no Rokunin - Astral Manga ». Ancienne preuve (2026-10-05) : 403 + 5 470 o, Just a…

**Preuve complete** : Revu le **2026-12-10** (issue #786, Phase 0), en IPv4 (`curl -4`, UA Chrome, sans tunnel) : `GET /` → **200**, 372 135 o, catalogue Next.js avec liens `/manga/<uuid>` ; fiche `/manga/84152553-d710-43b3-9677-a07df2778972` → **200**, 411 754 o, titre « Juujika no Rokunin - Astral Manga ». Ancienne preuve (2026-10-05) : `403` + **5 470 o**, `Just a moment...`, `cf-mitigated: challenge` (`cf-ray: a45ee814b8cf9dae-CDG`)

**Condition de revivification** : n/a — port livré dans fr/astralmanga.ts (gate OK le 2026-12-26 : 67 chapitres, 12 pages)

## Historique des detections

### Ligne 105

- Date de contexte : `2026-10-05`
- Issue de contexte : `inconnue`
- Cellules brutes : `["`fr/astralmanga`", "`astral-manga.fr`", "RETIRÉ", "Revu le **2026-12-10** (issue #786, Phase 0), en IPv4 (`curl -4`, UA Chrome, sans tunnel) : `GET /` → **200**, 372 135 o, catalogue Next.js avec liens `/manga/<uuid>` ; fiche `/manga/84152553-d710-43b3-9677-a07df2778972` → **200**, 411 754 o, titre « Juujika no Rokunin - Astral Manga ». Ancienne preuve (2026-10-05) : `403` + **5 470 o**, `Just a moment...`, `cf-mitigated: challenge` (`cf-ray: a45ee814b8cf9dae-CDG`)", "n/a — port livré dans `fr/astralmanga.ts` (gate OK le 2026-12-26 : 67 chapitres, 12 pages)"]`
