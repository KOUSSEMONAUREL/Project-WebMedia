# en/dorotoons

- Fichier canonique : `scrapers/webtoons/registry/sources.jsonl`
- Verdict courant : `BLOCKED`
- Domaine upstream : `dorotoons.com`
- Derniere revision : `2026-11-26`
- Issue : `#726`
- Archive integrale : `scrapers/webtoons/registry/history/SOURCES_NON_SCRAPPABLES-2026-12-29.md`

## Decision courante

**Resume** : GET / et GET /browse?sort=popular → 302 vers /__human?next=..., corps vide, server: cloudflare ; /__human?next=%2Fbrowse%3Fsort%3Dpopular → 200, 37 258 o, <title>Checking your browser — Doro Toons</title>, formulaire #hcForm et challenge…

**Preuve complete** : `GET /` et `GET /browse?sort=popular` → **302** vers `/__human?next=...`, corps vide, `server: cloudflare` ; `/__human?next=%2Fbrowse%3Fsort%3Dpopular` → **200**, **37 258 o**, `<title>Checking your browser — Doro Toons</title>`, formulaire `#hcForm` et challenge SHA-256 `solve("...", 17, ...)`. Le port de la PR #727 résolvait ce proof-of-work pour franchir le contrôle : PR **fermée sans merge**, aucun `.ts` commité. Gate local : timeout 15 s sur `/__human` (28,9 s mesurées)

**Condition de revivification** : Le site sert /browse et /series/<slug> sans proof-of-work ni human check, donc sans contournement anti-bot

## Historique des detections

### Ligne 856

- Date de contexte : `2026-11-26`
- Issue de contexte : `#726`
- Cellules brutes : `["`en/dorotoons`", "`dorotoons.com`", "BLOCKED", "`GET /` et `GET /browse?sort=popular` → **302** vers `/__human?next=...`, corps vide, `server: cloudflare` ; `/__human?next=%2Fbrowse%3Fsort%3Dpopular` → **200**, **37 258 o**, `<title>Checking your browser — Doro Toons</title>`, formulaire `#hcForm` et challenge SHA-256 `solve(\"...\", 17, ...)`. Le port de la PR #727 résolvait ce proof-of-work pour franchir le contrôle : PR **fermée sans merge**, aucun `.ts` commité. Gate local : timeout 15 s sur `/__human` (28,9 s mesurées)", "Le site sert `/browse` et `/series/<slug>` sans proof-of-work ni `human check`, donc sans contournement anti-bot"]`
