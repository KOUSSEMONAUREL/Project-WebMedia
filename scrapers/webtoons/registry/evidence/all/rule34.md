# all/rule34

- Fichier canonique : `scrapers/webtoons/registry/sources.jsonl`
- Verdict courant : `UNKNOWN`
- Domaine upstream : `rule34.xxx`
- Derniere revision : `2026-12-16`
- Issue : `#795`
- Archive integrale : `scrapers/webtoons/registry/history/SOURCES_NON_SCRAPPABLES-2026-12-29.md`

## Decision courante

**Resume** : curl -4 https://rule34.xxx/ → TLS reset (curl: (35)) ; sonde antérieure : 403 avec CAPTCHA. LIVE_UNVERIFIED: transport, LOCAL_RECHECK: VPNGate

**Preuve complete** : `curl -4 https://rule34.xxx/` → TLS reset (`curl: (35)`) ; sonde antérieure : **403** avec CAPTCHA. `LIVE_UNVERIFIED: transport`, `LOCAL_RECHECK: VPNGate`

**Condition de revivification** : L'API ou le catalogue répond sans reset TLS ni CAPTCHA depuis la CI

## Historique des detections

### Ligne 917

- Date de contexte : `2026-12-16`
- Issue de contexte : `#795`
- Cellules brutes : `["`all/rule34`", "`rule34.xxx`", "UNKNOWN", "`curl -4 https://rule34.xxx/` → TLS reset (`curl: (35)`) ; sonde antérieure : **403** avec CAPTCHA. `LIVE_UNVERIFIED: transport`, `LOCAL_RECHECK: VPNGate`", "L'API ou le catalogue répond sans reset TLS ni CAPTCHA depuis la CI"]`
