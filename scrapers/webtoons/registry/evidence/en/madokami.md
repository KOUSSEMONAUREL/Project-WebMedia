# en/madokami

- Fichier canonique : `scrapers/webtoons/registry/sources.jsonl`
- Verdict courant : `IGNORE`
- Domaine upstream : `manga.madokami.al`
- Derniere revision : `2026-11-12`
- Archive integrale : `scrapers/webtoons/registry/history/SOURCES_NON_SCRAPPABLES-2026-12-29.md`

## Decision courante

**Resume** : / et /recent → 401 Unauthorized (250 o), WWW-Authenticate: Basic, server: nginx ; l'upstream Madokami.kt exige des identifiants utilisateur (Basic auth via préférences) et lève une IOException sans eux. Aucun catalogue public

**Preuve complete** : Sondé le **2026-11-12** (curl -4) : `/` et `/recent` → **401 Unauthorized** (250 o), `WWW-Authenticate: Basic`, `server: nginx` ; l'upstream `Madokami.kt` exige des identifiants utilisateur (Basic auth via préférences) et lève une `IOException` sans eux. Aucun catalogue public

**Condition de revivification** : Le catalogue /recent répond sans authentification Basic

## Historique des detections

### Ligne 77

- Date de contexte : `2026-10-02`
- Issue de contexte : `inconnue`
- Cellules brutes : `["`en/madokami`", "`manga.madokami.al`", "IGNORE", "Sondé le **2026-11-12** (curl -4) : `/` et `/recent` → **401 Unauthorized** (250 o), `WWW-Authenticate: Basic`, `server: nginx` ; l'upstream `Madokami.kt` exige des identifiants utilisateur (Basic auth via préférences) et lève une `IOException` sans eux. Aucun catalogue public", "Le catalogue `/recent` répond sans authentification Basic"]`
