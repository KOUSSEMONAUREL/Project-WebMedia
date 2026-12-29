# en/manganelo

- Fichier canonique : `scrapers/webtoons/registry/sources.jsonl`
- Verdict courant : `UNKNOWN`
- Domaine upstream : `www.saiyanmanga.com/manga/asha-of-the-borderlands`
- Derniere revision : `2026-11-30`
- Issue : `#745`
- Archive integrale : `scrapers/webtoons/registry/history/SOURCES_NON_SCRAPPABLES-2026-12-29.md`

## Decision courante

**Resume** : www3.saiyanmanga.com ne résout plus (NXDOMAIN), mais GET https://www.saiyanmanga.com/ → 200, 480 195 o, 104 liens /manga/... : le catalogue est vivant. La fiche /manga/asha-of-the-borderlands → 403, 5 742 o, <title>Just a…

**Preuve complete** : `www3.saiyanmanga.com` ne résout plus (NXDOMAIN), mais `GET https://www.saiyanmanga.com/` → **200**, **480 195 o**, **104** liens `/manga/...` : le catalogue est vivant. La fiche `/manga/asha-of-the-borderlands` → **403**, **5 742 o**, `<title>Just a moment...</title>`, `server: cloudflare`. `LIVE_UNVERIFIED: CI challenge`, `LOCAL_RECHECK: VPNGate`

**Condition de revivification** : La fiche /manga/<slug> est servie sans défi Cloudflare depuis la CI

## Historique des detections

### Ligne 857

- Date de contexte : `2026-11-26`
- Issue de contexte : `#726`
- Cellules brutes : `["`en/manganelo`", "`www.saiyanmanga.com` (redirige vers `www3.saiyanmanga.com`)", "IGNORE", "`GET https://www.saiyanmanga.com/` → **301** vers `https://www3.saiyanmanga.com/` ; `www3.saiyanmanga.com` → **NXDOMAIN** (aucun enregistrement A). L'ancien domaine `manganelo.com` répond **403** Cloudflare. La source upstream pointe désormais sur un hôte qui n'existe pas", "`www3.saiyanmanga.com` résout et sert un catalogue lisible, ou l'upstream repointe vers un domaine vivant"]`

### Ligne 866

- Date de contexte : `2026-11-30`
- Issue de contexte : `#745`
- Cellules brutes : `["`en/manganelo`", "`www.saiyanmanga.com/manga/asha-of-the-borderlands`", "UNKNOWN", "`www3.saiyanmanga.com` ne résout plus (NXDOMAIN), mais `GET https://www.saiyanmanga.com/` → **200**, **480 195 o**, **104** liens `/manga/...` : le catalogue est vivant. La fiche `/manga/asha-of-the-borderlands` → **403**, **5 742 o**, `<title>Just a moment...</title>`, `server: cloudflare`. `LIVE_UNVERIFIED: CI challenge`, `LOCAL_RECHECK: VPNGate`", "La fiche `/manga/<slug>` est servie sans défi Cloudflare depuis la CI"]`
