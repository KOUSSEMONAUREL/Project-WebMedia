# en/mangaplaza

- Fichier canonique : `scrapers/webtoons/registry/sources.jsonl`
- Verdict courant : `IGNORE`
- Domaine upstream : `mangaplaza.com`
- Derniere revision : `2026-10-02`
- Archive integrale : `scrapers/webtoons/registry/history/SOURCES_NON_SCRAPPABLES-2026-12-29.md`

## Decision courante

**Resume** : Site vivant (200, 2,4 Mo) mais le lecteur impose SpeedBinb (déchiffrement), et l'API sws/apis/bibGetCntntInfo.php répond {"result":-100,"code":"E00006"} avec un mur login + achat de chapitre

**Preuve complete** : Site vivant (200, 2,4 Mo) mais le lecteur impose `SpeedBinb` (déchiffrement), et l'API `sws/apis/bibGetCntntInfo.php` répond `{"result":-100,"code":"E00006"}` avec un mur login + achat de chapitre

**Condition de revivification** : Un lecteur gratuit et non chiffré devient accessible sans WebView

## Historique des detections

### Ligne 65

- Date de contexte : `2026-10-02`
- Issue de contexte : `inconnue`
- Cellules brutes : `["`en/mangaplaza`", "`mangaplaza.com` + `reader.mangaplaza.com`", "IGNORE", "Site vivant (200, 2,4 Mo) mais le lecteur impose `SpeedBinb` (déchiffrement), et l'API `sws/apis/bibGetCntntInfo.php` répond `{\"result\":-100,\"code\":\"E00006\"}` avec un mur login + achat de chapitre", "Un lecteur gratuit et non chiffré devient accessible sans WebView"]`
