# all/hdoujin

- Fichier canonique : `scrapers/webtoons/registry/sources.jsonl`
- Verdict courant : `IGNORE`
- Domaine upstream : `hdoujin.org`
- Derniere revision : `2026-10-02`
- Archive integrale : `scrapers/webtoons/registry/history/SOURCES_NON_SCRAPPABLES-2026-12-29.md`

## Decision courante

**Resume** : HTTP 200 mais 4 000 o d'interstitiel contenant un cookie cf- ; l'API exige un token clearance obtenu via WebView

**Preuve complete** : HTTP 200 mais **4 000 o** d'interstitiel contenant un cookie `cf-` ; l'API exige un token `clearance` obtenu via WebView

**Condition de revivification** : L'API répond sans token clearance

## Historique des detections

### Ligne 60

- Date de contexte : `2026-10-02`
- Issue de contexte : `inconnue`
- Cellules brutes : `["`all/hdoujin`", "`hdoujin.org`", "IGNORE", "HTTP 200 mais **4 000 o** d'interstitiel contenant un cookie `cf-` ; l'API exige un token `clearance` obtenu via WebView", "L'API répond sans token `clearance`"]`
