# all/mangadotnet

- Fichier canonique : `scrapers/webtoons/registry/sources.jsonl`
- Verdict courant : `BUILD`
- Domaine upstream : `mangadot.net`
- Derniere revision : `2026-11-23`
- Issue : `#544`
- Archive integrale : `scrapers/webtoons/registry/history/SOURCES_NON_SCRAPPABLES-2026-12-29.md`

## Decision courante

**Resume** : / → 200, 295 662 o, 96 liens /manga/<id> (ex. /manga/913) ; fiche /manga/913 → 200, 393 698 o, 67 liens de chapitres, <title>The Shepherd Wizard Manhwa – Read Online (MangaDot)</title> ; aucun challenge Cloudflare. Ancien verdict UNKNOWN…

**Preuve complete** : Sondé le **2026-11-23** (curl -4, UA Chrome) : `/` → **200**, 295 662 o, **96** liens `/manga/<id>` (ex. `/manga/913`) ; fiche `/manga/913` → **200**, 393 698 o, **67** liens de chapitres, `<title>The Shepherd Wizard Manhwa – Read Online (MangaDot)</title>` ; aucun challenge Cloudflare. Ancien verdict `UNKNOWN`, revival confirmé le 2026-11-23

**Condition de revivification** : Construire le port .ts dans un prochain cycle (source rouverte le 2026-11-23)

## Historique des detections

### Ligne 780

- Date de contexte : `2026-10-26`
- Issue de contexte : `#544`
- Cellules brutes : `["`all/mangadotnet`", "`mangadot.net`", "BUILD", "Sondé le **2026-11-23** (curl -4, UA Chrome) : `/` → **200**, 295 662 o, **96** liens `/manga/<id>` (ex. `/manga/913`) ; fiche `/manga/913` → **200**, 393 698 o, **67** liens de chapitres, `<title>The Shepherd Wizard Manhwa – Read Online (MangaDot)</title>` ; aucun challenge Cloudflare. Ancien verdict `UNKNOWN`, revival confirmé le 2026-11-23", "Construire le port `.ts` dans un prochain cycle (source rouverte le 2026-11-23)"]`
