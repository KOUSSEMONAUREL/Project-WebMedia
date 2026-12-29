# all/luscious

- Fichier canonique : `scrapers/webtoons/registry/sources.jsonl`
- Verdict courant : `RETIRE`
- Domaine upstream : `www.luscious.net`
- Derniere revision : `2026-12-18`
- Issue : `#813`
- Archive integrale : `scrapers/webtoons/registry/history/SOURCES_NON_SCRAPPABLES-2026-12-29.md`

## Decision courante

**Resume** : POST https://www.luscious.net/graphql/nobatch/ avec AlbumList → 200, JSON album.list (has_next_page: true, 28 albums page 1) ; AlbumGet sur /albums/s-tier-hentai-pictures_428214/ → 200, 1000 images listées. Axios par défaut reçoit encore…

**Preuve complete** : Revu le **2026-12-18** (issue #813), en IPv4 (`curl -4`, UA Chrome, sans tunnel) : `POST https://www.luscious.net/graphql/nobatch/` avec `AlbumList` → **200**, JSON `album.list` (`has_next_page: true`, **28** albums page 1) ; `AlbumGet` sur `/albums/s-tier-hentai-pictures_428214/` → **200**, **1000** images listées. Axios par défaut reçoit encore un challenge Cloudflare (`403`, `cf-mitigated: challenge`), mais `fetch` Node avec UA Chrome et en-têtes `Origin`/`Referer` passe ; gate live OK (popular 28, latest/search 30, 1 chapitre, 995 pages). Ancienne preuve : reset TLS. `LIVE_UNVERIFIED: transport` levé

**Condition de revivification** : n/a — source rouverte, port .ts livré le 2026-12-18

## Historique des detections

### Ligne 914

- Date de contexte : `2026-12-16`
- Issue de contexte : `#795`
- Cellules brutes : `["`all/luscious`", "`www.luscious.net`", "RETIRÉ", "Revu le **2026-12-18** (issue #813), en IPv4 (`curl -4`, UA Chrome, sans tunnel) : `POST https://www.luscious.net/graphql/nobatch/` avec `AlbumList` → **200**, JSON `album.list` (`has_next_page: true`, **28** albums page 1) ; `AlbumGet` sur `/albums/s-tier-hentai-pictures_428214/` → **200**, **1000** images listées. Axios par défaut reçoit encore un challenge Cloudflare (`403`, `cf-mitigated: challenge`), mais `fetch` Node avec UA Chrome et en-têtes `Origin`/`Referer` passe ; gate live OK (popular 28, latest/search 30, 1 chapitre, 995 pages). Ancienne preuve : reset TLS. `LIVE_UNVERIFIED: transport` levé", "n/a — source rouverte, port `.ts` livré le 2026-12-18"]`
