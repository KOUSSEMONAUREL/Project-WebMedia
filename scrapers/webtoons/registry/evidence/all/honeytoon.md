# all/honeytoon

- Fichier canonique : `scrapers/webtoons/registry/sources.jsonl`
- Verdict courant : `IGNORE`
- Domaine upstream : `honeytoon.com`
- Derniere revision : `2026-12-16`
- Issue : `#795`
- Archive integrale : `scrapers/webtoons/registry/history/SOURCES_NON_SCRAPPABLES-2026-12-29.md`

## Decision courante

**Resume** : GET / → 200, 437 212 o, <title>HoneyToon - Read Comics Online: Manga &amp; Manhwa Comics</title>. Les pages scannées arrivent en application/octet-stream avec en-tête X-Part-Sizes et sont réassemblées en Bitmap par…

**Preuve complete** : `GET /` → **200**, **437 212 o**, `<title>HoneyToon - Read Comics Online: Manga &amp; Manhwa Comics</title>`. Les pages scannées arrivent en `application/octet-stream` avec en-tête `X-Part-Sizes` et sont réassemblées en Bitmap par `ScrambledImageInterceptor` (6 langues)

**Condition de revivification** : Des pages servies en images standards, sans réassemblage d'octets côté client

## Historique des detections

### Ligne 911

- Date de contexte : `2026-12-16`
- Issue de contexte : `#795`
- Cellules brutes : `["`all/honeytoon`", "`honeytoon.com`", "IGNORE", "`GET /` → **200**, **437 212 o**, `<title>HoneyToon - Read Comics Online: Manga &amp; Manhwa Comics</title>`. Les pages scannées arrivent en `application/octet-stream` avec en-tête `X-Part-Sizes` et sont réassemblées en Bitmap par `ScrambledImageInterceptor` (6 langues)", "Des pages servies en images standards, sans réassemblage d'octets côté client"]`
