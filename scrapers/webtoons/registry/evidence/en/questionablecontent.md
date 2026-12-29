# en/questionablecontent

- Fichier canonique : `scrapers/webtoons/registry/sources.jsonl`
- Verdict courant : `IGNORE`
- Domaine upstream : `www.questionablecontent.net`
- Derniere revision : `2026-12-24`
- Issue : `#820`
- Archive integrale : `scrapers/webtoons/registry/history/SOURCES_NON_SCRAPPABLES-2026-12-29.md`

## Decision courante

**Resume** : GET / → 200, 10 203 o ; GET /archive.php → 200, 2 147 669 o. L'upstream QuestionableContent.kt ne retourne qu'une seule fiche codée en dur et une recherche vide : c'est un webcomic mono-oeuvre, sans catalogue multi-séries

**Preuve complete** : `GET /` → **200**, **10 203 o** ; `GET /archive.php` → **200**, **2 147 669 o**. L'upstream `QuestionableContent.kt` ne retourne qu'une seule fiche codée en dur et une recherche vide : c'est un webcomic mono-oeuvre, sans catalogue multi-séries

**Condition de revivification** : Le site expose un catalogue multi-séries avec recherche

## Historique des detections

### Ligne 940

- Date de contexte : `2026-12-24`
- Issue de contexte : `#820`
- Cellules brutes : `["`en/questionablecontent`", "`www.questionablecontent.net`", "IGNORE", "`GET /` → **200**, **10 203 o** ; `GET /archive.php` → **200**, **2 147 669 o**. L'upstream `QuestionableContent.kt` ne retourne qu'une seule fiche codée en dur et une recherche vide : c'est un webcomic mono-oeuvre, sans catalogue multi-séries", "Le site expose un catalogue multi-séries avec recherche"]`
