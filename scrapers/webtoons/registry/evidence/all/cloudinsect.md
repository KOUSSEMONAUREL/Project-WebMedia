# all/cloudinsect

- Fichier canonique : `scrapers/webtoons/registry/sources.jsonl`
- Verdict courant : `IGNORE`
- Domaine upstream : `cloudinsect.com`
- Derniere revision : `2026-12-12`
- Issue : `#786`
- Archive integrale : `scrapers/webtoons/registry/history/SOURCES_NON_SCRAPPABLES-2026-12-29.md`

## Decision courante

**Resume** : GET / → 200, 57 390 o, <title>云虫 阅读目录</title>. L'upstream n'expose qu'une seule oeuvre de WLOP, sans catalogue de séries

**Preuve complete** : `GET /` → **200**, **57 390 o**, `<title>云虫 阅读目录</title>`. L'upstream n'expose qu'une seule oeuvre de WLOP, sans catalogue de séries

**Condition de revivification** : n/a, source mono-oeuvre

## Historique des detections

### Ligne 881

- Date de contexte : `2026-12-12`
- Issue de contexte : `#786`
- Cellules brutes : `["`all/cloudinsect`", "`cloudinsect.com`", "IGNORE", "`GET /` → **200**, **57 390 o**, `<title>云虫 阅读目录</title>`. L'upstream n'expose qu'une seule oeuvre de WLOP, sans catalogue de séries", "n/a, source mono-oeuvre"]`
