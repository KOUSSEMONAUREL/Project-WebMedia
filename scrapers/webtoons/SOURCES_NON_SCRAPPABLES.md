# Sources non scrappables

Memoire durable des sources upstream Keiyoushi **volontairement non portees**, avec la
preuve et la condition de revivification de chaque verdict. Le registre est une donnee
structuree, pas un journal : il tient en une ligne par source et les preuves detaillees
vivent a cote.

> **Les ports `.ts` de ces sources sont volontairement absents.** Aucun fichier mort n'est
> commite pour une source listee ici : un port qui n'a jamais rien retourne n'est pas un
> point de depart, c'est du bruit qui fait croire a un travail fait.

## Fichiers

| Fichier | Role |
|---|---|
| `scrapers/webtoons/registry/sources.jsonl` | **Source canonique.** Une ligne JSON par source, triee par `ext`. C'est le seul fichier a lire pour connaitre les verdicts. |
| `scrapers/webtoons/registry/evidence/<lang>/<ext>.md` | Preuve complete, condition de revivification et historique des detections d'une source. A lire seulement pour la source a rechecker. |
| `scrapers/webtoons/registry/history/SOURCES_NON_SCRAPPABLES-2026-12-29.md` | Archive integrale de l'ancien registre markdown (contexte, pieges, cycles passes). Lecture ponctuelle, jamais modifiee par un agent. |

## Schema JSONL

Une ligne de `sources.jsonl` est un objet JSON compact :

| Champ | Obligatoire | Description |
|---|---|---|
| `ext` | oui | Extension upstream `<lang>/<nom>` (ex. `en/crunchyrollmanga`). Cle unique. |
| `baseUrl` | oui | Domaine ou URL upstream de reference (le premier domaine si l'upstream en declare plusieurs). |
| `verdict` | oui | `IGNORE`, `UNKNOWN`, `BLOCKED`, `BUILD` ou `RETIRE`. |
| `summary` | oui | Preuve courte (une phrase) ; la version complete est dans la fiche evidence. |
| `revival` | oui | Condition explicite pour reconsiderer la source ; `n/a` seul seulement pour `RETIRE` (un `n/a, <raison>` explique une propriete permanente). |
| `evidence` | oui | Chemin depot de la fiche evidence, `scrapers/webtoons/registry/evidence/<lang>/<nom>.md`. |
| `updated` | non | Derniere date de verification `YYYY-MM-DD`. |
| `issue` | non | Numero d'issue du cycle de verification. |

Exemple de ligne (sans saut de ligne) :

```json
{"ext":"en/example","baseUrl":"example.com","verdict":"IGNORE","summary":"Catalogue 200 mais lecteur impossible sans session WebView.","revival":"Le lecteur renvoie des pages sans session WebView.","evidence":"scrapers/webtoons/registry/evidence/en/example.md","updated":"2026-12-29","issue":830}
```

## Regle de decision

Une source est `IGNORE` si, et seulement si, elle reste inutilisable **depuis la CI**
**pour une raison qui tient au site, pas a notre position reseau** : domaine mort,
domaine en vente, coquille JS/SPA sans catalogue, moteur navigateur/WebView requis pour
le catalogue ou la fiche, mur d'authentification. La preuve allee dans `evidence`.

**Ce qui ne suffit jamais, a lui seul :**

| Signal | Ce qu'il prouve reellement | Verdict correct |
|---|---|---|
| `451`, `403`, `429`, `000` isoles | Un runner en datacenter est banni ou bride ; le site peut servir ailleurs | `UNKNOWN` ou `BLOCKED` |
| TLS instable, timeout, reset | Souvent le reseau du runner, pas le site | `UNKNOWN` |
| Anti-bot sans preuve proprietaire | Idem : il faut une preuve cote site, pas seulement cote CI | `UNKNOWN` ou `BLOCKED` |

Un `451` ou un `403` ne devient jamais `IGNORE` sans une confirmation hors datacenter
(WARP ou equivalente). `BLOCKED` documente un challenge ou un anti-bot standard qui
depend de notre outillage HTTP, pas un site mort : il reste dans le registre pour ne pas
perdre la source, mais il bloque toujours la cloture de l'issue. `BUILD` marque une source
redevenue lisible dont le port reste a construire. `RETIRE` marque une source sortie du
registre (port livre ou domaine rouvert) ; l'historique est conserve pour ne pas
re-decouvrir les anciens verdicts.

La pipeline n'ingere que `rootUrl` (URL de fiche) : un WebView ou un descrambler limite
au *lecteur* ne bloque pas un port si catalogue et fiche sont lisibles en HTTP simple.
Les exceptions deja tranchees restent dans l'archive et les fiches evidence.

**Une cloture d'issue n'est honnete que si chaque `IGNORE` du cycle figure dans
`sources.jsonl`.** Un `UNKNOWN` non resolu empeche la cloture.

## Maintenance

Le registre est **modifie uniquement par les agents, et uniquement via une PR
`REGISTRY_RECHECK`** — jamais en ecriture directe sur `main`, et jamais dans la meme PR
qu'un scraper ou un moteur. Pour ajouter ou reviser une entree :

1. Lire `registry/sources.jsonl` (verdicts courants) puis, si besoin, la fiche
   `registry/evidence/<lang>/<ext>.md` de la source concernee.
2. Mettre a jour la ligne JSONL (ou l'ajouter) et la fiche evidence correspondante.
3. Ne pas modifier `registry/history/...` : c'est une archive figee.
4. Soumettre le changement avec `type: "REGISTRY_RECHECK"` et les chemins JSONL +
   evidence dans le handoff. Le gate verifie le schema, les verdicts, les sondes live
   et l'absence de melange avec du code.

Le monitor keiyoushi relit `sources.jsonl` a chaque passage (voir
`.github/prompts/keiyoushi-analysis.md`, Phase 0). `batch_test.ts` distingue
`EMPTY_DEAD` (site mort : le port est inutile) de `EMPTY` (site vivant qui ne matche plus :
le port est a corriger).
