# all/jellyfin

- Fichier canonique : `scrapers/webtoons/registry/sources.jsonl`
- Verdict courant : `IGNORE`
- Domaine upstream : `http://127.0.0.1:8096`
- Derniere revision : `2026-10-02`
- Issue : `#668`
- Archive integrale : `scrapers/webtoons/registry/history/SOURCES_NON_SCRAPPABLES-2026-12-29.md`

## Decision courante

**Resume** : Source auto-hébergée ajoutée par l'issue #668 : Jellyfin.kt lit l'adresse du serveur (PREF_ADDRESS, vide par défaut), un nom d'utilisateur et un mot de passe depuis les préférences, puis authentifie chaque appel (Users/AuthenticateByName)…

**Preuve complete** : Source **auto-hébergée** ajoutée par l'issue #668 : `Jellyfin.kt` lit l'adresse du serveur (`PREF_ADDRESS`, vide par défaut), un nom d'utilisateur et un mot de passe depuis les préférences, puis authentifie chaque appel (`Users/AuthenticateByName`) ; `build.gradle.kts` déclare `http://127.0.0.1:8096`. Aucune instance publique n'est exposée et le lecteur s'appuie sur l'archive Android (`PageReader.kt`)

**Condition de revivification** : Une instance Jellyfin publique sans authentification exposée

## Historique des detections

### Ligne 71

- Date de contexte : `2026-10-02`
- Issue de contexte : `inconnue`
- Cellules brutes : `["`all/jellyfin`", "`http://127.0.0.1:8096` (préférence utilisateur)", "IGNORE", "Source **auto-hébergée** ajoutée par l'issue #668 : `Jellyfin.kt` lit l'adresse du serveur (`PREF_ADDRESS`, vide par défaut), un nom d'utilisateur et un mot de passe depuis les préférences, puis authentifie chaque appel (`Users/AuthenticateByName`) ; `build.gradle.kts` déclare `http://127.0.0.1:8096`. Aucune instance publique n'est exposée et le lecteur s'appuie sur l'archive Android (`PageReader.kt`)", "Une instance Jellyfin publique sans authentification exposée"]`
