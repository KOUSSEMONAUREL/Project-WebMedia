# fr/histoiredhentai

- Fichier canonique : `scrapers/webtoons/registry/sources.jsonl`
- Verdict courant : `IGNORE`
- Domaine upstream : `hhentai.fr`
- Derniere revision : `2026-11-24`
- Archive integrale : `scrapers/webtoons/registry/history/SOURCES_NON_SCRAPPABLES-2026-12-29.md`

## Decision courante

**Resume** : HTTP 200 mais page « Site bloqué » du ministère de l'Intérieur (interieur.gouv.fr) sur hhentai.fr et www.hhentai.fr ; HTTPS en échec TLS (curl 35). L'extension a été supprimée upstream le 2026-11-24 (582615a...14e2239, 404 sur…

**Preuve complete** : Sondé le **2026-11-24** : HTTP **200** mais page « Site bloqué » du ministère de l'Intérieur (`interieur.gouv.fr`) sur `hhentai.fr` et `www.hhentai.fr` ; HTTPS en échec TLS (curl 35). L'extension a été supprimée upstream le 2026-11-24 (`582615a...14e2239`, 404 sur `src/fr/histoiredhentai/build.gradle.kts`) et le port a été retiré

**Condition de revivification** : Le domaine ressert un catalogue lisible hors page de blocage

## Historique des detections

### Ligne 79

- Date de contexte : `2026-10-02`
- Issue de contexte : `inconnue`
- Cellules brutes : `["`fr/histoiredhentai`", "`hhentai.fr`", "IGNORE", "Sondé le **2026-11-24** : HTTP **200** mais page « Site bloqué » du ministère de l'Intérieur (`interieur.gouv.fr`) sur `hhentai.fr` et `www.hhentai.fr` ; HTTPS en échec TLS (curl 35). L'extension a été supprimée upstream le 2026-11-24 (`582615a...14e2239`, 404 sur `src/fr/histoiredhentai/build.gradle.kts`) et le port a été retiré", "Le domaine ressert un catalogue lisible hors page de blocage"]`
