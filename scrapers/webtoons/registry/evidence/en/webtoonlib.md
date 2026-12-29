# en/webtoonlib

- Fichier canonique : `scrapers/webtoons/registry/sources.jsonl`
- Verdict courant : `IGNORE`
- Domaine upstream : `webtoonlib.com`
- Derniere revision : `2026-11-20`
- Archive integrale : `scrapers/webtoons/registry/history/SOURCES_NON_SCRAPPABLES-2026-12-29.md`

## Decision courante

**Resume** : catalogue et fiches lisibles, mais les chapitres testés (summer-s-sweetness-2r2cj0fc ch. 8-vwfj53/7-vqieea, the-duke-s-obsession-with-his-wife-5a64q63y ch. 47-dbf8gw/46-k3tqrq) renvoient chapterType: SOFTSUB, pages: 0, manifest: false…

**Preuve complete** : Sondé le **2026-11-20** : catalogue et fiches lisibles, mais les chapitres testés (`summer-s-sweetness-2r2cj0fc` ch. `8-vwfj53`/`7-vqieea`, `the-duke-s-obsession-with-his-wife-5a64q63y` ch. `47-dbf8gw`/`46-k3tqrq`) renvoient `chapterType: SOFTSUB`, `pages: 0`, `manifest: false`, `readerAccessRequired: true` ; le lecteur exige Turnstile/accès navigateur et ne sert aucune URL d'image côté serveur

**Condition de revivification** : Le reader renvoie des pages sans readerAccessRequired ni Turnstile

## Historique des detections

### Ligne 78

- Date de contexte : `2026-10-02`
- Issue de contexte : `inconnue`
- Cellules brutes : `["`en/webtoonlib`", "`webtoonlib.com`", "IGNORE", "Sondé le **2026-11-20** : catalogue et fiches lisibles, mais les chapitres testés (`summer-s-sweetness-2r2cj0fc` ch. `8-vwfj53`/`7-vqieea`, `the-duke-s-obsession-with-his-wife-5a64q63y` ch. `47-dbf8gw`/`46-k3tqrq`) renvoient `chapterType: SOFTSUB`, `pages: 0`, `manifest: false`, `readerAccessRequired: true` ; le lecteur exige Turnstile/accès navigateur et ne sert aucune URL d'image côté serveur", "Le reader renvoie des pages sans `readerAccessRequired` ni Turnstile"]`
