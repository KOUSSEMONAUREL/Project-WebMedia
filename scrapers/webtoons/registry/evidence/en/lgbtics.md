# en/lgbtics

- Fichier canonique : `scrapers/webtoons/registry/sources.jsonl`
- Verdict courant : `BUILD`
- Domaine upstream : `lgbtics.com`
- Derniere revision : `2026-10-27`
- Issue : `#555`
- Archive integrale : `scrapers/webtoons/registry/history/SOURCES_NON_SCRAPPABLES-2026-12-29.md`

## Decision courante

**Resume** : Re-sonde du 2026-10-27 depuis une IP résidentielle (France) : /comic/ -> 200, 222 667 o, <title>Manga Archive - Lgbtics</title>, thème Madara (wp-content/themes/madara, 42 page-item-detail). Le runner datacenter reste bloqué (403…

**Preuve complete** : Re-sonde du **2026-10-27** depuis une IP résidentielle (France) : `/comic/` -> **200**, 222 667 o, `<title>Manga Archive - Lgbtics</title>`, thème **Madara** (`wp-content/themes/madara`, 42 `page-item-detail`). Le runner datacenter reste bloqué (`403` Cloudflare) : `LOCAL_RECHECK: residential`. Port à faire via `engine/madara.ts`

**Condition de revivification** : Construire le port .ts et le valider par le gate

## Historique des detections

### Ligne 818

- Date de contexte : `2026-10-27`
- Issue de contexte : `#555`
- Cellules brutes : `["`en/lgbtics`", "`lgbtics.com`", "BUILD", "Re-sonde du **2026-10-27** depuis une IP résidentielle (France) : `/comic/` -> **200**, 222 667 o, `<title>Manga Archive - Lgbtics</title>`, thème **Madara** (`wp-content/themes/madara`, 42 `page-item-detail`). Le runner datacenter reste bloqué (`403` Cloudflare) : `LOCAL_RECHECK: residential`. Port à faire via `engine/madara.ts`"]`
