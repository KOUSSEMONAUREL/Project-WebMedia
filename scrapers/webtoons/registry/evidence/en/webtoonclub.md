# en/webtoonclub

- Fichier canonique : `scrapers/webtoons/registry/sources.jsonl`
- Verdict courant : `RETIRE`
- Domaine upstream : `webtoonclub.com`
- Derniere revision : `2026-12-24`
- Issue : `#820`
- Archive integrale : `scrapers/webtoons/registry/history/SOURCES_NON_SCRAPPABLES-2026-12-29.md`

## Decision courante

**Resume** : Extension supprimée upstream au cycle #820. Sondé le 2026-12-24 en IPv4 (curl -4, UA Chrome) : webtoonclub.com et www.webtoonclub.com sont en NXDOMAIN (aucun enregistrement A/AAAA) ; le batch retourne getaddrinfo ENOTFOUND webtoonclub.com…

**Preuve complete** : Extension supprimée upstream au cycle #820. Sondé le **2026-12-24** en IPv4 (`curl -4`, UA Chrome) : `webtoonclub.com` et `www.webtoonclub.com` sont en **NXDOMAIN** (aucun enregistrement A/AAAA) ; le batch retourne `getaddrinfo ENOTFOUND webtoonclub.com`. Port `.ts` supprimé

**Condition de revivification** : Le domaine résout et sert un catalogue lisible

## Historique des detections

### Ligne 943

- Date de contexte : `2026-12-24`
- Issue de contexte : `#820`
- Cellules brutes : `["`en/webtoonclub`", "`webtoonclub.com`", "RETIRÉ", "Extension supprimée upstream au cycle #820. Sondé le **2026-12-24** en IPv4 (`curl -4`, UA Chrome) : `webtoonclub.com` et `www.webtoonclub.com` sont en **NXDOMAIN** (aucun enregistrement A/AAAA) ; le batch retourne `getaddrinfo ENOTFOUND webtoonclub.com`. Port `.ts` supprimé", "Le domaine résout et sert un catalogue lisible"]`
