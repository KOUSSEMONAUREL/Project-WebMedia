# fr/japscan

- Fichier canonique : `scrapers/webtoons/registry/sources.jsonl`
- Verdict courant : `IGNORE`
- Domaine upstream : `www.japscan.foo`
- Derniere revision : `2026-10-02`
- Archive integrale : `scrapers/webtoons/registry/history/SOURCES_NON_SCRAPPABLES-2026-12-29.md`

## Decision courante

**Resume** : Site vivant (200, 2 166 813 o) — l'upstream pointe déjà sur .foo, donc le domaine n'est pas la cause. Le lecteur exige un WebView + descrambler JS (ReaderScripts.kt)

**Preuve complete** : Site **vivant** (200, 2 166 813 o) — l'upstream pointe déjà sur `.foo`, donc le domaine n'est pas la cause. Le lecteur exige un WebView + descrambler JS (`ReaderScripts.kt`)

**Condition de revivification** : Les URLs de pages du lecteur deviennent lisibles sans WebView

## Historique des detections

### Ligne 67

- Date de contexte : `2026-10-02`
- Issue de contexte : `inconnue`
- Cellules brutes : `["`fr/japscan`", "`www.japscan.foo`", "IGNORE", "Site **vivant** (200, 2 166 813 o) — l'upstream pointe déjà sur `.foo`, donc le domaine n'est pas la cause. Le lecteur exige un WebView + descrambler JS (`ReaderScripts.kt`)", "Les URLs de pages du lecteur deviennent lisibles sans WebView"]`
