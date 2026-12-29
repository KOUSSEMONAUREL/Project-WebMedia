# all/yabai

- Fichier canonique : `scrapers/webtoons/registry/sources.jsonl`
- Verdict courant : `BLOCKED`
- Domaine upstream : `yabai.si`
- Derniere revision : `2026-12-29`
- Issue : `#830`
- Archive integrale : `scrapers/webtoons/registry/history/SOURCES_NON_SCRAPPABLES-2026-12-29.md`

## Decision courante

**Resume** : GET / → 403, 902 o, <title>DDoS-Guard</title>, script js-challenge ; l'upstream embarque DDosGuardInterceptor. Anti-bot standard, pas site mort. LOCAL_RECHECK: DDoS-Guard

**Preuve complete** : `GET /` → **403**, **902 o**, `<title>DDoS-Guard</title>`, script `js-challenge` ; l'upstream `all/yabai` embarque `DDosGuardInterceptor.kt`. Aucun catalogue rendu. `LOCAL_RECHECK: DDoS-Guard`, `LIVE_UNVERIFIED: CI challenge`

**Condition de revivification** : Le catalogue est servi sans challenge DDoS-Guard depuis la CI

## Historique des detections

### Ligne 916

- Date de contexte : `2026-12-16`
- Issue de contexte : `#795`
- Cellules brutes : `["`all/yabai`", "`yabai.si`", "UNKNOWN", "`GET /` → **403**, **902 o**, `<title>DDoS-Guard</title>`, script `/.well-known/ddos-guard/js-challenge/index.js` et interceptor DDoS-Guard dans l'upstream. `LIVE_UNVERIFIED: CI challenge`, `LOCAL_RECHECK: VPNGate`", "Le catalogue est servi sans challenge DDoS-Guard depuis la CI"]`
