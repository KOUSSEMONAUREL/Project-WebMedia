# all/koakuma

- Fichier canonique : `scrapers/webtoons/registry/sources.jsonl`
- Verdict courant : `UNKNOWN`
- Domaine upstream : `koakuma.moe`
- Derniere revision : `2026-12-16`
- Issue : `#795`
- Archive integrale : `scrapers/webtoons/registry/history/SOURCES_NON_SCRAPPABLES-2026-12-29.md`

## Decision courante

**Resume** : GET / sur les deux miroirs → 200, 2 725 o, portail adulte <title>Adult content - Koakuma</title> (POST /age) ; l'upstream embarque AnubisInterceptor qui résout un proof-of-work SHA-256 (/.within.website/x/cmd/anubis/api/pass-challenge)…

**Preuve complete** : `GET /` sur les deux miroirs → **200**, **2 725 o**, portail adulte `<title>Adult content - Koakuma</title>` (`POST /age`) ; l'upstream embarque `AnubisInterceptor` qui résout un proof-of-work SHA-256 (`/.within.website/x/cmd/anubis/api/pass-challenge`). `LIVE_UNVERIFIED: CI challenge`, `LOCAL_RECHECK: VPNGate`

**Condition de revivification** : GET /g/... rend le catalogue sans portail adulte ni preuve de travail Anubis depuis la CI

## Historique des detections

### Ligne 919

- Date de contexte : `2026-12-16`
- Issue de contexte : `#795`
- Cellules brutes : `["`all/koakuma`", "`koakuma.moe`, `koakuma.si`", "UNKNOWN", "`GET /` sur les deux miroirs → **200**, **2 725 o**, portail adulte `<title>Adult content - Koakuma</title>` (`POST /age`) ; l'upstream embarque `AnubisInterceptor` qui résout un proof-of-work SHA-256 (`/.within.website/x/cmd/anubis/api/pass-challenge`). `LIVE_UNVERIFIED: CI challenge`, `LOCAL_RECHECK: VPNGate`", "`GET /g/...` rend le catalogue sans portail adulte ni preuve de travail Anubis depuis la CI"]`

## Recheck local 2026-12-29

- `GET https://koakuma.moe/` → **200**, portail adulte `<title>Adult content - Koakuma</title>` ; `GET /g/` → défi Anubis (`<title>Making sure you're not a bot!</title>`, JSON `anubis_challenge`, difficulté 4) ; `/popular`, `/browse` et `https://koakuma.si/g/` → `OUI (Cloudflare)`.
- L'upstream `Koakuma.kt` (439 lignes) embarque `AnubisInterceptor.kt` (résolution SHA-256 du proof-of-work, repli WebView pour les requêtes non-GET) ; le lecteur exige un Turnstile quotidien. Verdict `UNKNOWN` maintenu, source non portée.
