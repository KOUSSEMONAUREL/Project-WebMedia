# all/myreadingmanga

- Fichier canonique : `scrapers/webtoons/registry/sources.jsonl`
- Verdict courant : `UNKNOWN`
- Domaine upstream : `myreadingmanga.info`
- Derniere revision : `2026-12-16`
- Issue : `#795`
- Archive integrale : `scrapers/webtoons/registry/history/SOURCES_NON_SCRAPPABLES-2026-12-29.md`

## Decision courante

**Resume** : curl -4 https://myreadingmanga.info/ → TLS reset (curl: (35) Recv failure: Connexion ré-initialisée par le correspondant) ; sonde antérieure : 403 Cloudflare. LIVE_UNVERIFIED: transport, LOCAL_RECHECK: VPNGate

**Preuve complete** : `curl -4 https://myreadingmanga.info/` → TLS reset (`curl: (35) Recv failure: Connexion ré-initialisée par le correspondant`) ; sonde antérieure : **403** Cloudflare. `LIVE_UNVERIFIED: transport`, `LOCAL_RECHECK: VPNGate`

**Condition de revivification** : Le catalogue répond sans reset TLS ni challenge Cloudflare depuis la CI

## Historique des detections

### Ligne 915

- Date de contexte : `2026-12-16`
- Issue de contexte : `#795`
- Cellules brutes : `["`all/myreadingmanga`", "`myreadingmanga.info`", "UNKNOWN", "`curl -4 https://myreadingmanga.info/` → TLS reset (`curl: (35) Recv failure: Connexion ré-initialisée par le correspondant`) ; sonde antérieure : **403** Cloudflare. `LIVE_UNVERIFIED: transport`, `LOCAL_RECHECK: VPNGate`", "Le catalogue répond sans reset TLS ni challenge Cloudflare depuis la CI"]`
