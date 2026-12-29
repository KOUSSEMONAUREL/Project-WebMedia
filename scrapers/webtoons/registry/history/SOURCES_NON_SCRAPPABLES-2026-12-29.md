# Sources non scrappables

Registre des sources upstream Keiyoushi **volontairement non portées**, avec la preuve
qui a motivé la décision. Ce fichier est la mémoire durable des verdicts `IGNORE` — et des
`UNKNOWN`, qu'on refuse d'écrire comme des `IGNORE` : sans lui, un verdict ne vit que dans
un commentaire d'issue fermée, donc il n'est ni requêtable ni rejouable, et un domaine
racheté ne revient jamais dans le radar.

Chaque entrée est un fait vérifié, avec une **condition de revivification** explicite.
Tant que cette condition n'est pas remplie, on ne retente pas.

> **Les ports `.ts` de ces sources sont volontairement absents.** Aucun fichier mort n'est
> commité pour une source listée ici : un port qui n'a jamais rien retourné n'est pas un
> point de départ, c'est du bruit qui fait croire à un travail fait.

## Règle de décision

Une source est `IGNORE` si, et seulement si, elle reste inutilisable **depuis la CI**
**pour une raison qui tient au site, pas à notre position réseau** :

| Motif | Test qui le prouve | Exemple |
|---|---|---|
| Domaine mort | DNS NXDOMAIN, ou corps 404/410 permanent sur toutes les routes | vizshonenjump |
| Domaine abandonné / en vente | Le domaine répond, mais sert une page « for sale » ou de parking | voyceme, firescans, mangabtt |
| Interstitiel JS / SPA | HTML de 4 ko sans contenu, données rendues en JS | hdoujin |
| Moteur de navigateur requis | Lecteur WebView, descrambler JS, ou contenu chiffré côté client | japscan, mangaplaza |
| Mur d'authentification | API refuse sans token/cookie de session | hanabook, ono |

Aucun contournement infini : si le round-trip de cookie échoue une fois, `IGNORE`.

**Ce qui ne suffit jamais, à lui seul :**

| Signal | Ce qu'il prouve réellement | Verdict correct |
|---|---|---|
| `451`, `403`, `429`, `000` | Un runner en datacenter est banni ou bridé ; le site peut servir tout le reste | `UNKNOWN` |
| TLS instable, timeout, reset | Souvent le réseau du runner, pas le site | `UNKNOWN` |
| Anti-bot sans preuve propriétaire | Idem : il faut que le blocage survive à un WARP | `UNKNOWN` |

`hentailoop.com` est l'exemple de référence : son `000` venait du résolveur du
sandbox et son 403 Cloudflare de sa propre IP. Le domaine est vivant et Cloudflare,
donc `BLOCKED` — pas `IGNORE`. Le retrait est dans la section « Deux sources
retirées ».

**Un 451 ou un 403 ne devient jamais une ligne du registre sans une confirmation WARP.**
La seule chose qu'un 451 prouve, sans WARP, est que *ce runner* est banni. Voir piège n° 3.

## Registre

État vérifié les **2026-10-01** et **2026-10-02**, en IPv4 (`curl -4`), **sans WARP**.
Les cinq entrées `voyceme`, `coffeemanga`, `firescans`, `mangabtt`, `vizshonenjump`
ont été resondées le 2026-10-02 à partir de l'historique Git et sont des verdicts
positifs (« domaine mort »), pas des déductions de commit.

> ⚠️ Ce tableau a été revu après coup : la première version classait `baobua` en `IGNORE`
> sur un 451. C'était faux, et c'est exactement l'erreur que ce registre doit empêcher.
> La preuve est conservée dans la ligne, pas effacée.

