# fr/onvatrad

- Fichier canonique : `scrapers/webtoons/registry/sources.jsonl`
- Verdict courant : `IGNORE`
- Domaine upstream : `onvatrad.net`
- Derniere revision : `2026-12-29`
- Issue : `#830`
- Archive integrale : `scrapers/webtoons/registry/history/SOURCES_NON_SCRAPPABLES-2026-12-29.md`

## Decision courante

**Resume** : GET /wp-json/wp/v2/posts?categories=4,13 → 200 (3 fiches) ; les fiches exposent FICHIER .PIPI (Dropbox) et des liens shorty.cfd chiffrés. Le .pipi téléchargé (Premier-Tour-de-Rousse.pipi) → 200, 3 372 o, openssl enc'd data with salted…

**Preuve complete** : `GET /wp-json/wp/v2/posts?categories=4,13` → **200** (3 fiches) ; les fiches exposent `FICHIER .PIPI` (Dropbox) et des liens `shorty.cfd` chiffrés. Le `.pipi` téléchargé (`Premier-Tour-de-Rousse.pipi`) → **200**, **3 372 o**, `openssl enc'd data with salted password, base64 encoded` (`U2FsdGVkX1...`). `Onvatrad.kt` déchiffre l'index avec CryptoJS, puis rend les pages depuis un PDF via `PdfRenderer` ou un ZIP via `ZipInterceptor` : aucune URL d'image directe

**Condition de revivification** : Des pages image servies directement, sans .pipi chiffré ni lecteur PDF/ZIP

## Historique des detections

### Ligne 952

- Date de contexte : `2026-12-29`
- Issue de contexte : `#830`
- Cellules brutes : `["`fr/onvatrad`", "`onvatrad.net`", "IGNORE", "`GET /wp-json/wp/v2/posts?categories=4,13` → **200** (3 fiches) ; les fiches exposent `FICHIER .PIPI` (Dropbox) et des liens `shorty.cfd` chiffrés. Le `.pipi` téléchargé (`Premier-Tour-de-Rousse.pipi`) → **200**, **3 372 o**, `openssl enc'd data with salted password, base64 encoded` (`U2FsdGVkX1...`). `Onvatrad.kt` déchiffre l'index avec CryptoJS, puis rend les pages depuis un PDF via `PdfRenderer` ou un ZIP via `ZipInterceptor` : aucune URL d'image directe", "Des pages image servies directement, sans `.pipi` chiffré ni lecteur PDF/ZIP"]`
