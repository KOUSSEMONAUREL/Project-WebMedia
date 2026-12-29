# en/toonkotsu

- Fichier canonique : `scrapers/webtoons/registry/sources.jsonl`
- Verdict courant : `UNKNOWN`
- Domaine upstream : `toonkotsu.com`
- Derniere revision : `2026-11-15`
- Issue : `#642`
- Archive integrale : `scrapers/webtoons/registry/history/SOURCES_NON_SCRAPPABLES-2026-12-29.md`

## Decision courante

**Resume** : / et le catalogue /cdn/v1/browse → 200 (23 238 o), mais les fiches /title/vz5r6i-chainsaw-man et /title/hhimlm-solo-leveling renvoient le défi Cloudflare (403, 5 809–5 812 o, <title>Just a moment...</title>). Le défi décrit l’IP du runner…

**Preuve complete** : `/` et le catalogue `/cdn/v1/browse` → **200** (23 238 o), mais les fiches `/title/vz5r6i-chainsaw-man` et `/title/hhimlm-solo-leveling` renvoient le défi Cloudflare (`403`, **5 809–5 812 o**, `<title>Just a moment...</title>`). Le défi décrit l’IP du runner : recheck local via VPNGate

**Condition de revivification** : Les fiches /title/<slug> sont servies sans challenge Cloudflare depuis la CI

## Historique des detections

### Ligne 128

- Date de contexte : `2026-10-15`
- Issue de contexte : `#469`
- Cellules brutes : `["`en/toonkotsu`", "`toonkotsu.com`", "RETIRÉ", "Revu le **2026-12-09** (issue #784) depuis la CI, en IPv4 (`curl -4`, UA Chrome, sans tunnel) : `/browse` → **200**, 367 806 o, nombreux liens `/manga/<id>` ; `/api/browse` → **200**, JSON 24 161 o (`total` 108 143) ; fiche `/manga/w0tx7b1a1` → **200**, 996 875 o, titre « The Fragrant Flower Blooms With Dignity · Toonkotsu » ; l'ancienne fiche `/title/vz5r6i-chainsaw-man` répond toujours **200** (1 036 597 o). Ancienne preuve (2026-11-15) : fiches `/title/...` en `403` challenge Cloudflare", "n/a — source rouverte (candidat `NOUVEAU`/`BUILD`, aucun `.ts` commité)"]`

### Ligne 837

- Date de contexte : `2026-11-15`
- Issue de contexte : `#642`
- Cellules brutes : `["`en/toonkotsu`", "`toonkotsu.com`", "UNKNOWN (maintenu)", "`/` et le catalogue `/cdn/v1/browse` → **200** (23 238 o), mais les fiches `/title/vz5r6i-chainsaw-man` et `/title/hhimlm-solo-leveling` renvoient le défi Cloudflare (`403`, **5 809–5 812 o**, `<title>Just a moment...</title>`). Le défi décrit l’IP du runner : recheck local via VPNGate"]`