| Extension | Domaine upstream | Verdict | Preuve | Condition de revivification |
|---|---|---|---|---|
| `all/hdoujin` | `hdoujin.org` | IGNORE | HTTP 200 mais **4 000 o** d'interstitiel contenant un cookie `cf-` ; l'API exige un token `clearance` obtenu via WebView | L'API répond sans token `clearance` |
| `all/voyceme` | `voyceme.com` | IGNORE | `voyceme.com` répond toujours **200** avec la page **« voyceme.com for sale \| Spaceship.com »** (17 516 o) : l'ancien domaine est en vente et ne sert plus de catalogue. L'extension upstream `en/voyceme`, distincte et pointée sur `https://www.voyce.me`, reste un port séparé à traiter | Le domaine `voyceme.com` ressert un catalogue lisible |
| `en/coffeemanga` | `coffeemanga.com` | IGNORE | `301` puis `coffeemanga.ink` qui répond **404 « Not Found »** (1 249 o) : l'ancien domaine ne redirige plus vers rien | `/` ressert un catalogue lisible |
| `en/firescans` | `firescans.com` | IGNORE | `302` puis `hugedomains.com/domain_profile.cfm?d=firescans.com` → **« FireScans.com is for sale »** (200, 54 319 o) | Le domaine est racheté et ressert un vrai catalogue |
| `en/mangabtt` | `mangabtt.com` (ex `manhwabtt.cc`) | IGNORE | HTTP 200 mais page de **parking** de 3 901 o, sans catalogue | Le domaine est racheté et ressert un vrai catalogue |
| `en/mangaplaza` | `mangaplaza.com` + `reader.mangaplaza.com` | IGNORE | Site vivant (200, 2,4 Mo) mais le lecteur impose `SpeedBinb` (déchiffrement), et l'API `sws/apis/bibGetCntntInfo.php` répond `{"result":-100,"code":"E00006"}` avec un mur login + achat de chapitre | Un lecteur gratuit et non chiffré devient accessible sans WebView |
| `fr/hanabook` | `www.hana-book.fr` + `api.hana-book.fr` | IGNORE | Site vivant (200, 79 826 o) mais l'API `api-ebook/v14/catalogue/?page=1` répond **403** `{"success":false,"message":"Access Forbidden"}` ; l'upstream exige un token de session | L'API catalogue s'ouvre sans token |
| `fr/japscan` | `www.japscan.foo` | IGNORE | Site **vivant** (200, 2 166 813 o) — l'upstream pointe déjà sur `.foo`, donc le domaine n'est pas la cause. Le lecteur exige un WebView + descrambler JS (`ReaderScripts.kt`) | Les URLs de pages du lecteur deviennent lisibles sans WebView |
| `fr/ono` | `www.ono.live` + `ws.ono.live` | RETIRÉ | Revu le **2026-12-07** (issue #779, Phase 0) : `POST https://ws.ono.live/graphql` **sans en-tête `Authorization`** → **200**, JSON `getCatalogRanking` avec **100** séries (`slug`, `title`, `contentType`) ; fiche `https://www.ono.live/webtoon/abysses` → **200**, **745 474 o**. Ancienne preuve : HTTP **202 à 0 octet** (CloudFront anti-bot), l'API GraphQL exigeait un JWT Cognito | n/a — source rouverte (candidat `NOUVEAU`/`BUILD`) |
| `en/mangabay` | `manga-bay.biz` | IGNORE | Sondé le 2026-10-04 (`curl -4`, via WARP puis `--noproxy '*'`) : `/` répond une page d'attente JS (spinner, `token mode modern`, contrôle `webdriver`/`hasCrypto`) sans catalogue ; l'upstream ne la franchit que via `runWebViewBlocking` (`DleGuardResolver.kt`, cookie `__guard_trust`). Re-sonde du 2026-10-23 : `302` vers `/_c?t=<token>&u=https%3A%2F%2Fmanga-bay.biz%2F`, cible `404` — le garde DLE persiste, verdict maintenu | Le garde DLE sert un vrai catalogue sans WebView (ou le cookie `__guard_trust` devient calculable sans navigateur) |
| `all/komga` | `https://127.0.0.1:25600` | IGNORE | Source **auto-hébergée** : `Komga.kt` (issue #429) lit `baseUrl`, identifiants et clé API depuis les préférences utilisateur (`PREF_ADDRESS`, vide par défaut) et n'est utilisable que sur le propre serveur Komga de l'utilisateur. Sonde 2026-10-08 : `https://127.0.0.1:25600` → `000`, aucun catalogue public documenté | Une instance Komga publique sans authentification exposée |
| `all/jellyfin` | `http://127.0.0.1:8096` (préférence utilisateur) | IGNORE | Source **auto-hébergée** ajoutée par l'issue #668 : `Jellyfin.kt` lit l'adresse du serveur (`PREF_ADDRESS`, vide par défaut), un nom d'utilisateur et un mot de passe depuis les préférences, puis authentifie chaque appel (`Users/AuthenticateByName`) ; `build.gradle.kts` déclare `http://127.0.0.1:8096`. Aucune instance publique n'est exposée et le lecteur s'appuie sur l'archive Android (`PageReader.kt`) | Une instance Jellyfin publique sans authentification exposée |
| `en/comix` | **candidat BUILD** — voir « Critère de portabilité » | **Retire du registre** | Le premier verdict (`IGNORE` pour `comix`, `BLOCKED` pour `aniverse`) jugeait la source sur le lecteur du site : WebView, chiffrement, signature des requetes. Or la pipeline n'ingère que `rootUrl`, l'URL de la serie. Catalogue et URL de fiche sont lisibles en HTTP simple pour les deux | n/a |
| `all/cinblue` | `cin.blue` | IGNORE | Sondé le 2026-11-08 (curl -4) : **200**, titre « Download or Watch your favorite doujin » ; les liens sont `/v/<id>` (vidéos/doujin), `/search`, `/fyp`, `/chat` : c’est un site de doujin/vidéo, **pas un catalogue manga/webtoon**, et il n’y a aucune URL de fiche de série | Un catalogue manga lisible apparaît |
| `all/cubari` | `cubari.moe` | IGNORE | Sondé le 2026-11-08 (curl -4) : **200**, page « Cubari » qui se borne à lier des lecteurs tiers (weebcentral.com, guya.moe) ; aucun formulaire de recherche ni catalogue propre. Revu le **2026-12-24** (issue #820) après l'ajout de l'extension upstream `all/cubari` : `GET /` → **200**, **24 715 o** ; `Cubari.kt` construit `getPopular`, `getLatest` et `getSearch` à partir de `runWebView` et de l'historique local `remoteStorage` (`globalHistoryHandler`), sans catalogue public | Le site expose son propre catalogue public lisible sans WebView et sans historique local |
| `en/dreammanga` | `dream-manga.com` | IGNORE | Sondé le 2026-11-08 (curl -4) : **HTTP 404** (la colonne Cloudflare du moniteur indique déjà « HTTP 404 ») ; le domaine ne sert plus de contenu | Le domaine ressert un catalogue lisible |
| `all/sankakucomplex` | `sankaku.app` | IGNORE | Sondé le 2026-11-08 (curl -4) : **000** ; re-sondé le 2026-11-10 : **200** (nginx). Sankaku-style image board, pas un catalogue manga/webtoon, donc aucune URL de fiche de série | Un catalogue manga lisible apparaît |
| `en/madokami` | `manga.madokami.al` | IGNORE | Sondé le **2026-11-12** (curl -4) : `/` et `/recent` → **401 Unauthorized** (250 o), `WWW-Authenticate: Basic`, `server: nginx` ; l'upstream `Madokami.kt` exige des identifiants utilisateur (Basic auth via préférences) et lève une `IOException` sans eux. Aucun catalogue public | Le catalogue `/recent` répond sans authentification Basic |
| `en/webtoonlib` | `webtoonlib.com` | IGNORE | Sondé le **2026-11-20** : catalogue et fiches lisibles, mais les chapitres testés (`summer-s-sweetness-2r2cj0fc` ch. `8-vwfj53`/`7-vqieea`, `the-duke-s-obsession-with-his-wife-5a64q63y` ch. `47-dbf8gw`/`46-k3tqrq`) renvoient `chapterType: SOFTSUB`, `pages: 0`, `manifest: false`, `readerAccessRequired: true` ; le lecteur exige Turnstile/accès navigateur et ne sert aucune URL d'image côté serveur | Le reader renvoie des pages sans `readerAccessRequired` ni Turnstile |
| `fr/histoiredhentai` | `hhentai.fr` | IGNORE | Sondé le **2026-11-24** : HTTP **200** mais page « Site bloqué » du ministère de l'Intérieur (`interieur.gouv.fr`) sur `hhentai.fr` et `www.hhentai.fr` ; HTTPS en échec TLS (curl 35). L'extension a été supprimée upstream le 2026-11-24 (`582615a...14e2239`, 404 sur `src/fr/histoiredhentai/build.gradle.kts`) et le port a été retiré | Le domaine ressert un catalogue lisible hors page de blocage |

### Sources vivantes derrière un challenge Cloudflare : `BLOCKED`, pas `IGNORE`

Ces quatre entrées **ne sont pas classées `IGNORE`**, et c'est le point principal de cette
section. Un `IGNORE` affirme que la source est morte ; rien ici ne le prouve. Ces sites
répondent, ils sont en ligne, et un navigateur les ouvre. Ce qui manque, c'est notre
capacité à les franchir : `axios` + `cheerio` n'exécutent ni JavaScript, ni fingerprint
TLS, et n'obtiennent jamais de `cf_clearance`.

Pourquoi `IGNORE` serait un verdict faux ici, alors que `en/mangabay` est bien `IGNORE`
plus haut : mangabay exige un `WebView` **et** un descrambler, c'est-à-dire une
architecture que ce dépôt n'a pas et n'est pas hostile à à avoir — le garde est la seule
voie, donc la source est hors d'atteinte par conception. Ici le challenge est standard et
se lève avec un simple navigateur : le registre mesure notre outillage, pas la santé des
sites. Classer ces sources en `IGNORE` les ferait disparaître de tout radar alors qu'elles
sont parfaitement portables, et donc des ports qui réussiront le jour où le dépôt gagnera
un chemin anti-bot. C'est le piège que la règle refuse : sans cette ligne, un verdict ne
vit que dans un commentaire d'issue fermée, donc il n'est ni requêtable ni rejouable.

Sondé le **2026-10-05**, en IPv4 (`curl -4`), sans WARP. Les quatre réponses sont le même
challenge, ~5,4 ko, `cf-ray` en `CDG` (Paris) pour les trois domaines distincts.

| Extension | Domaine upstream | Verdict | Preuve | Condition de revivification |
|---|---|---|---|---|
| `en/theblank` | `theblank.net` | BLOCKED | `403` + **5 446 o**, `<title>Just a moment...</title>`, en-têtes `server: cloudflare` et **`cf-mitigated: challenge`** (`cf-ray: a45ee8144da13ce1-CDG`) : challenge Cloudflare interactif, aucun catalogue dans le corps | Un `GET` sans navigateur rend un catalogue lisible (bascule en Defensive mode, ou `cf_clearance` obtenable sans JS) |
| `fr/astralmanga` | `astral-manga.fr` | RETIRÉ | Revu le **2026-12-10** (issue #786, Phase 0), en IPv4 (`curl -4`, UA Chrome, sans tunnel) : `GET /` → **200**, 372 135 o, catalogue Next.js avec liens `/manga/<uuid>` ; fiche `/manga/84152553-d710-43b3-9677-a07df2778972` → **200**, 411 754 o, titre « Juujika no Rokunin - Astral Manga ». Ancienne preuve (2026-10-05) : `403` + **5 470 o**, `Just a moment...`, `cf-mitigated: challenge` (`cf-ray: a45ee814b8cf9dae-CDG`) | n/a — port livré dans `fr/astralmanga.ts` (gate OK le 2026-12-26 : 67 chapitres, 12 pages) |
| `fr/softepsilonscan` | `epsilonsoft.to` | BLOCKED | `403` + **5 469 o**, `Just a moment...`, `cf-mitigated: challenge` (`cf-ray: a45ee8151c7a2a10-CDG`) | idem |
| `fr/epsilonscan` | `epsilonsoft.to` | BLOCKED | **Même domaine que `fr/softepsilonscan`** : les deux `build.gradle.kts` upstream pointent sur `epsilonsoft.to`, donc deux sources logiques sur une seule origine. Réponse identique à la précédente (`403`, 5 469 o) | Une seule fois la condition d'`fr/softepsilonscan` remplie, les deux sont portables : ne pas les re-sonder séparément |

Sondé le **2026-10-14** (issue #460), en IPv4 (`curl -4`), via WARP puis `--noproxy '*'` :
les trois réponses sont identiques sur les deux routes — un défi Cloudflare en face
de la racine, donc aucun catalogue ni aucune URL de fiche n'est atteignable en HTTP
simple. Le moniteur les signalait `OUI (Cloudflare)` ; la sonde le confirme.

| Extension | Domaine upstream | Verdict | Preuve | Condition de revivification |
|---|---|---|---|---|
| `en/battleinfivesecondsaftermeeting` | `www.deatte5.com` | BLOCKED | `403` + **4 546 o**, `<title>Attention Required! \| Cloudflare</title>`, identique via WARP et sans tunnel | idem |
| `en/porncomix` | `bestporncomix.com` | RETIRÉ | Revu le **2026-11-15** (issue #642) : `GET /gallery/category/hentai-manga/` → **200**, 123 316 o ; fiche `/gallery/a-516-universal-sex-education/` → **200**, 139 503 o. Ancienne preuve (2026-10-15) : `403` + **5 312 o**, `<title>Just a moment...</title>` | n/a — source rouverte (voir cycle 2026-11-15) |

Sondé le **2026-10-15** (issue #469), en IPv4 (`curl -4`), via WARP puis `--noproxy '*'` :
même situation que les trois précédentes — défi Cloudflare sur la racine **et** sur
l'API catalogue (`/cdn/v1/browse`), donc aucun catalogue ni aucune URL de fiche
n'est atteignable en HTTP simple. L'upstream ne franchit ce mur qu'avec un token
Turnstile navigateur (`getTurnstileToken`) plus un déchiffrement d'images : c'est
une propriété du site servi sans JS, pas de notre IP. Verdict `UNKNOWN`, pas `IGNORE`.

| Extension | Domaine upstream | Verdict | Preuve | Condition de revivification |
|---|---|---|---|---|
| `en/toonkotsu` | `toonkotsu.com` | RETIRÉ | Revu le **2026-12-09** (issue #784) depuis la CI, en IPv4 (`curl -4`, UA Chrome, sans tunnel) : `/browse` → **200**, 367 806 o, nombreux liens `/manga/<id>` ; `/api/browse` → **200**, JSON 24 161 o (`total` 108 143) ; fiche `/manga/w0tx7b1a1` → **200**, 996 875 o, titre « The Fragrant Flower Blooms With Dignity · Toonkotsu » ; l'ancienne fiche `/title/vz5r6i-chainsaw-man` répond toujours **200** (1 036 597 o). Ancienne preuve (2026-11-15) : fiches `/title/...` en `403` challenge Cloudflare | n/a — source rouverte (candidat `NOUVEAU`/`BUILD`, aucun `.ts` commité) |

#### Pourquoi ces trois ne sont pas portées maintenant

Un port `BaseScraper` fait `axios.get()` puis `cheerio.load()`. Face à `cf-mitigated:
challenge`, il recevrait 5,4 ko de page d'attente, `getSearch()` renverrait
`{ mangas: [], hasNextPage: false }`, et le worker classerait le job en `no_match` après 3
essais. Autrement dit : un fichier commité qui ne retourne jamais rien, et un media marqué
« absent des sources » alors qu'il existe. C'est exactement le « bruit qui fait croire à
un travail fait » que l'en-tête du registre interdit.

Trois voies, par ordre de rapport coût/résultat, quand on voudra les porter :

1. **Navigateur** — réutiliser ce que `scrapling-worker` fait déjà pour les jeux
   (`Fetcher.get` + Playwright/patchright). Ce worker est aujourd'hui games-only ; lui
   ouvrir les mangas est le prolongement le moins coûteux, et un `cf_clearance` récupéré
   via navigateur permettrait ensuite de repasser en `cheerio` pour le gros du volume.
2. **Résoudre le challenge à la main, une fois** — un `cf_clearance` est lié à l'IP et de
   TTL court : il ne tient ni en CI ni plusieurs heures. À ne tenter que pour du one-shot.
3. **Attendre un basculement du site en Defensive mode** — c'est la condition déjà
   inscrite dans le tableau, et la seule qui ne demande aucun code.

#### Ce qui a été vérifié avant d'écrire cette section

Le diagnostic ne s'est pas arrêté à « ça ne marche pas en local ». Il a été fait sur runner
GitHub, avec et sans WARP, parce que la piste « l'IP du runner est bannie » avait déjà
produit un faux verdict dans ce dépôt :

- **A/B sur le même runner** (`.github/workflows/diagnose-scraper-egress.yml`, run
  `37357165963`, supprimé depuis) : à IP WARP `104.28.201.80` et à IP nue
  `172.184.209.180`, `MangaKatana` et `MangaRead` répondent à l'identique. Le WARP ne
  débloque ni ne dégrade rien : **un 403 sans WARP ne prouve donc rien** sur ces sites.
- **Ce qui reste vrai malgré tout** : ces quatre renvoient `cf-mitigated: challenge`, qui
  est une décision Cloudflare explicite, et non une banni d'IP comparable au `1026`. La
  nuance compte : un `1026` se contourne, un `cf-mitigated: challenge` non sans navigateur.

### Deux nouvelles sources upstream bloquées par notre client HTTP (issue #568)

Sondé le **2026-10-30**, en IPv4, depuis un poste local puis via le client
`axios`/`fetch` du worker. Les deux sites sont **vivants** : le contenu existe.
Ce qui échoue, c'est notre pile HTTP, pas le site. Un `403` Cloudflare ne doit
donc pas devenir un `IGNORE` (voir la règle de décision).

| Extension | Domaine upstream | Verdict | Preuve | Condition de revivification |
|---|---|---|---|---|
| `en/nortverse` | `nortverse.com` | BLOCKED | `axios` et `fetch` → `403` + ~5,6 ko, `<title>Just a moment...</title>`, `cf-mitigated: challenge`, sur `/` **et** `/wp-json/wp/v2/comic`. Un lecteur navigateur (proxy de rendu) rend la page d'accueil et le JSON du catalogue : le site n'est pas mort, l'API est seulement protégée. Aucun `.ts` commité | Un `GET` Node/`fetch` sans navigateur rend le catalogue ou le JSON |
| `en/novelcrow` | `novelcrow.com` | BLOCKED | Même challenge côté worker (`403`, ~5,8 ko, `cf-mitigated: challenge`). En revanche `curl` avec UA Chrome obtient **200** + 374 406 o et 18 séries (`div.page-item-detail`) : le blocage repose sur l'empreinte TLS/HTTP du client Node, pas sur l'IP ni sur le site. Aucun `.ts` commité | Le catalogue se charge avec `axios`/`fetch` sans navigateur (ou le worker gagne un transport type `curl-impersonate`) |

Ces deux entrées restent hors du registre `IGNORE` : rien ne prouve qu'elles
sont mortes. Elles ne sont pas portées maintenant uniquement parce qu'un port
`BaseScraper` en `axios` renverrait le challenge au lieu du catalogue.

### `all/onisaga` : challenge Cloudflare (issue #623)

Sondé le **2026-11-11** (issue #623), en IPv4 **et** IPv6, puis avec un navigateur
Chrome. `onisaga.com`, `www.onisaga.com` et `api.onisaga.com` répondent tous
`403` + **5 434–5 649 o**, `<title>Just a moment...</title>`,
`cf-mitigated: challenge`, `server: cloudflare`. Le challenge est identique sur
les routes utiles de l'upstream : `/api/rpc/catalog/browse` en `GET` et en `POST`
JSON (`{"json":{...}}`), ainsi que `/api/age-confirmation`. Chrome reste bloqué
sur le Turnstile « Verify you are human ». Le site est vivant, mais aucun
catalogue ni JSON n'est lisible sans navigateur. Aucun `.ts` commité.

| Extension | Domaine upstream | Verdict | Preuve | Condition de revivification |
|---|---|---|---|---|
| `all/onisaga` | `onisaga.com` + `www.onisaga.com` + `api.onisaga.com` | BLOCKED | `403` + **5 434–5 649 o**, `<title>Just a moment...</title>`, **`cf-mitigated: challenge`**, `server: cloudflare`, en IPv4 et IPv6, sur `/`, `/api/rpc/catalog/browse` (`GET` et `POST` JSON) et `/api/age-confirmation` ; navigateur Chrome bloqué par le Turnstile « Verify you are human ». L'upstream `OniSaga.kt` ne franchit ce mur qu'avec un cookie d'âge et l'API protégée | Un `GET`/`POST` sans navigateur rend le catalogue ou le JSON de l'API (challenge retiré, ou `cf_clearance` obtenable sans JS) |

### `fr/aniverse` : catalogue lisible, mais aucune URL de fiche

`BLOCKED`, et pour une raison qui n'a **rien à voir avec Cloudflare** : cette source
n'est pas un mur anti-bot. Elle est dans une situation plus simple et plus
embêtante, celle d'un site dont on peut lire le catalogue sans pouvoir citer une fiche.

L'issue #419 la classe `OUI (Cloudflare)`, c'est faux et la sonde le corrige :
`/home` répond **200**, sans challenge ni `cf-mitigated`. C'est un Next.js, et son
catalogue est bien présent — 26 séries avec des objets complets (titre français, anglais,
romaji, natif, image TMDB, nombre d'épisodes, note). Toutes les données nécessaires à un
port y sont.

Ce qui manque, c'est le point d'entrée du scraper : **l'URL de la fiche**.

| Route sondée | Réponse | Contenu |
|---|---|---|
| `/home` | 200 | catalogue complet dans le payload RSC |
| `/manga` | 200 | payload **vide** (hydratation côté client) |
| `/<slug>` | **404** | aucune fiche par slug |
| `/catalogue` | **404** | — |
| `/api`, `/api/home`, `/_next/data` | **404** | aucune API |
| format d'URL dans les chunks JS | absent | rien qui ressemble à `/manga/...` ou `/watch/...` |

Le worker n'ingère qu'une URL par source (`result.rootUrl`). Sans format d'URL de fiche
connu, un port ne peut produire que des URL inventées, qui 404 à l'ingestion. On
retombait donc soit sur une liste vide — un media marque « absent des sources » alors
qu'il existe — soit sur un fichier commité qui ne fonctionne pas.

Un port qui irait chercher le payload RSC de `/home` fonctionnerait au moment présent,
et casserait à la prochaine mise à jour de Next.js : la structure des chunks fait partie
de l'implémentation interne du framework, pas de son contrat. Le registre mesure la
robustesse, pas la validité dans le temps d'un scrape.

| Extension | Domaine upstream | Verdict | Preuve | Condition de revivification |
|---|---|---|---|---|
| `fr/aniverse` | **candidat BUILD** — voir « Critère de portabilité » | **Retire du registre** | Le premier verdict (`IGNORE` pour `comix`, `BLOCKED` pour `aniverse`) jugeait la source sur le lecteur du site : WebView, chiffrement, signature des requetes. Or la pipeline n'ingère que `rootUrl`, l'URL de la serie. Catalogue et URL de fiche sont lisibles en HTTP simple pour les deux | n/a |

À noter pour le prochain passage : le domaine de l'issue est `aniverse.fr`, et la
redirection `307` de la racine pointe vers `/home`. Un agent qui sondera `/` sans suivre
la redirection verra une page quasi vide (1 seul lien, 451 ko de JS) et conclura trop vite
à un interstitiel.

### Ce que l'historique Git ne dit pas, et qu'il ne faut pas en déduire

`git log --diff-filter=D` fait apparaître **139** ports supprimés. Ce nombre est un
piège : il ne compte pas des sites morts.

- **Les 39 de #373 n'étaient pas des sites morts**, mais des *stubs* : leurs trois
  méthodes de liste ne contenaient que le littéral vide. Le commit dit lui-même
  « les 39 sites redeviennent des NOUVEAU que le pipeline peut transcrire ». Les
  inscrire ici aurait créé 39 faux `IGNORE` et enterré 39 candidats `BUILD`.
- **`96af6e5` n'est pas un nettoyage** : c'est une refonte de 80 fichiers qui
  déplace et supprime des sources en même temps. Ses suppressions sont des
  restructurations, pas des verdicts.
- `2c00c16` et `7022332` sont le même lot sous deux refs : ne pas le compter deux fois.

Conséquence : une suppression n'est un verdict que si le commit **ou une sonde**
donne une propriété du site. Les suppressions sans preuve restent des candidats
`BUILD`, et ne doivent réapparaître ici qu'après une sonde sur leur domaine.

### Contrôle des suppressions historiques : le motif du commit était souvent faux

Ces ports ont été supprimés en 2026 sur la base du motif écrit dans le commit.
Resondés le 2026-10-02 (IPv4, sans WARP), **la plupart sont alive et servent un
vrai catalogue** : les inscrire ici aurait créé autant de faux `IGNORE`.

| Domaine sondé | Motif du commit | Sonde 2026-10-02 | Verdict |
|---|---|---|---|
| `asmhentai.com` | « 404 » | 200, 30 009 o, 153 liens, catalogue complet | **vivant** |
| `hentairox.com` | « 404 » | 200, 37 877 o, 162 liens | **vivant** |
| `hentaizap.com` | « 404 » | 200, 53 162 o, 216 liens | **vivant** |
| `www.mangabats.com` | « 404 » | 200, 233 996 o, 428 liens | **vivant** |
| `imhentai.xxx` | « 404 » | **HTTP 200, 3 776 o** (le 000 venait du HTTPS/TLS) | **vivant** |
| `nhentai.xxx` | « Cloudflare » | 200, 34 484 o, 80 liens | **vivant** |
| `hentai.scanreader.net` | « Cloudflare » | 200, 321 012 o, 144 liens | **vivant** |
| `rimuscan.fr` | « Cloudflare » | 200, 798 596 o, 122 liens | **vivant** |
| `www.natomanga.com` | « Cloudflare » | 200, 245 316 o, 426 liens | **vivant** |
| `vymanga.net` | « Cloudflare » | 200 → redirige vers `everythingmoe.com/s/vyvymanga` (miroir officiel) | **vivant, sur un miroir** |
| `allmanga.to` | `AA_CRYPTO_MISSING` | 200 mais 5 516 o et 21 liens : interstitiel SPA, le contenu est rendu en JS | `BUILD` seulement avec navigateur |
| `mangaplus.shueisha.co.jp` | API protobuf | 200 mais 2 350 o : SPA, catalogue rendu en JS | `BUILD` seulement avec navigateur |
| `astral-manga.fr` | « Cloudflare » | **403 « Just a moment… »** (défi Cloudflare) | **indéterminé** — voir ci-dessous |
| `phenix-scans.co` | « Cloudflare » | **523**, 16 o : Cloudflare ne joint plus l'origin | côté serveur HS, à re-tester avant `IGNORE` |

Le lot `61a4552` s'intitulait « supprimer 5 scrapers 404 » : **4 des 5 domaines
servaient normalement** et le cinquième répondait en HTTP. Le motif « 404 » du
commit n'était pas une propriété du site, c'était l'échec de la sonde.

Le lot `227059e` (« supprimer 5 scrapers Cloudflare ») supprime `nhentai.xxx`,
`hentaiscanreader` et `rimuscan` alors que ces trois là répondent en 200 avec un
catalogue complet. Le même commit introduit WARP dans le workflow : **la sonde WARP
qui justifierait ces suppressions n'a jamais été écrite dans le message**, et sans
elle un 403 de runner ne prouve rien.

Restent à trancher, et **ceci n'est pas du ressort d'un registre** :

- `astral-manga.fr` : résolu le **2026-12-10** (issue #786, Phase 0) : `GET /` →
  **200**, 372 135 o, catalogue Next.js avec liens `/manga/<uuid>` ; fiche
  `/manga/84152553-d710-43b3-9677-a07df2778972` → **200**, titre « Juujika no
  Rokunin - Astral Manga ». Voir la ligne `fr/astralmanga` du tableau BLOCKED.
- `phenix-scans.co` : un 523 est un côté serveur cassé, ce qui est réversible.
  Un seul point de mesure ne suffit pas pour `IGNORE`.
- `warforrayuba` : sa `baseUrl` historique pointait vers une page GitHub
  (`xrabohrok.github.io/WarMap`), pas vers le site. Le commit a supprimé le port
  pour « album imgur disparu », sans preuve que le site lui-même ait disparu.

### Deux sources retirées du registre après vérification directe

Elles figuraient ici, aucune des deux n'y avait sa place. La preuve est conservée
parce que ce sont les deux diagnostics les plus trompeurs qu'on ait faits.

**`all/baobua` (`baobua.net`) — retirée : le site est `BUILD`, pas mort.** Son 451/1026
était transitoire. Les quatre endpoints du Kotlin répondent aujourd'hui en `-4`, sans WARP :

| Endpoint upstream | Sonde | Résultat |
|---|---|---|
| `getPopularManga` → `/?page=N` | `?page=1` puis `?page=2` | 200, 76 471 o / 70 160 o ; 24 fiches `/spot/…` par page, **0 en commun** entre les deux pages ; `.thcovering-video` et `a.denomination` présents (28) |
| `getSearchMangaList` → `/search?q=…&page=…` | `q=bikini` | 200, 72 211 o, **différent** de l'index ; le site accepte vraiment la recherche |
| `fetchMangaUpdate` → `/spot/<slug>.html` | 1 fiche | 200 ; `div.contentme` présent, `IMAGE_SELECTOR` = 11 images, `"datePublished":"2026-10-01"` → site activement mis à jour |
| `getPageList` | image normalisée hors `i*.wp.com` | 200, `image/jpeg`, 69 099 o |

Porté dans #388 : c'est un site de **galeries**, pas un manga chapitré — un seul
chapitre, les pages étant paginées par offsets cumulés suivant le lien `Next`. Le port
est donc un `BUILD` avec un chapitre unique, et le titre vient de `og:title` (`h2`
vise un slot publicitaire). À noter pour la relecture : le `451` initial était bien
transitoire, quatre galeries sont revenues en `206` sans WARP.

**`all/hentailoop` (`hentailoop.com`) — retirée : `BLOCKED`, donc verdict inconnu.**
Ni morte ni portsable depuis ici. La séquence mesurée :

| Sonde | Résultat |
|---|---|
| Résolution système (`getent`) | `::1` — loopback, sans entrée dans `/etc/hosts` |
| Résolveurs publics (1.1.1.1, 8.8.8.8) | `188.114.96.3`, `188.114.97.3`, `2a06:98c1:3120::3` (Cloudflare) |
| `--resolve` vers l'IP réelle, `-4` | **403**, 4 549 o, titre `Attention Required! \| Cloudflare` |

Le domaine existe et pointe sur Cloudflare : le `000` venait du résolveur du sandbox, et
le `403` est un bannissement de ce runner. Aucun manga n'est lisible depuis cette IP, mais
c'est une propriété de **notre position réseau**, pas du site — un `IGNORE` serait donc
faux au sens de ce registre. Elle reste candidate `BUILD` dès qu'une route lisible existe
(WARP), et ne doit réapparaître ici que sur une preuve propriété au site.

**Suivi 2026-10-03 :** la route lisible existe désormais — `https://hentailoop.com`
répond 200 (86 505 o, vrai catalogue) à la fois via WARP et en `--noproxy '*'`. Le
catalogue, la recherche AJAX (`nativeSearch`), la fiche, la page `/read/` et la sonde
`addview` ont été transcrits dans `definitions/webtoons/all/hentailoop.ts` (verdict
`BUILD`, issue #391). `hentailoop` n'a plus sa place dans la catégorie « bloqué ».

**`all/niadd` (`<sub>.niadd.com`) — retirée le 2026-10-03 : condition de revivification
levée.** Les huit sous-domaines répondent 200 avec un vrai catalogue (~77–86 ko), et
`https://www.niadd.com/list/Hot-Manga.html` renvoie 200, 289 713 o avec un vrai HTML de
liste. La ligne `IGNORE` est supprimée du tableau ; la source redevient candidate
`NOUVEAU`/`BUILD`.

## Resonde non-datacenter du 2026-10-04 : `en/comix` et `en/xomanga`

Ces deux sources étaient `UNKNOWN` parce que le runner de CI est une IP datacenter et
que les deux domaines renvoyaient un `403` Cloudflare. La règle du registre refuse
toujours d'écrire un `IGNORE` sur cette seule preuve : il fallait une contre-sonde hors
datacenter. Elle a été faite depuis une IP résidentielle, ce qui change la donne.

**Position réseau de la sonde.** `92.128.4.120` en IPv4 et
`2a01:cb05:9323:4000:…` en IPv6, toutes deux `AS3215 Orange S.A.` (FAI résidentiel
français), donc effectivement une position non-datacenter. Témoin sur la même machine :
`https://example.com` répond `200`, le réseau n'est donc pas en cause.

**`en/comix` (`comix.to`) — `IGNORE` : challenge JavaScript sur toutes les routes.**

| Route | HTTP | Corps | Titre |
|---|---|---|---|
| `/` | 403 | 5 591 o | `Just a moment...` |
| `/api` | 403 | 5 344 o | `Just a moment...` |
| `/api/manga/list` | 403 | 5 611 o | `Just a moment...` |
| `/api/v1/manga` | 403 | 5 605 o | `Just a moment...` |
| `/index.json` | 403 | 5 599 o | `Just a moment...` |
| `/robots.txt` | 403 | 5 599 o | `Just a moment...` |

Résultat identique en IPv4 forcée et en IPv6. Le mur ne dépend donc pas de notre
position réseau : c'est un challenge Cloudflare servi à tout client qui n'exécute pas de
JavaScript, et il ne laisse passer aucune voie JSON. L'upstream le confirme en
utilisant `runWebView` pour la navigation, ce que notre moteur Cheerio ne peut pas faire.
Rentre donc dans « Moteur de navigateur requis », comme `japscan` et `mangaplaza`.

Condition de revivification : une route servant du contenu ou du JSON **sans** challenge
Cloudflare.

**`en/xomanga` (`xomanga.com`) — `BLOCKED`, donc verdict inconnu : le site est
excellent, c'est notre position réseau qui bloque.**

| Route | HTTP | Corps | Constat |
|---|---|---|---|
| `/` | 200 | 159 885 o | `XOmanga — Read Manga Online`, vrai catalogue |
| `/api/manga/list` | 200 | 9 170 o | JSON réel : `{"manga":[{"id":"b53b972d-…","slug":"shu-san-wa-furimukanai",…}]}` |
| `/index.json` | 404 | 33 204 o | le chemin utilisé par l'upstream n'existe plus, l'API a été déplacée |

Le site est donc transposable tel quel : l'upstream ne fait que du JSON, et l'API répond
sans challenge ni authentification. Ce qui l'a fait passer pour morte en CI est
exclusivement le `403` Cloudflare appliqué aux plages GitHub Actions, WARP compris.

À ne pas confondre avec un `IGNORE` : le registre classe `BLOCKED` une source vivante
que seule notre position réseau empêche de lire (cf. `hentailoop` avant sa
resonde). Elle redevient candidate `BUILD` le jour où le egress du scraping webtoon
n'est plus une IP datacenter, pas le jour où le site change.

Condition de revivification : un egress non-datacenter pour le scraping webtoon, ou une
levée du blocage Cloudflare sur les plages GitHub Actions.


## Critere de portabilité : ce qu'on ingère n'est pas ce qu'on lit

Cette section remplace deux verdicts antérieurs, tous deux faux, et pour la même
raison : on avait juge la source sur ce que le *lecteur* du site sait faire, au lieu
de regarder ce que la *pipeline* ingère.

**Ce que la pipeline ingère.** Pour `type === 'webtoon'`, le worker envoie une seule
URL par source : `result.rootUrl` (`scrapers/webtoons/src/worker.ts:84`), c'est-a-dire
**l'URL de la serie**. Le backend la stocke telle quelle dans `liens.url` et l'utilisateur
est redirige dessus. Les images des chapitres ne sont jamais utilisées dans ce chemin.
Verifie en base : 285 jobs `webtoon` reussis, **0 job `comic`** -- le chemin qui ingère
un lien par chapitre n'est pas utilise.

**Le critère, donc : une source est portable si elle livre un catalogue lisible et une
URL de fiche lisible, en HTTP simple.** Un WebView, une API signée, un descramblage
d'images ou un defi Cloudflare sur les *pages* ne bloquent rien, tant que ces deux la
sont accessibles.

Ce critère a ete applique à la baisse sur `comix`, `aniverse` et `cartoonporn`, qui avaient
ete écartées pour des raisons qui ne concernaient que les pages.

### `en/comix` (`comix.to`) — candidat `BUILD`

Le premier verdict le classait `IGNORE` en s'appuyant sur un `Cipher` upstream
(`Comix.kt` : WebView, sboxes, signature des requetes). **Ce raisonnement est hors sujet
ici** : tout cela ne sert qu'a lire les images des chapitres.

Ce qui compte, et qui est vérifié :

| Besoin | Etat |
|---|---|
| catalogue | `script#initial-data` dans le HTML, 270 entrées `/title/…`, 130 slugs distincts |
| URL de fiche | `https://comix.to/title/<slug>` -> **200**, 30 ko, titre + synopsis + genres |
| couvertures | JPEG directs sur `static.comix.to`, **vérifié** (200, 37 ko, 280x420) |

Ce qui manque est reel mais sans effet ici : les pages de chapitre ne sont pas dans le
HTML (`/title/<slug>/<id>-chapter-N` -> 200 avec 3,7 ko de metadonnées et zero image) et
passent par une requete signée. Consequence pour un futur pipeline `comic` : le port
devrait etre marque `comic-unsupported`, pas `webtoon-unsupported`.

### `fr/aniverse` (`aniverse.fr`) — candidat `BUILD`

Verdict refait apres une première erreur de ma part : j'avais conclu non portable en
cherchant le format d'URL dans `/home` et dans les premiers chunks JS, sans trouver de
motif. Le format existe, il était dans le chunk 24 : `/manga/<slug>`.

| Besoin | Etat |
|---|---|
| catalogue | `/manga` -> **200**, 571 ko, **41 slugs** dans le payload RSC |
| URL de fiche | `https://aniverse.fr/manga/blue-lock` -> **200**, titre « Blue Lock Scan VF – Aniverse FR », genres et episodes presents |

Preuve du premier verdict faux : sur `/home` le payload contient 28 slugs mais aucun lien
de fiche ; sur `/manga` il contient a la fois les slugs et les routes `/manga/<slug>`. La
lecon est qu'il faut balayer **tous** les chunks JS : les routes sont formées par une
concatenation (`"/" + segment`) que le HTML seul ne montre pas.

### `en/cartoonporn` (`cartoonporn.to`) — candidat `BUILD`

| Besoin | Etat |
|---|---|
| catalogue | `/porncomic/` -> **200**, 71 ko de texte, **90 liens** `/porncomic/<slug>` |
| URL de fiche | `/porncomic/<slug>/` -> **200**, titre « All in the Name of Eros... », 6 570 car |

`/wp-json` repond **401**, donc l'API WordPress est verrouillée : le port doit passer par
le HTML. La racine `/` ne sert que 7 liens de navigation, c'est `/porncomic/` qui porte le
catalogue.

### `fr/scanmanga` (`m.scan-manga.com`) — lecteur protégé Cloudflare (mise à jour 12/12/2026)

`m.scan-manga.com` fait une `302` vers `www.scan-manga.com`. Le TOP
(`/TOP-Manga-Webtoon-47.html`) et la page d'accueil passent avec `fetch` (undici) et
donnent 100 séries ; les fiches série exposent leurs chapitres en HTML. En revanche le
lecteur `/lecture-en-ligne/...` renvoie un Cloudflare Managed Challenge interactif
(`cf_chl_opt` / HTTP 403), et Axios est bloqué par le filtrage TLS même sur le TOP.
Upstream Keiyoushi utilise une WebView + déchiffrement Kotlin `LelCall` pour les pages.
Le scraper reste donc catalogue/fiches seulement, sans chapitres ni pages. Condition de
revivification : désactivation du challenge Cloudflare ou solveur headless côté scraper.

### `en/kitsunedawn` (`kitsunedawn.com`) — candidat `BUILD`, avec une reserve

| Besoin | Etat |
|---|---|
| catalogue | `/latest` -> **200**, **95 liens** `/read/<uuid>` |
| URL de fiche | `/read/<uuid>` -> **200**, titre « My Beautiful Childhood Friend... » |

La racine affiche « No series found » alors que `/latest` en sert 95 : un port qui vise `/`
paraîtra vide alors que le site est plein. `/read/<uuid>` est bien la fiche d'une serie
(son titre mentionne « Share Chapter 5 »), et non un chapitre isolé.

### `en/templescan` (`templetoons.com`) : BLOCKED, le site a mis un challenge

Verdict du **2026-10-11**, de nature un peu différente des quatre Cloudflare du cycle du
2026-10-06 : ceux-là répondaient `403`, celui-ci répond `307` et **redirige vers une page de
défi**.

Sonde : `https://templetoons.com` -> `307` vers `/challenge?redirect=%2F`, puis `200` avec
**14 771 o** et un marqueur de challenge dans le corps. Aucun catalogue n'est rendu.

Conséquence pour le port : `getPopular` échoue désormais sur ce qui était un site
fonctionnel. C'est une **régression**, pas une source neuve — et l'issue #443 la liste
comme `CRITIQUE` parce que l'upstream a ajouté un `ChallengeInterceptor.kt`, ce qui
confirme que le site a changé de comportement et que l'extension officielle a suivi.

Selon le critère de portabilité ci-dessus, le défi ne bloquerait rien **sur les pages** —
or il est sur la racine, donc le catalogue lui-même est hors d'atteignable et aucun
`rootUrl` ne peut être produit. Même situation que les quatre Cloudflare, donc même
verdict.

| Extension | Domaine upstream | Verdict | Preuve | Condition de revivification |
|---|---|---|---|---|
| `en/templescan` | `templetoons.com` | BLOCKED | `307` -> `/challenge?redirect=%2F`, puis `200` / **14 771 o** avec marqueur de challenge ; aucun catalogue rendu | La racine rend un catalogue lisible en HTTP simple (défi retiré, ou passage en Defensive mode) |

### `all/sirenscans` (`sirenscans.org`) : candidat `BUILD`

Verdict du **2026-10-12**, suite au cycle du 12/10. Cette source est **`NOUVEAU`
upstream** et ne figurait pas encore au registre, mais l'unique signal disponible était
la colonne « Cloudflare » du moniteur. Ce signal est **faux dans les deux sens** : voir le
piege 6 ci-dessous.

Sondes en HTTP simple (UA navigateur, `-L`), catalogue puis fiche :

| Source | Catalogue | Fiche | Verdict |
|---|---|---|---|
| `all/sirenscans` | `https://sirenscans.org/recently-updated` → **200**, 250 732 o, **78 series** en liens relatifs | 57 liens de lecture sur la home | candidat `BUILD` |

`sirenscans` sert du HTML statique, sans framework detectable.

Le second candidat de cette sonde, `en/toonz`, a ete **rejuge `BLOCKED` au cycle du
2026-10-23** (defi Cloudflare sur le catalogue, voir la section suivante).

Ce qui manque encore pour un port, et qui sera le travail du cycle suivant : la liste
paginee (`hasNextPage`), les chapitres et les images n'ont pas ete verifies. C'est un
candidat, pas un port.

### `all/comicklive` et `all/dbnewhope` : a re-sonder

| Source | Sonde | Lecture |
|---|---|---|
| `all/comicklive` | `https://comick.live` → **200**, 89 878 o, titre `ComicK - Comick.io` | Rend un titre et une page de 89 ko, mais **0 lien manga** et `/comics` → **404**. La racine sert une coquille ; le catalogue n'est pas localise. |
| `all/dbnewhope` | `https://dbnewhope.com` → **200**, 16 569 o, titre `DB New Hope - Free Fan Manga` | `/comics` → **404** avec 196 o. Catalogue non localise. |

Ni l'un ni l'autre n'est `BLOCKED` : ni le moniteur ni une sonde unique ne permettent de
conclure. Les deux restent **inconnus** et doivent etre re-sondes a la prochaine
occasione, en cherchant le vrai chemin de catalogue plutot qu'en supposant `/comics`.

### `en/templescan` : le `BLOCKED` tient, et l'observation le confirme

Le cycle du 12/10 signale une modification critique de `TempleScan.kt` (+2 lignes :
« Cloudflare blocks requests that send Origin »). C'est une piste serieuse, et elle a ete
testee au lieu d'etre reprise telle quelle.

Test du retrait de l'en-tete `Origin` (le fix upstream) : **aucun changement**, la reponse
reste la page de defi de 14 771 o. Fiche `/comic/<slug>` : **200 mais 14 771 o exactement**,
soit la taille de la page de defi — donc elle aussi bloquee.

Contre-test avec un vrai navigateur (profil vierge, `chrome-clean`) : le `challenge-platform`
repond **200** et le site charge avec **53 images** et **82 fiches `/comic/<slug>`**. Donc le
defi est surmontable par un navigateur execute du JavaScript, et par rien d'autre.

C'est exactement la definition de `BLOCKED` dans ce fichier : le site est vivant et le
navigateur y entre, mais le catalogue et la fiche ne sont pas atteignables en HTTP simple,
donc aucun `rootUrl` ne peut etre produit par notre pipeline. Le correctif de 2 lignes
d'upstream ne change rien a ce constat pour nous.

### `all/komga` : `http://127.0.0.1:25600`, hors perimetre

Le moniteur le liste comme `NOUVEAU`, mais l'URL upstream est un **serveur local**. Ce n'est
pas un site web : c'est un serveur de bibliotheque que l'utilisateur fait tourner chez lui.
Aucun port n'a de sens ici, et aucune sonde depuis l'Internet ne peut dire quoi que ce soit.
Deja au registre.

### Les 3 autres `CRITIQUE` : aucun rapport avec la portabilite

`all/kodokustudio`, `all/novelcool` et `en/comix` sont des **refactorisations internes
upstream** (changement de classe de base, nouvelle methode `getMangaByUrl`, reecriture du
chiffrement). Aucun ne modifie ce qu'un `webtoon` ingere :

- `en/comix` : le port existe deja (#446) et n'ingere que `rootUrl`. La suppression de
  `Cipher.kt` concerne l'API de recherche signee du lecteur, pas le catalogue.
- `all/novelcool` : le nouveau `getMangaByUrl` verifie `url.host` et lit `pathSegments`.
  C'est une source **novel**, pas un port `webtoon` de ce registre.
- `all/kodokustudio` : passage de `Madara()` a `KeiSource()`. Pas d'impact catalogue.

### `en/coffeemangaunoriginal` (`coffeemanga.net`) : candidat `BUILD`

Le nom upstream est `coffeemangaunoriginal`, mais le domaine qui repond est
`coffeemanga.net`. A ne pas confondre avec l'entree historique `en/coffeemanga`
(voir plus haut), qui porte sur `coffeemanga.com` : ce domaine fait `301` vers
`coffeemanga.moe`, lequel ne rend **rien** en HTTP simple (114 o). Ce sont deux
sites distincts, et l'ancien verdict `IGNORE` ne s'applique qu'a `.com`/`.moe`.

Sonde du **2026-10-16**, en HTTP simple (UA navigateur, `-L`). WordPress classique,
pas de SPA : le catalogue et les fiches sont dans le HTML servi.

| | Resultat |
|---|---|
| catalogue | `/manga/?m_orderby=latest` -> **200**, 79 liens de serie distincts |
| fiche | `/manga/dungeon-crawler-carl/` -> **200**, titre `Dungeon Crawler Carl`, 3 liens de chapitre |
| tri | `m_orderby` accepte `latest`, `views`, `new-manga`, `alphabet`, `rating` |

Candidat `BUILD`, pas port : il reste a confirmer le nombre de pages du catalogue et
la lecture des chapitres.

**Mis a jour le 2026-10-26** : le site `coffeemanga.net` n'est plus le WordPress decrit
ci-dessus, mais une application Inertia (`<script data-page="app" type="application/json">`).
L'ancien domaine `coffeemangaunoriginal.com` est en `NXDOMAIN`. Le port
`en/coffeemangaunoriginal.ts` (PR #552) lit les props `Catalog/Home`, `Catalog/Series`,
`Catalog/Search` et `Reader/Chapter` ; gate live PASS sur le nouveau domaine.

### `all/mangamillion` (`mangamillion.shueisha.co.jp`) : pas un port simple

La sonde HTTP simple renvoie 200 et 88 ko, mais le HTML ne contient que **2 liens
internes** : le site est entierement rendu cote client.

Le trafic reel montre `api.mangamillion.shueisha.co.jp` avec deux obstacles :

1. **`content-type: application/protobuf`** — les reponses sont du Protocol
   Buffers, pas du JSON. Il faudrait un decodage protobuf.
2. **`access-token` obligatoire** — l'API `/api/home` repond **422** sans le
   jeton, et le jeton est fourni par un appel de session (`/api/register`).

Ce n'est donc pas un port `webtoon` de notre type : la racine n'est pas lisible et
l'API n'est ni en JSON ni accessible sans jeton. Le reconstruire demanderait de
lire le format protobuf et de reproduire la session — un travail sans rapport avec
un port de site, et fragile a chaque changement d'API.

### `en/readcomicsonline` (`readcomicsonline.ru`) : `BLOCKED`

`/` repond **403** en 5 548 o. Verdict `BLOCKED` : le catalogue n'est pas
atteignable en HTTP simple, donc aucun `rootUrl` n'est produit.

### Rappel sur les 2 ports repris ce cycle

`omegascans` et `philiascans` avaient ete livres puis refuses a juste titre : ils
scrapaient le HTML et **fabriquaient les titres a partir des slugs**. Re-portes
contre leur API JSON (`api.omegascans.org/query` et `philiascans.org/api/manga`),
les titres sont desormais les vrais, la pagination suit `last_page`/`totalPages`, et
la recherche repond sur des titres reels.

### Ce qui reste reellement bloqué

Les trois autres sources du cycle du 2026-10-06 (`theblank`, `epsilonscan`,
`softepsilonscan`) restent `BLOCKED`, et cette fois pour la bonne raison : leur
*catalogue* lui-même est derrière le challenge. Sonde du 2026-10-09 sur la racine des
trois domaines distincts : `403`, ~5,4 ko, `<title>Just a moment...</title>`,
`cf-mitigated: challenge`. Aucun `rootUrl` n'est atteignable, donc aucune URL de fiche
non plus. C'est le seul cas ou le désobfuscateur du lecteur est un vrai bloqué.

## Resonde du 2026-10-07 : `fr/xomanga` revivifie, `en/comix` a ete corrige

Sonde IPv4 (`curl -4`) le 2026-10-07. La première version de cette section concluait que les
deux domaines n'etaient plus bloques, sur le raisonnement « HTTP 200 donc le blocage est
leve ». `xomanga` : confirme, et meme au-dela, puisque le catalogue est lisible depuis la CI
(voir la section du 2026-10-09). `comix` : le raisonnement etait bon, la conclusion non —
voir le critère de portabilite plus haut.

### `en/kaliscancom` : supprimé upstream, domaine introuvable — port retiré

Issue #460 (`:wastebasket: SUPPRIME`). Sondé le **2026-10-14**, en IPv4 (`curl -4`),
via WARP puis `--noproxy '*'` : les **quatre miroirs** de l'extension —
`kaliscan.com`, `kaliscan.me`, `kaliscan.io`, `mgjinx.com` — sont tous en
**NXDOMAIN** sur les deux routes. Aucune occurrence de `REMOVE` n'exige pas
mieux : un domaine qui ne résout plus, sur WARP et sans tunnel, est mort en tant
que site. Le port `definitions/webtoons/en/kaliscancom.ts` a été retiré de
l'arbre de travail ; la suppression sera committée via la PR du `REGISTRY_RECHECK`
ci-dessous, comme n'importe quel autre verdict.

| Extension | Domaine upstream | Verdict | Preuve | Condition de revivification |
|---|---|---|---|---|
| `en/kaliscancom` | `kaliscan.com` + `kaliscan.me` + `kaliscan.io` + `mgjinx.com` | RETIRÉ | `NXDOMAIN` sur les quatre miroirs, via WARP et `--noproxy '*'` (2026-10-14) | Un miroir redevient résolvable et ressert un catalogue lisible |

## Six pièges de diagnostic à connaître

Ces six cas ont déjà produit un verdict faux. Ils sont notés pour que la relecture ne
refasse pas l'erreur.

1. **`curl` sans `-4` ment.** Plusieurs domaines ci-dessus n'ont pas de route IPv6 et
   répondent `000` par défaut, alors qu'ils répondent 200 en IPv4. Toujours sonder en `-4`
   avant de conclure « mort ».
2. **L'upstream n'est pas toujours à jour sur son propre domaine.** Les `baseUrl` réels
   sont dans `src/<lang>/<ext>/build.gradle.kts`, pas dans le `.kt` principal. `japscan`
   est `www.japscan.foo` (et non `.com`), `baobua` est `baobua.net` (et non `.com`).
   Sonder le mauvais domaine fait conclure à tort que le site est mort.
3. **`error code: 1026` est un bannissement d'ASN, pas une mort de site.** Cloudflare le
   renvoie aux runners en datacenter. Preuve : `baobua.net` (172.67.206.118) et
   `kiutaku.com` (172.67.216.228) renvoient **le même** 451 / 17 octets / 1026, alors que
   `kiutaku` est un site vivant déjà porté dans ce dépôt. Un 451 ne prouve donc **rien** sur
   l'état du site tant qu'il n'a pas été revalidé via WARP. C'est la règle la plus coûteuse
   à réapprendre, d'où sa place ici.
4. **Un `200` avec un bon titre peut être une page vide — mais il ne prouve pas non plus
   que le site est mort.** `comix.to` répond `200`, pèse 400 ko et s'intitule
   « Comix - Read Comics online for free », alors que sa racine ne rend que 35 caractères
   de texte visible : le catalogue est monté en JavaScript et ne se trouve que dans
   `script#initial-data`. Deux erreurs symétriques à éviter donc : conclure « mort » parce
   que le HTML est vide, et conclure « vide » parce que le HTML est vide — ici les données
   sont toutes là, il faut juste lire le bon endroit. Corollaire du même genre : l'absence
   de marqueur de challenge ne prouve pas l'absence de blocage, car
   `/cdn-cgi/challenge-platform/scripts/jsd/main.js` (Cloudflare Bot Management) est
   injecté sur tout site derrière Cloudflare et n'a rien à voir avec un défi.
5. **Juger une source sur le lecteur du site plutôt que sur ce qu'on ingère.** C'est
   l'erreur qui a fait classer `comix` et `aniverse` non portables : on a regardé ce que le
   lecteur sait faire (WebView, chiffrement, signature) alors que la pipeline n'ingère que
   l'URL de la série. Voir « Critère de portabilité » plus haut.

Corollaire : un `ETIMEDOUT` vers une IP Cloudflare, ou un `ECONNRESET` en rafale sur
plusieurs sites, vient généralement du runner lui-même (réseau restreint, ou throttling
Cloudflare déclenché par le volume du `batch_test`). Ce n'est pas un signal de site mort,
et `batch_test` ne doit pas s'en servir pour conclure quoi que ce soit.

6. **`challenge-platform` n'est pas la preuve d'un blocage.** Cloudflare injecte ce
   script sur **toutes** les pages de ses sites, y compris celles qui rendent leur contenu
   normalement. Le chercher dans le HTML donne un faux positif quasi systematique : au
   cycle du 12/10, `lunatoons` (113 liens) et `onemanga.info` (14 liens) sortaient « défi »
   alors qu'ils servent un catalogue complet.

   Le seul test qui ne ment pas, c'est de comparer avec la taille exacte de la page de
   défi : `templetoons` renvoie **14 771 o** à la fois sur `/` et sur une fiche `/comic/…`,
   donc aucune des deux n'est lisible. Un vrai contenu a une taille et des liens
   différents. De même, une réponse `403` isolée sur un site qui répond `200` ailleurs ne
   prouve rien.

   Corollaire : un vrai navigateur peut traverser un défi que HTTP simple ne peut pas
   franchir. C'est précisément ce qui distingue « le site est vivant » de « le catalogue
   est atteignable », et c'est le second qui compte pour un port.

Sondé le **2026-10-18** (issue #486), en IPv4 (`curl -4`), via WARP puis `--noproxy '*'` :
défi Cloudflare `cf-mitigated: challenge` identique sur les deux routes — aucun catalogue
n'est atteignable en HTTP simple, et l'anti-bot survit à une transcription fidèle de
l'intercepteur upstream. Verdict `UNKNOWN` (pas `IGNORE`) : un blocage sur les deux routes
ne distingue pas un site mort d'une IP de runner bannie.

| Extension | Domaine upstream | Verdict | Preuve | Condition de revivification |
|---|---|---|---|---|
| `en/allporncomic` | `allporncomic.com` | RETIRÉ | Revu le **2026-11-15** (issue #642) : catalogue `/series/` → **200**, 228 009 o ; fiches `/series/ben-10e/` → **200**, 610 987 o et `/series/spider-man/` → **200**, 252 816 o. Ancienne preuve (2026-10-18) : `403` + **5 311 o**, challenge Cloudflare | n/a — source rouverte (voir cycle 2026-11-15) |
| `en/hypercomic` | `play.hypercomic.io` | IGNORE | Revu le **2026-11-15** (issue #642) : `POST /Webtoon/searchlist` rend **18** mangas et les fiches sont lisibles, mais **10** mangas × **3** chapitres non verrouillés renvoient **0** page image (`/Webtoon/episodeview/...` charge le lecteur après authentification). Port #665 non mergeable sans auth | Une page `/Webtoon/episodeview/…` rend des images sans login |
| `all/manhwadashraw` | `manhwa-raw.com` | UNKNOWN | `403` + **5 202 o**, `<title>Just a moment...</title>`, `server: cloudflare` et **`cf-mitigated: challenge`**, identique via WARP et sans tunnel | idem |
| `en/batcave` | `batcave.biz` | UNKNOWN | `403` + **5 284 o**, `<title>Just a moment...</title>`, `server: cloudflare` et **`cf-mitigated: challenge`**, identique via WARP et sans tunnel | idem |
| `en/killsixbilliondemons` | `killsixbilliondemons.com` | BUILD | Le 2026-10-26 (issue #529), `GET /` en HTTP simple rend **200** et **46 428 o** avec le contenu de la série : l'interstitiel LiteSpeed « One moment, please... » n'apparaît plus. Le port `en/killsixbilliondemons.ts` a été validé en direct (popular/search/chapitres/pages) sur l'archive WordPress paginée et `#comic img` | Le port cesse de parser l'archive ou le site repasse derrière un interstitiel |

Changements du **2026-10-26** (issue #529) : `all/voyceme` reste `IGNORE` pour `voyceme.com` (domaine en vente) ; l'extension `en/voyceme`, distincte, n'a pas encore de port `.ts`. `en/killsixbilliondemons` passe de l'interstitiel LiteSpeed à `BUILD`, le port `en/killsixbilliondemons.ts` (PR #542) ayant été validé en direct.

Sondé le **2026-10-19** (issue #500), en IPv4 (`curl -4`), via WARP puis `--noproxy '*'` :

| Extension | Domaine upstream | Verdict | Preuve | Condition de revivification |
|---|---|---|---|---|
| `en/comix` | `comix.to` | BLOCKED | `403` + **5 281 o**, `<title>Just a moment...</title>`, `server: cloudflare` et **`cf-mitigated: challenge`**, identique via WARP et sans tunnel. L'upstream a migré vers `runInWebView` pour la même raison | Un `GET` sans navigateur rend un catalogue lisible |
| `all/lunaranime` | `lunarx.to` | UNKNOWN | `403` + **5 282 o**, `<title>Just a moment...</title>`, `server: cloudflare` et **`cf-mitigated: challenge`**, identique via WARP et sans tunnel. Rejugé le **2026-10-23** : candidat `BUILD` via l'API `api.lunarx.to` (voir ci-dessous) | Un `GET` sans navigateur rend un catalogue lisible |
| `all/deviantart` | `www.deviantart.com` | IGNORE | Extension upstream de type galerie (`gallery:<user>/<folder>`), pas de catalogue popular/search standard ; `getPopularManga` upstream lève `UnsupportedOperationException`. Aucun catalogue générique ingérable par le pipeline webtoon. Reconfirmé le 2026-10-27 (issue #555) : les ajouts upstream (`Dto.kt`, `ImageInterceptor.kt`, `Parsing.kt`) ne concernent que la lecture des écarts d'une galerie, les deux méthodes de catalogue lèvent toujours | L'extension upstream expose un catalogue popular/search générique |

### Cycle du 2026-10-23 : `en/toonz` rejugé `BLOCKED`, `en/mangacloud` confirmé `BLOCKED`, `all/lunaranime` porté, re-sonde `en/mangabay`

Sondes du **2026-10-23** en IPv4 (`curl -4 --noproxy '*'`), UA navigateur Chrome 129
(appareil : WARP désactivé).

| Extension | Domaine upstream | Verdict | Preuve | Condition de revivification |
|---|---|---|---|---|
| `en/toonz` | `toonz.to` | BLOCKED | `/manga/most-popular` → `403` + **5 677 o**, `<title>Just a moment...</title>`, `server: cloudflare` et **`cf-mitigated: challenge`** ; la home `/` répond `200` (190 903 o) tantôt, tantôt le défi — blocage instable, en amont d'un catalogue `/manga/...` servi parfois. Le jour du cycle upstream (2026-10-22), le moniteur a aussi reçu `403` sur `/` et `/manga/most-popular` | Un `GET` sans navigateur rend le catalogue `/manga/most-popular` lisible |
| `en/mangacloud` | `mangacloud.org` (API `api.mangacloud.org`) | BLOCKED | `baseUrl` upstream `https://mangacloud.org` → **200** ; catalogue en **409** sur les deux routes du port (`GET https://api.mangacloud.org/comic-popular-view/today` et `POST https://api.mangacloud.org/comic/library`, corps `{"error":"Conflict"}`), et l'upstream (`MangaCloud.kt`) exige un handshake `POST $API_URL/auth/handshake` avec un token Turnstile (`getTurnstileToken`, siteKey `0x4AAAAAADLVIGf7KBRQctG1`, action `guard`) — non reproductible en HTTP simple. Note : `en/mangacloud.ts` supprimé ce cycle | Un token Turnstile calibré sans solveur navigateur, ou un endpoint catalogue rendu en HTTP simple |
| `all/lunaranime` | `lunarx.to` + `api.lunarx.to` | RETIRÉ | L'extension upstream s'appelle **Lunar Manga** et son catalogue est une API ouverte : `GET https://api.lunarx.to/api/manga/search?page=1&limit=3` → **200**, JSON, `total: 6699`, champs `slug`/`title` ; `GET https://api.lunarx.to/api/manga/recent?page=1&limit=3` → **200**, `our_mangas`. Fiche : `https://lunarx.to/manga/<slug>` (ex. `https://lunarx.to/manga/the-cliff` → 200 via fetch externe, titre « The Cliff »). Le port `.ts` est livré et vérifié le **2026-11-26** (issue #726) : `getPopular(1)` → **30** mangas, `getSearch()` → **30**. Le lecteur exige Turnstile + DPoP + AES (`LunarSerenity.kt`, `LunarDecryptor.kt`), sans impact sur la pipeline qui n'ingère que `rootUrl`. Note CI : l'API est instable depuis le runner (3,6 s / 5,8 s puis timeout 30 s sur trois appels successifs ; le run ciblé a néanmoins rendu 30 résultats), donc `LIVE_UNVERIFIED: CI network flakiness` + `LOCAL_RECHECK: VPNGate` | n/a — port livré, le lecteur n'est pas requis par la pipeline |
| `en/mangabay` | `manga-bay.biz` | IGNORE | **Re-sonde du 2026-10-23 maintenue** : `302` → `/_c?t=<token>&u=https%3A%2F%2Fmanga-bay.biz%2F`, cible **404** ; l'upstream re-liste toujours `src/en/mangabay` (DleGuardResolver.kt inchangé). Verdict ignoré maintenu | idem |

## Cycle du 2026-10-26 (issue #544) : ports live, deltas non applicables, blocages

Sondes du **2026-10-26** en IPv4 (`curl -4 -L`), UA navigateur.

### Ports valides en direct

| Extension | Domaine | Verdict | Preuve |
|---|---|---|---|
| `en/zazamanga` | `www.zazamanga.com` | PORTE (#550) | `GET /manga/?m_orderby=views` -> **200**, 195 198 o, cartes `div.page-item-detail` ; fiche et chapitre lisibles ; gate PASS (popular 24, latest 13, search 6, chapters 2140, pages 9) |
| `en/voyceme` | `www.voyce.me` | PORTE (#551) | `POST https://hasura.voyce.me/v1/graphql` -> **200** ; popular/latest 20, search 2, chapters 135, pages 6 ; images `chapter_panels/*.jpeg` servies en **200** par le CDN statique |
| `en/coffeemangaunoriginal` | `coffeemanga.net` | PORTE (#552) | `GET /` -> **200**, 322 914 o, app Inertia ; gate PASS (popular 12, latest 24, search 1, chapters 20, pages 1) ; ancien domaine `.com` en `NXDOMAIN` |

### Sources inaccessibles en HTTP simple : aucun `rootUrl` produit

| Extension | Domaine upstream | Verdict | Preuve | Condition de revivification |
|---|---|---|---|---|
| `fr/toonfr` | `toonfr.com` | UNKNOWN | `403` + **5 433 o**, `<title>Just a moment...</title>` (Cloudflare) | Un `GET` sans navigateur rend le catalogue |
| `all/mangadotnet` | `mangadot.net` | BUILD | Sondé le **2026-11-23** (curl -4, UA Chrome) : `/` → **200**, 295 662 o, **96** liens `/manga/<id>` (ex. `/manga/913`) ; fiche `/manga/913` → **200**, 393 698 o, **67** liens de chapitres, `<title>The Shepherd Wizard Manhwa – Read Online (MangaDot)</title>` ; aucun challenge Cloudflare. Ancien verdict `UNKNOWN`, revival confirmé le 2026-11-23 | Construire le port `.ts` dans un prochain cycle (source rouverte le 2026-11-23) |
| `en/hentairead` | `hentairead.com` | UNKNOWN | `403` + **5 458 o**, challenge Cloudflare | idem |
| `en/comichubfree` | `comichubfree.com` | BUILD | Sondé le **2026-11-23** (curl -4, UA Chrome) : `/popular-comic` → **200**, 127 114 o, **40** liens `/comic/<slug>` ; fiche `/comic/invincible` → **200**, 68 719 o, `div.episode-list` présent et liens `/invincible/issue-<n>` ; aucun challenge dans le corps. Ancien verdict `UNKNOWN`, revival confirmé le 2026-11-23 | Construire le port `.ts` dans un prochain cycle (source rouverte le 2026-11-23) |

`all/nhentaicom` n'est pas dans le tableau ci-dessus : la sonde TLS echoue avant
toute reponse HTTP (`curl: (35) TLS connect error: ... wrong version number`), donc le
gate ne peut pas conclure. Verdict `UNKNOWN` maintenu ; condition de revivification :
un `GET` HTTP simple repond a nouveau.

### Deltas upstream non applicables au port `.ts`

- `all/mangafire` : ajout de `languages[]=<langCode>` cote upstream ; notre source est un agregateur unique `lang='all'`, aucun filtre de langue a ajouter.
- `all/schalenetwork` : retrait du mapping de langue `ja` ; notre port n'a pas de mapping de langue.
- `en/comix` : changement WebView/readyState/tags API, cote lecteur ; le port n'ingere que `rootUrl`.
- `en/templescan` : changement de headers d'images ; notre `getPageList` ne fait que retourner des URLs, sans requete image.
- `en/webnex` : passage du lecteur en WebView ; `getPageList` n'est pas utilise par la pipeline.
- `all/mangatoon` / `all/namicomi` : `versionCode` et listes de langues uniquement ; aucun changement `.ts`.

## Cycle du 2026-10-27 (issue #555) : NexComic et VIZ portés, Lgbtics et ManhuaTop à porter

Sondes du **2026-10-27** en IPv4 (`curl -4 -L`), UA navigateur, puis re-sonde
`en/lgbtics` et `en/manhuatop` depuis une IP résidentielle (France, hors datacenter).

### Ports valides en direct

| Extension | Domaine | Verdict | Preuve |
|---|---|---|---|
| `en/nexcomic` | `nexcomic.com` | PORTÉ (#555) | `GET /api/local/series` -> **200**, 46 064 o, 27 séries ; `GET /api/local/popular?limit=100&period=all` -> **200** ; fiche `/series/<slug>.rsc` -> **200**, `series` + `chapters` ; gate live popular 27, search 2, chapitres 4, pages 33 |
| `en/vizshonenjump` | `www.viz.com` | PORTÉ (#555) | `GET /manga-books/shonenjump/section/trending-manga` -> **200**, 8 séries ; `GET /manga-books/shonenjump/section/free-chapters` -> **200**, 283 entrées ; fiche `/shonenjump/chapters/one-piece` -> **200** ; gate live popular 8, search 1, chapitres 254. Le lecteur exige un abonnement VIZ : `getPageList` lève `not implemented`, le gate accepte une page list explicitement non supportée |

L'ancienne ligne `IGNORE` de `en/vizshonenjump` portait sur `vizshonenjump.com`
(**NXDOMAIN**) ; l'upstream pointe en réalité sur `www.viz.com`, qui sert catalogue et
fiches en HTTP simple. La ligne est retirée : la source n'est plus non-scrapable.

### Sources accessibles hors datacenter : `rootUrl` à porter

| Extension | Domaine upstream | Verdict | Preuve |
|---|---|---|---|
| `en/lgbtics` | `lgbtics.com` | BUILD | Re-sonde du **2026-10-27** depuis une IP résidentielle (France) : `/comic/` -> **200**, 222 667 o, `<title>Manga Archive - Lgbtics</title>`, thème **Madara** (`wp-content/themes/madara`, 42 `page-item-detail`). Le runner datacenter reste bloqué (`403` Cloudflare) : `LOCAL_RECHECK: residential`. Port à faire via `engine/madara.ts` |
| `en/manhuatop` | `manhuatop.org` | BUILD | Re-sonde du **2026-10-27** depuis une IP résidentielle (France) : `/series/` -> **200**, 222 614 o, `<title>Manga Archive - Manhua Top</title>`, liens de catalogue (`/series/?sort=latest_update`). `/api/discovery?path=/series/` reste `403` Cloudflare même localement : seul le catalogue HTML est vérifié. `LOCAL_RECHECK: residential`. Port custom à faire |

### Deltas upstream non applicables

- `en/asurascans` : retrait de l'en-tête `Origin` ; notre port n'en envoie pas et son endpoint `api.asurascans.com/api/series` répond **200**.
- `en/mangadrama` : passage au multisrc `InitManga` ; notre port HTML lit toujours les mêmes sélecteurs, gate live popular 429, search 2, chapitres 412.
- `en/philiascans` : notre port applique la résolution des couvertures relatives (`baseUrl.resolve`) ; le reste du delta concerne le lecteur (DRM, filtres, `getMangaByUrl`). API `philiascans.org/api/manga` -> **403** challenge depuis le runner (`LIVE_UNVERIFIED: CI challenge`, `LOCAL_RECHECK: VPNGate`).
- `en/templescan` : ajout de `Accept-Encoding` sur les requêtes d'images ; notre `getPageList` ne fait que retourner des URLs. Le domaine reste `403` challenge depuis le runner.
- `all/deviantart` : ligne `IGNORE` reconfirmée ; les ajouts upstream (`Dto.kt`, `ImageInterceptor.kt`, `Parsing.kt`) ne concernent que la lecture des écarts d'une galerie, `getPopularManga`/`getLatestUpdates` lèvent toujours `UnsupportedOperationException`. Aucun catalogue popular/search à porter.

## Cycle du 2026-11-15 (issue #642) : deux domaines rouverts, `toonkotsu` toujours non lisible sur les fiches

Sondes du **2026-11-15** en IPv4 (`curl -4 -L`), UA navigateur Chrome, sans tunnel.

| Extension | Domaine | Verdict | Preuve |
|---|---|---|---|
| `en/porncomix` | `bestporncomix.com` | RETIRÉ | Catalogue `/gallery/category/hentai-manga/` → **200**, 123 316 o ; fiche `/gallery/a-516-universal-sex-education/` → **200**, 139 503 o. La ligne `BLOCKED` du cycle #469 est levée : la source repasse en traitement `NOUVEAU` |
| `en/allporncomic` | `allporncomic.com` | RETIRÉ | Catalogue `/series/` → **200**, 228 009 o ; fiches `/series/ben-10e/` → **200**, 610 987 o et `/series/spider-man/` → **200**, 252 816 o. La ligne `UNKNOWN` du cycle #486 est levée : la source repasse en traitement `NOUVEAU` |
| `en/toonkotsu` | `toonkotsu.com` | UNKNOWN (maintenu) | `/` et le catalogue `/cdn/v1/browse` → **200** (23 238 o), mais les fiches `/title/vz5r6i-chainsaw-man` et `/title/hhimlm-solo-leveling` renvoient le défi Cloudflare (`403`, **5 809–5 812 o**, `<title>Just a moment...</title>`). Le défi décrit l’IP du runner : recheck local via VPNGate |
| `en/hypercomic` | `play.hypercomic.io` | IGNORE | `POST /Webtoon/searchlist` → **200** (18 mangas), fiches lisibles, mais 10 mangas × 3 chapitres non verrouillés → **0** page image ; le lecteur `/Webtoon/episodeview/…` exige une authentification. Le port #665 est fermé sans merge |

## Cycle du 2026-11-25 (issue #721) : `en/hotcomics` bloqué par un challenge Cloudflare

Sondé le **2026-11-25** en IPv4 (`curl -4`), UA navigateur Chrome, avec le cookie
anti-403 de l'upstream `hc_vfs=Y`. Les deux endpoints dont un port aurait besoin sont
`getPopularManga` → `/en` et `getLatestUpdates` → `/en/new`.

| Extension | Domaine upstream | Verdict | Preuve | Condition de revivification |
|---|---|---|---|---|
| `en/hotcomics` | `hotcomics.io` | UNKNOWN | `GET /en` → **403**, **5 547 o**, `<title>Just a moment...</title>` ; `GET /en/new` → **403**, **5 581 o** ; en-têtes `cf-mitigated: challenge` et `server: cloudflare` sur les deux. Le cookie `hc_vfs=Y` de l'upstream ne change rien. `LIVE_UNVERIFIED: CI challenge`, `LOCAL_RECHECK: VPNGate` | Un `GET` sans navigateur rend le catalogue `/en` ou `/en/new` |

## Cycle du 2026-11-26 (issue #726) : `en/dorotoons` bloqué par un `human check`, `en/manganelo` sur un hôte mort

Sondé le **2026-11-26** en IPv4 (`curl -4`), UA navigateur Chrome, sans tunnel.

| Extension | Domaine upstream | Verdict | Preuve | Condition de revivification |
|---|---|---|---|---|
| `en/dorotoons` | `dorotoons.com` | BLOCKED | `GET /` et `GET /browse?sort=popular` → **302** vers `/__human?next=...`, corps vide, `server: cloudflare` ; `/__human?next=%2Fbrowse%3Fsort%3Dpopular` → **200**, **37 258 o**, `<title>Checking your browser — Doro Toons</title>`, formulaire `#hcForm` et challenge SHA-256 `solve("...", 17, ...)`. Le port de la PR #727 résolvait ce proof-of-work pour franchir le contrôle : PR **fermée sans merge**, aucun `.ts` commité. Gate local : timeout 15 s sur `/__human` (28,9 s mesurées) | Le site sert `/browse` et `/series/<slug>` sans proof-of-work ni `human check`, donc sans contournement anti-bot |
| `en/manganelo` | `www.saiyanmanga.com` (redirige vers `www3.saiyanmanga.com`) | IGNORE | `GET https://www.saiyanmanga.com/` → **301** vers `https://www3.saiyanmanga.com/` ; `www3.saiyanmanga.com` → **NXDOMAIN** (aucun enregistrement A). L'ancien domaine `manganelo.com` répond **403** Cloudflare. La source upstream pointe désormais sur un hôte qui n'existe pas | `www3.saiyanmanga.com` résout et sert un catalogue lisible, ou l'upstream repointe vers un domaine vivant |

## Cycle du 2026-11-29 (issue #745) : `all/hotcomics` déplacé et `en/manganelo` sur un hôte vivant

Sondé les **2026-11-29 et 2026-11-30** en IPv4 (`curl -4`), UA navigateur Chrome, sans tunnel.

| Extension | Domaine upstream | Verdict | Preuve | Condition de revivification |
|---|---|---|---|---|
| `all/hotcomics` | `hotcomics.io` | UNKNOWN | L'upstream a déplacé `en/hotcomics` vers `all/hotcomics`. `GET /en/ranking` → **403**, **5 593 o**, `<title>Just a moment...</title>` ; `GET /en/new` → **403**, **5 581 o**, même défi Cloudflare. `LIVE_UNVERIFIED: CI challenge`, `LOCAL_RECHECK: VPNGate` | Un `GET` sans navigateur rend le catalogue `/en/ranking` ou `/en/new` |
| `en/manganelo` | `www.saiyanmanga.com/manga/asha-of-the-borderlands` | UNKNOWN | `www3.saiyanmanga.com` ne résout plus (NXDOMAIN), mais `GET https://www.saiyanmanga.com/` → **200**, **480 195 o**, **104** liens `/manga/...` : le catalogue est vivant. La fiche `/manga/asha-of-the-borderlands` → **403**, **5 742 o**, `<title>Just a moment...</title>`, `server: cloudflare`. `LIVE_UNVERIFIED: CI challenge`, `LOCAL_RECHECK: VPNGate` | La fiche `/manga/<slug>` est servie sans défi Cloudflare depuis la CI |

## Cycle du 2026-12-12 (issue #786) : 19 nouvelles sources, 9 ports et 10 verdicts

Sondé le **2026-12-12** en IPv4 (`curl -4`), UA navigateur, sans tunnel. Les neuf
sources portables du delta ont été implémentées et validées par le gate local :
`all/mangaforfree`, `all/zealplane`, `en/allporncomic`, `en/manhwalike`,
`en/octopusmanga`, `en/pornhwame`, `en/yaoihub`, `fr/blossomscans` et
`fr/mangascantrad`. Les dix sources ci-dessous restent hors périmètre.

| Extension | Domaine upstream | Verdict | Preuve | Condition de revivification |
|---|---|---|---|---|
| `all/danbooru` | `danbooru.donmai.us` | IGNORE | `GET /` → **200**, **12 058 o**. Image board organisé par posts et tags, sans catalogue de séries avec chapitres | n/a, nature du site incompatible |
| `all/seanime` | `http://127.0.0.1:43211` | IGNORE | L'upstream cible un serveur Seanime auto-hébergé sur la boucle locale, pas un site public. Aucune URL distante à porter | n/a, dépend d'une instance locale configurée par l'utilisateur |
| `all/zazhimi` | `www.zazhimi.net` | IGNORE | `GET /` → **200**, **233 078 o**, `<title>我是Zazhimi–潮流娱乐自媒体</title>`. Magazines de mode et divertissement, pas des mangas | n/a, nature du site incompatible |
| `all/cloudinsect` | `cloudinsect.com` | IGNORE | `GET /` → **200**, **57 390 o**, `<title>云虫 阅读目录</title>`. L'upstream n'expose qu'une seule oeuvre de WLOP, sans catalogue de séries | n/a, source mono-oeuvre |
| `all/onepiecefans` | `one-piece-fans2.com` | IGNORE | `GET /` → **200**, **662 o**. L'upstream ne liste que des variantes de fan-trad de One Piece, pas un catalogue multi-séries | n/a, source mono-série |
| `en/irovedout` | `www.irovedout.com` | IGNORE | `GET /` → **200**, **6 715 o**. Webcomic unique d'Alexis Flower, sans catalogue | n/a, source mono-oeuvre |
| `all/manhwadashraw` | `manhwa-raw.com` | UNKNOWN | `GET /` → **403**, **4 812 o**, `<title>Just a moment...</title>`, `cf-mitigated: challenge`, `server: cloudflare`. `LIVE_UNVERIFIED: CI challenge`, `LOCAL_RECHECK: VPNGate` | Un `GET` sans navigateur rend le catalogue depuis la CI |
| `en/ero18x` | `ero18x.com` | UNKNOWN | `GET /` → **403**, **4 799 o**, `<title>Just a moment...</title>`, `cf-mitigated: challenge`, `server: cloudflare`. `LIVE_UNVERIFIED: CI challenge`, `LOCAL_RECHECK: VPNGate` | Un `GET` sans navigateur rend le catalogue depuis la CI |
| `en/kaizenscan` | `kaizenscan.com` | UNKNOWN | `GET /` → **403**, **4 808 o**, `<title>Just a moment...</title>`, `cf-mitigated: challenge`, `server: cloudflare`. `LIVE_UNVERIFIED: CI challenge`, `LOCAL_RECHECK: VPNGate` | Un `GET` sans navigateur rend le catalogue depuis la CI |
| `en/alphamanga` | `www.alpha-manga.com` | UNKNOWN | `GET /manga/search.json?query=&page=1` → **202**, **0 o**, `x-amzn-waf-action: challenge`, `server: CloudFront`. La page HTML répond **200**, mais l'API de catalogue est bloquée par AWS WAF. `LIVE_UNVERIFIED: CI challenge`, `LOCAL_RECHECK: VPNGate` | L'API `search.json` répond en JSON sans challenge AWS WAF depuis la CI |

## Cycle du 2026-12-16 (issue #795) : 19 nouvelles sources portées, 16 verdicts et 3 ports en attente

Sondé le **2026-12-16** en IPv4 (`curl -4`), UA navigateur Chrome, sans tunnel. Les
dix-neuf sources portables du delta #795 ont été implémentées et validées par le gate
local : `en/lagoonscans`, `all/d9comics`, `all/doujiva`, `all/simplyhentai`,
`all/susunova`, `all/yaoihavenreborn`, `fr/rimuscans`, `fr/mangasoriginesfr`,
`all/hentaipaw`, `all/swordmangas`, `en/aethonwebcomics`, `all/sexkomix2`,
`all/kusowanka`, `all/fourkhd`, `all/galleryepic`, `all/gaoqingpao`, `all/naisho`,
`all/leagueoflegends` (locale `en`) et `all/pixiv` (locale `en`). Les ports `all/v2ph`, `all/sxypix` et `all/mitaku`
sont écrits mais restent en attente de validation (challenge Cloudflare / `451`) et ne
reçoivent donc pas de verdict définitif dans ce cycle. Les seize sources ci-dessous
restent hors périmètre.

| Extension | Domaine upstream | Verdict | Preuve | Condition de revivification |
|---|---|---|---|---|
| `all/bookorbit` | `http://127.0.0.1:3000` | IGNORE | `build.gradle.kts` déclare `custom("http://127.0.0.1:3000")` : serveur auto-hébergé sur la boucle locale, aucune URL publique | n/a, instance locale configurée par l'utilisateur |
| `all/networkshare` | `smb://127.0.0.1` | IGNORE | Trois sources upstream pointent vers `smb://127.0.0.1` ; partages SMB locaux et lecture EPUB/CBZ, sans site public | n/a, dépend d'un partage réseau local |
| `all/lanraragi` | `http://127.0.0.1:3000` | IGNORE | Deux sources upstream ciblent `http://127.0.0.1:3000` ; serveur d'archives auto-hébergé avec API key, pas de catalogue public | n/a, instance locale configurée par l'utilisateur |
| `all/stashapp` | `http://localhost:9999` | IGNORE | `build.gradle.kts` cible `custom("http://localhost:9999")` ; médiathèque locale interrogée en GraphQL, pas de catalogue public | n/a, instance locale configurée par l'utilisateur |
| `all/vinnieVeritas` | `ccc.vinnieveritas.com` | IGNORE | Upstream mono-oeuvre : `getPopularMangaList` retourne une seule fiche « CCC: The city of opportunities », recherche vide et latest non supporté | n/a, source mono-oeuvre |
| `all/dlsite` | `www.dlsite.com` | IGNORE | Boutique payante : la lecture des oeuvres achetées passe par la bibliothèque du compte (`ownedWorknos`, `LOGIN_MESSAGE`), et les pages Play sont brouillées par tuiles (`PlayInterceptor`). `GET /` → **200**, **206 112 o** | Un catalogue et des pages lisibles librement sans compte ni déchiffrement d'image natif |
| `all/mangaup` | `global.manga-up.com` | IGNORE | `GET /` → **200**, **228 996 o**, `<title>Manga UP!</title>`. Upstream exige un `secret` obtenu par WebView (`runWebView`), refuse la lecture sans achat (`purchase this chapter`), et déchiffre les images en AES-CBC côté client (`ImageInterceptor`) | Des pages servies directement, sans secret WebView, achat ni déchiffrement côté client |
| `all/honeytoon` | `honeytoon.com` | IGNORE | `GET /` → **200**, **437 212 o**, `<title>HoneyToon - Read Comics Online: Manga &amp; Manhwa Comics</title>`. Les pages scannées arrivent en `application/octet-stream` avec en-tête `X-Part-Sizes` et sont réassemblées en Bitmap par `ScrambledImageInterceptor` (6 langues) | Des pages servies en images standards, sans réassemblage d'octets côté client |
| `all/comicomoe` | `comicomoe.com` | IGNORE | Upstream (40 langues) applique `CuuTruyenDescrambler` : strips d'image entrelacés, XOR sur `drmData` et reconstruction en canvas Android | Des pages non brouillées ou un descrambler fourni côté serveur |
| `all/gocomics` | `www.gocomics.com` | UNKNOWN | `GET /` → **403**, **6 324 o**, `<title>We'll Be Right Back</title>` (page de maintenance Cloudflare-like), même avec le header `RSC: 1` de l'upstream. `LIVE_UNVERIFIED: CI challenge`, `LOCAL_RECHECK: VPNGate` | Le catalogue `/` et une fiche accessible sans la page « We'll Be Right Back » depuis la CI |
| `all/luscious` | `www.luscious.net` | RETIRÉ | Revu le **2026-12-18** (issue #813), en IPv4 (`curl -4`, UA Chrome, sans tunnel) : `POST https://www.luscious.net/graphql/nobatch/` avec `AlbumList` → **200**, JSON `album.list` (`has_next_page: true`, **28** albums page 1) ; `AlbumGet` sur `/albums/s-tier-hentai-pictures_428214/` → **200**, **1000** images listées. Axios par défaut reçoit encore un challenge Cloudflare (`403`, `cf-mitigated: challenge`), mais `fetch` Node avec UA Chrome et en-têtes `Origin`/`Referer` passe ; gate live OK (popular 28, latest/search 30, 1 chapitre, 995 pages). Ancienne preuve : reset TLS. `LIVE_UNVERIFIED: transport` levé | n/a — source rouverte, port `.ts` livré le 2026-12-18 |
| `all/myreadingmanga` | `myreadingmanga.info` | UNKNOWN | `curl -4 https://myreadingmanga.info/` → TLS reset (`curl: (35) Recv failure: Connexion ré-initialisée par le correspondant`) ; sonde antérieure : **403** Cloudflare. `LIVE_UNVERIFIED: transport`, `LOCAL_RECHECK: VPNGate` | Le catalogue répond sans reset TLS ni challenge Cloudflare depuis la CI |
| `all/yabai` | `yabai.si` | UNKNOWN | `GET /` → **403**, **902 o**, `<title>DDoS-Guard</title>`, script `/.well-known/ddos-guard/js-challenge/index.js` et interceptor DDoS-Guard dans l'upstream. `LIVE_UNVERIFIED: CI challenge`, `LOCAL_RECHECK: VPNGate` | Le catalogue est servi sans challenge DDoS-Guard depuis la CI |
| `all/rule34` | `rule34.xxx` | UNKNOWN | `curl -4 https://rule34.xxx/` → TLS reset (`curl: (35)`) ; sonde antérieure : **403** avec CAPTCHA. `LIVE_UNVERIFIED: transport`, `LOCAL_RECHECK: VPNGate` | L'API ou le catalogue répond sans reset TLS ni CAPTCHA depuis la CI |
| `all/yaoime` | `yaoi.me` | RETIRÉ | Revu le **2026-12-24** (issue #820), en IPv4 (`curl -4`, UA Chrome, sans tunnel) : `/browse` reste `403` Cloudflare (`5 394 o`, `cf-mitigated: challenge`), mais `/rankings?page=N`, `/api/series-search?q=` et `/series/<id>` répondent sans challenge avec un catalogue exploitable ; gate live OK (popular 50, latest 60, search 1, chapitres 1341, pages 70). Port `all/yaoime.ts` livré. Ancienne preuve : `GET /browse?langs=en&sort=popular&dir=desc` → **403**, **5 394 o**, `<title>Just a moment...</title>`, `cf-mitigated: challenge`, `server: cloudflare`. `LIVE_UNVERIFIED: CI challenge` levé | n/a — source rouverte, port `.ts` livré le 2026-12-24 |
| `all/koakuma` | `koakuma.moe`, `koakuma.si` | UNKNOWN | `GET /` sur les deux miroirs → **200**, **2 725 o**, portail adulte `<title>Adult content - Koakuma</title>` (`POST /age`) ; l'upstream embarque `AnubisInterceptor` qui résout un proof-of-work SHA-256 (`/.within.website/x/cmd/anubis/api/pass-challenge`). `LIVE_UNVERIFIED: CI challenge`, `LOCAL_RECHECK: VPNGate` | `GET /g/...` rend le catalogue sans portail adulte ni preuve de travail Anubis depuis la CI |

## Cycle du 2026-12-16 (issue #807) : 8 entrées analysées, 6 changements et 4 verdicts en attente

Sondé le **2026-12-16** en IPv4 (`curl -4`), UA navigateur Chrome, sans tunnel. Les sources
`all/manta`, `en/mangahere` et `en/teamshadowi` ont été adaptées ou reprises dans le cycle ;
`fr/animesama` et `all/webtoons` sont `NO_IMPACT`. `all/luscious` et `all/myreadingmanga`
restent `UNKNOWN` (challenge Cloudflare depuis la CI) et `fr/solarisscans` est ajouté
ci-dessous comme nouvelle entrée `UNKNOWN`.

| Extension | Domaine upstream | Verdict | Preuve | Condition de revivification |
|---|---|---|---|---|
| `fr/solarisscans` | `solaris-scans.fr` | UNKNOWN | `GET /`, `GET /manga/` et `GET /manga/?sort=popular` → **403**, **4 551 o**, `<title>Attention Required! \| Cloudflare</title>`, `server: cloudflare`. `LIVE_UNVERIFIED: CI challenge`, `LOCAL_RECHECK: VPNGate` | Le catalogue et une fiche série répondent sans défi Cloudflare depuis la CI |

## Cycle du 2026-12-24 (issue #820) : 4 nouvelles sources IGNORE, 1 source RETIRÉE

Sondé le **2026-12-24** en IPv4 (`curl -4`), UA navigateur Chrome, sans tunnel. Les quatre premières entrées sont des sources `NOUVEAU` ou existantes du delta #820 dont l'inviabilité tient au site et non à la position réseau du runner ; la dernière est une source `SUPPRIME` upstream dont le domaine est mort.

| Extension | Domaine upstream | Verdict | Preuve | Condition de revivification |
|---|---|---|---|---|
| `all/gelbooru` | `gelbooru.com` | IGNORE | `GET /` → **200**, **3 383 o**, `server: nginx/1.26.3`. Image board organisé par posts et tags : l'upstream `Gelbooru.kt` transforme des posts/tags en entrées, sans catalogue de séries manga avec chapitres | Un catalogue de séries manga lisible apparaît |
| `en/questionablecontent` | `www.questionablecontent.net` | IGNORE | `GET /` → **200**, **10 203 o** ; `GET /archive.php` → **200**, **2 147 669 o**. L'upstream `QuestionableContent.kt` ne retourne qu'une seule fiche codée en dur et une recherche vide : c'est un webcomic mono-oeuvre, sans catalogue multi-séries | Le site expose un catalogue multi-séries avec recherche |
| `en/theinterpretationofshadows` | `tioscomic.com` | IGNORE | `GET /` → **200**, **90 888 o**. L'upstream ne retourne qu'une seule fiche codée en dur, ne cherche que ce titre et ne supporte pas `latest` | Le site expose un catalogue multi-séries avec recherche |
| `en/towerofgodmangaonline` | `w85.thetowerofgod.com` | IGNORE | `GET /` → **200**, **185 287 o**. La `sourceList` upstream ne contient qu'une seule série, `Tower of God` : source mono-série sans catalogue | Le site expose un catalogue contenant d'autres séries |
| `en/webtoonclub` | `webtoonclub.com` | RETIRÉ | Extension supprimée upstream au cycle #820. Sondé le **2026-12-24** en IPv4 (`curl -4`, UA Chrome) : `webtoonclub.com` et `www.webtoonclub.com` sont en **NXDOMAIN** (aucun enregistrement A/AAAA) ; le batch retourne `getaddrinfo ENOTFOUND webtoonclub.com`. Port `.ts` supprimé | Le domaine résout et sert un catalogue lisible |

## Cycle du 2026-12-29 (issue #830) : 3 sources IGNORE, 1 source reclassée UNKNOWN

Sondé le **2026-12-29** en IPv4 (`curl -4`), UA navigateur Chrome, sans tunnel.

| Extension | Domaine upstream | Verdict | Preuve | Condition de revivification |
|---|---|---|---|---|
| `fr/toonaki` | `toonaki.com` | IGNORE | `GET /fr/swordmaster-s-youngest-son-4464` → **200**, **393 558 o**, fiche et liste de chapitres lisibles ; `GET .../1` et `.../226` → **200**, ~**100 ko**, mais `ReaderLockedShell` et `isLoggedIn:false`, aucune clé `"pages"` ni `imageUrl`. L'upstream exige le cookie `__Secure-authjs.session-token` et échoue avec « Connectez-vous à Toonaki dans la WebView pour lire ». `toonaki.fr` ne résout pas (NXDOMAIN) | Le lecteur renvoie des URLs de pages sans session `__Secure-authjs.session-token` |
| `fr/onvatrad` | `onvatrad.net` | IGNORE | `GET /wp-json/wp/v2/posts?categories=4,13` → **200** (3 fiches) ; les fiches exposent `FICHIER .PIPI` (Dropbox) et des liens `shorty.cfd` chiffrés. Le `.pipi` téléchargé (`Premier-Tour-de-Rousse.pipi`) → **200**, **3 372 o**, `openssl enc'd data with salted password, base64 encoded` (`U2FsdGVkX1...`). `Onvatrad.kt` déchiffre l'index avec CryptoJS, puis rend les pages depuis un PDF via `PdfRenderer` ou un ZIP via `ZipInterceptor` : aucune URL d'image directe | Des pages image servies directement, sans `.pipi` chiffré ni lecteur PDF/ZIP |
| `en/oppaistream` | `read.oppai.stream` | IGNORE | `GET /` et `GET /manhwa` → **200**, **1 490 o**, `<title>HTOK</title>`, coquille d'app `shorts` (`siteUrl: https://oppai.stream`, `shortsUrl`, `mediaUrl`) ; `GET /api-search.php?...` → **404** ; `/js/app.js` → **1 767 o**, routes `/p/:id`, `/pl/:id`, `/upload`, `/@:username`, aucun catalogue manga. Les sélecteurs upstream `div.in-grid > a` et `/manhwa?m=` sont absents | L'ancien catalogue/API réapparaît, ou l'upstream cible le nouveau site |
| `fr/ono` | `www.ono.live` + `ws.ono.live` | UNKNOWN | Rebond du **2026-12-29** en IPv4, UA Chrome : `POST https://ws.ono.live/graphql` et `GET https://www.ono.live/webtoon/abysses` → **202**, **0 o**, `x-amzn-waf-action: challenge`, `server: CloudFront`, `x-amz-cf-pop: SEA73-P2`. L'ancien verdict `RETIRÉ` du 2026-12-07 (GraphQL public 200) est masqué par le challenge WAF, pas par une impossibilité du site. `LIVE_UNVERIFIED: AWS WAF`, `LOCAL_RECHECK: hors CI` | GraphQL et RSC répondent en 200 JSON/HTML sans challenge AWS WAF depuis la CI |

## Cycle du 2026-12-29 (issue #830), complément : 5 sources UNKNOWN, 3 sources IGNORE

Sondé le **2026-12-29** en IPv4 (`curl -4`), UA navigateur Chrome, sans tunnel. Les cinq premières restent bloquées par un challenge ou une restriction géographique qui ne prouve pas l'inviabilité du site. Les trois dernières exigent un WebView ou un abonnement pour la lecture.

| Extension | Domaine upstream | Verdict | Preuve | Condition de revivification |
|---|---|---|---|---|
| `fr/yureiscan` | `yurei-scan.fr` | UNKNOWN | `GET /` et `GET /manga_list` → **403**, **5 663 o**, `<title>Attention Required! \| Cloudflare</title>`, `server: cloudflare`. `LIVE_UNVERIFIED: CI challenge` | Le catalogue et une fiche répondent sans challenge Cloudflare depuis la CI |
| `fr/banchanscan` | `banchanscan.fr` | UNKNOWN | `GET /` → **403**, **4 965 o**, `<title>Just a moment...</title>`, `cf-mitigated: challenge`, `server: cloudflare` ; `www.banchanscan.fr` ne résout pas (`curl: (6)`). `LIVE_UNVERIFIED: CI challenge` | Le catalogue répond sans challenge Cloudflare depuis la CI |
| `en/manhwaread` | `manhwaread.com`, `manhwaread.org` | UNKNOWN | `GET https://manhwaread.com/api/manga?page=1` → **403**, **5 050 o**, `<title>Just a moment...</title>`, `cf-mitigated: challenge`, `server: cloudflare`. `LIVE_UNVERIFIED: CI challenge` | L'API ou le catalogue répond sans challenge Cloudflare depuis la CI |
| `en/xomanga` | `www.xomanga.site` | UNKNOWN | `GET https://www.xomanga.site/index.json` → **403**, **5 662 o**, `<title>Just a moment...</title>`, `cf-mitigated: challenge`, `server: cloudflare`. Le site répond sans challenge hors plage CI (section du 2026-10-04). `LIVE_UNVERIFIED: CI challenge` | L'API ou le catalogue répond sans challenge Cloudflare depuis la CI |
| `en/omoi` | `www.omoi.com` | UNKNOWN | `GET https://production.api.azuki.co/chapters/<uuid>/pages/v1` avec `azuki-organization-key` → **451**, **25 o**, `content-type: application/json`, `{"code":"GEO_RESTRICTED"}`. Le catalogue et la liste des chapitres répondent **200** | L'API des pages répond **200** depuis la CI |
| `en/toptoon` | `global.toptoon.com` | IGNORE | Catalogue `GET https://api-global.toptoon.com/api/v1/search/totalsearch` avec les en-têtes upstream (`x-api-key`, `version`, `ua`, `package-name`, `language`, `x-origin`, `user-id: 0`) → **200**, **221 690 o**. Mais `getImageUrls` exige le cookie de session WebView `userSession` et le localStorage `udid` pour dériver une clé PBKDF2 : aucune page n'est lisible sans session | Des pages servies sans cookie de session WebView ni localStorage `udid` |
| `en/webnovel` | `www.webnovel.com` | IGNORE | `GET /` → **200**, **141 243 o**, `<title>WebNovel - Read Your Adventures \| Fiction Stories \| WebNovel Official</title>`, cookies limités à `__cf_bm` ; `GET /comic` → **404**. Chaque appel `/go/pcm` exige le cookie `_csrfToken` ; l'upstream lève « Open in WebView to set necessary cookies. » sans lui | L'API répond sans cookie `_csrfToken` ni WebView |
| `en/crunchyrollmanga` | `www.crunchyroll.com` | IGNORE | `GET /` → **200** ; l'API manga renvoie **403**. `prepare_reading` échoue sans abonnement et l'upstream lève « Log in via WebView and subscribe to Crunchyroll Manga. » ; le catalogue vérifie aussi `hasMangaAccess` dans le jeton | Le lecteur renvoie des pages librement, sans abonnement ni WebView |

## Maintenance

Ce registre est **modifié uniquement par les agents, et uniquement via PR** — jamais en
écriture directe sur `main`. Le monitor keiyoushi relit ce fichier à chaque passage
(voir `.github/prompts/keiyoushi-analysis.md`, Phase 0) et n'ajoute une entrée qu'après
avoir constaté le motif de blocage de son propre côté.

Le `batch_test.ts` distingue désormais `EMPTY_DEAD` (site mort : le port est inutile)
de `EMPTY` (site vivant qui ne matche plus : le port est à corriger). Un site listé ici
peut donc être diagnostiqué automatiquement, sans le re-diagnostiquer à la main.