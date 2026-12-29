# en/mangabay

- Fichier canonique : `scrapers/webtoons/registry/sources.jsonl`
- Verdict courant : `IGNORE`
- Domaine upstream : `manga-bay.biz`
- Derniere revision : `2026-10-23`
- Issue : `#500`
- Archive integrale : `scrapers/webtoons/registry/history/SOURCES_NON_SCRAPPABLES-2026-12-29.md`

## Decision courante

**Resume** : Re-sonde du 2026-10-23 maintenue : 302 → /_c?t=<token>&u=https%3A%2F%2Fmanga-bay.biz%2F, cible 404 ; l'upstream re-liste toujours src/en/mangabay (DleGuardResolver.kt inchangé). Verdict ignoré maintenu

**Preuve complete** : **Re-sonde du 2026-10-23 maintenue** : `302` → `/_c?t=<token>&u=https%3A%2F%2Fmanga-bay.biz%2F`, cible **404** ; l'upstream re-liste toujours `src/en/mangabay` (DleGuardResolver.kt inchangé). Verdict ignoré maintenu

**Condition de revivification** : Le garde DLE sert un vrai catalogue sans WebView (ou le cookie __guard_trust devient calculable sans navigateur)

## Historique des detections

### Ligne 69

- Date de contexte : `2026-10-02`
- Issue de contexte : `inconnue`
- Cellules brutes : `["`en/mangabay`", "`manga-bay.biz`", "IGNORE", "Sondé le 2026-10-04 (`curl -4`, via WARP puis `--noproxy '*'`) : `/` répond une page d'attente JS (spinner, `token mode modern`, contrôle `webdriver`/`hasCrypto`) sans catalogue ; l'upstream ne la franchit que via `runWebViewBlocking` (`DleGuardResolver.kt`, cookie `__guard_trust`). Re-sonde du 2026-10-23 : `302` vers `/_c?t=<token>&u=https%3A%2F%2Fmanga-bay.biz%2F`, cible `404` — le garde DLE persiste, verdict maintenu", "Le garde DLE sert un vrai catalogue sans WebView (ou le cookie `__guard_trust` devient calculable sans navigateur)"]`

### Ligne 761

- Date de contexte : `2026-10-23`
- Issue de contexte : `#500`
- Cellules brutes : `["`en/mangabay`", "`manga-bay.biz`", "IGNORE", "**Re-sonde du 2026-10-23 maintenue** : `302` → `/_c?t=<token>&u=https%3A%2F%2Fmanga-bay.biz%2F`, cible **404** ; l'upstream re-liste toujours `src/en/mangabay` (DleGuardResolver.kt inchangé). Verdict ignoré maintenu", "idem"]`
