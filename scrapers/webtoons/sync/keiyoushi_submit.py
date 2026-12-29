#!/usr/bin/env python3
"""Soumission pure-code des resultats de l'agent keiyoushi.

L'agent (IA) ne fait qu'analyser, ecrire les fichiers et produire un handoff
JSON. Ce script, lui, realise les actions systeme : branches, commits, push,
PRs, commentaire et fermeture d'issue. Aucune IA impliquee ici.

Handoff attendu (chemin: $HANDOFF_FILE):
{
  "issue": <number>,
  "close": true|false,
  "summary_md": "<markdown de synthese (table des verdicts)>",
  "changes": [
    {
      "ext": "<extension>",
      "type": "BUILD|ADAPT|REMOVE",
      "paths": ["<fichiers .ts concernes>"],
      "commit_msg": "<message de commit>",
      "pr_title": "<titre du PR>",
      "pr_body": "<corps du PR (verdict, verification...)>"
    }
  ],
  "noops": [
    {
      "ext": "<extension>",
      "reason": "NO_IMPACT|DEJA_TRAITE: <pourquoi aucun diff n'est requis>"
    }
  ]
}

`noops` est optionnel. Il documente les extensions deja traitees ou sans
impact sur notre `.ts`. Une extension listee dans `noops` ne doit jamais
apparaitre dans `changes`: un `ADAPT`/`BUILD` sans diff est un handoff
invalide, pas un no-op.
"""

import json
import os
import re
import subprocess
import sys

REPO = os.environ.get("GITHUB_REPOSITORY", "KOUSSEMONAUREL/Project-WebMedia")
ISSUE = os.environ["ISSUE_NUMBER"]
HANDOFF = os.environ.get("HANDOFF_FILE", "/tmp/keiyoushi_handoff.json")
PR_LIST_FILE = os.environ.get("PR_LIST_FILE", "/tmp/keiyoushi_prs.json")
SKIPPED_FILE = os.environ.get("SKIPPED_FILE", "/tmp/keiyoushi_skipped.json")

COMMITTER_NAME = "github-actions[bot]"
COMMITTER_EMAIL = "41898282+github-actions[bot]@users.noreply.github.com"

ENGINE_DIR = "scrapers/webtoons/engine/"
REGISTRY_FILE = "scrapers/webtoons/registry/sources.jsonl"
REGISTRY_EVIDENCE_PREFIX = "scrapers/webtoons/registry/evidence/"
REGISTRY_EVIDENCE_RE = re.compile(
    r"^scrapers/webtoons/registry/evidence/[a-z]{2,3}/"
    r"[A-Za-z0-9][A-Za-z0-9_.-]*\.md$"
)
# REGISTRY_RECHECK porte la mise a jour du registre canonique dans son propre
# groupe (et donc sa propre PR) : un verdict de site engage une decision
# durable, il ne doit jamais etre commite avec un scraper dans le meme commit.
VALID_TYPES = ("BUILD", "ADAPT", "REMOVE", "REGISTRY_RECHECK", "FIX")


def is_registry_path(path: str) -> bool:
    return bool(
        path == REGISTRY_FILE
        or REGISTRY_EVIDENCE_RE.fullmatch(path)
    )


def safe_ext(ext: str) -> str:
    """Slug du dossier upstream en identifiant de branche/fichier sure.

    L'agent peut ecrire `fr/mangamoins` (avec dossier) au lieu de `mangamoins`.
    On normalise: slash -> tiret, on retire les caracteres a risque.
    """
    slug = re.sub(r"[^A-Za-z0-9_.-]", "-", ext).strip("/.-")
    if "/" in ext:
        slug = ext.split("/")[-1]
    return slug or "change"


def engine_paths(paths: list[str]) -> set[str]:
    return {p for p in paths
            if p.startswith(ENGINE_DIR) and p.endswith(".ts")}


def group_changes(changes: list[dict]) -> list[list[dict]]:
    """Regroupe les changements qui partagent un moteur.

    L'agent ecrit naturellement UN moteur et N scrapeurs fins qui l'etendent.
    Or chaque PR doit etre autonome: sa branche repart de `main`, donc le
    moteur doit etre dans la PR. Si le handoff le liste sur chaque extension,
    seule la premiere PR peut l'embarquer et les suivantes echouent sur
    `git add: pathspec did not match any files` (observe sur les runs #153 et
    #154 avec `engine/eromuse.ts` et `engine/monochrome.ts`).

    On regroupe donc par moteur partage, en transitivity: deux changements
    qui ont un moteur en commun partent dans la meme PR. Le resultat est
    independant du respect du contrat par l'agent.
    """
    parent = list(range(len(changes)))

    def find(i: int) -> int:
        while parent[i] != i:
            parent[i] = parent[parent[i]]
            i = parent[i]
        return i

    owner: dict[str, int] = {}
    for i, change in enumerate(changes):
        for engine in engine_paths(change.get("paths", [])):
            if engine in owner:
                a, b = find(owner[engine]), find(i)
                if a != b:
                    parent[b] = a
            else:
                owner[engine] = i

    groups: dict[int, list[dict]] = {}
    for i, change in enumerate(changes):
        groups.setdefault(find(i), []).append(change)
    return list(groups.values())


def group_slug(group: list[dict]) -> str:
    """Identifiant de branche: l'extension seule, ou le moteur partage."""
    if len(group) == 1:
        return safe_ext(group[0].get("ext", ""))
    shared = set.intersection(
        *[engine_paths(c.get("paths", [])) for c in group]
    ) if any(engine_paths(c.get("paths", [])) for c in group) else set()
    if shared:
        stem = os.path.basename(sorted(shared)[0])[:-3]
        return f"{stem}-{len(group)}"
    return "-".join(safe_ext(c.get("ext", "")) for c in group)


def group_title(group: list[dict]) -> str:
    if len(group) == 1:
        return group[0]["pr_title"]
    if is_registry_group(group):
        # Un groupe registre ne porte que registry/sources.jsonl et ses fiches :
        # le titrer « fix(scrapers): adapt ... » ment sur la portee et le rattache aux PR
        # de code, donc un relecteur ne sait pas qu'il doit juger des preuves.
        exts = ", ".join(safe_ext(c.get("ext", "")) for c in group if c.get("ext"))
        scope = f" for {exts}" if exts else ""
        return f"docs(scrapers): update non-scrapable registry{scope}"
    exts = ", ".join(safe_ext(c.get("ext", "")) for c in group)
    verb = "add" if group[0].get("type") == "BUILD" else "adapt"
    return f"{'feat' if verb == 'add' else 'fix'}(scrapers): {verb} {exts}"


def is_registry_group(group: list[dict]) -> bool:
    return any(c.get("type") == "REGISTRY_RECHECK" for c in group)


def registry_label(group: list[dict]) -> str:
    """Etiquette de PR du registre.

    On resume les extensions concernees plutot que d'afficher le chemin du
    fichier : une PR « docs(sources) » qui nomme `all/baobua, fr/ono` est
    reviewable en une ligne, la ou un nom de fichier ne dit rien de la portee.
    """
    if not is_registry_group(group):
        # Sans ce garde-fou, un appel sur un groupe de scrapers produirait une
        # etiquette « SOURCES_NON_SCRAPPABLES » sur une PR de scraping: l'erreur
        # serait invisible dans la PR, ou pire, elle masquerait une vraie PR de
        # registre derriere une etiquette de scraper.
        raise ValueError("registry_label() appele sur un groupe qui n'est pas "
                         "REGISTRY_RECHECK")
    exts = [safe_ext(c.get("ext", "")) for c in group if c.get("ext")]
    if not exts:
        return "SOURCES_NON_SCRAPPABLES"
    return f"SOURCES_NON_SCRAPPABLES ({', '.join(exts)})"


def split_registry_changes(changes: list[dict]) -> list[list[dict]]:
    """Isole les changements de registre de ceux des scrapers.

    `group_changes` ne regroupe que par moteur partage, donc un REGISTRY_RECHECK
    sans chemin moteur tombe deja dans son propre groupe. Mais si l'agent lui
    donne par erreur un chemin `engine/`, il se retrouve fusionne avec le
    scraper qui partage ce moteur — et comme un groupe est indivisible, le
    refus de validation ecarterait aussi le scraper, qui est lui parfaitement
    valide. On separerait donc les deux plutot que de jetter du travail correct.
    """
    registry = [c for c in changes if c.get("type") == "REGISTRY_RECHECK"]
    others = [c for c in changes if c.get("type") != "REGISTRY_RECHECK"]
    groups: list[list[dict]] = []
    if others:
        groups.extend(group_changes(others))
    if registry:
        groups.append(registry)
    return groups


def group_body(group: list[dict]) -> str:
    if len(group) == 1:
        return group[0].get("pr_body", "")
    parts = []
    for change in group:
        ext = safe_ext(change.get("ext", ""))
        parts.append(f"### {ext} ({change.get('type')})\n\n"
                     + change.get("pr_body", ""))
    return "\n\n---\n\n".join(parts)


def group_paths(group: list[dict]) -> list[str]:
    seen: list[str] = []
    for change in group:
        for path in change.get("paths", []):
            if path not in seen:
                seen.append(path)
    return seen


def path_in_head(path: str) -> bool:
    """Vrai si `path` existe dans HEAD (donc supprimable par un REMOVE).

    Un REMOVE supprime le fichier dans l'arbre de travail: `os.path.exists`
    est alors faux par construction. On verifie donc HEAD, ce qui distingue
    une suppression volontaire d'un chemin inexistant (typo).
    """
    result = subprocess.run(
        ["git", "cat-file", "-e", f"HEAD:{path}"],
        capture_output=True, text=True,
    )
    return result.returncode == 0


def validate_group(group: list[dict]) -> list[tuple[str, str]]:
    """Rend les motifs de rejet d'un groupe indivisible.

    Le registre est un artefact de decision durable, pas du code : il doit
    voyager seul. La fonction touche le disque via `os.path.exists` et HEAD
    via `path_in_head` pour rester testable sans handoff ni branche.
    """
    exts = [safe_ext(c.get("ext", "")) for c in group]
    reasons: list[tuple[str, str]] = []
    for change in group:
        ext = safe_ext(change.get("ext", ""))
        kind = change.get("type")
        if kind not in VALID_TYPES:
            reasons.append((ext, f"type inconnu {kind!r} "
                                 f"(attendu {', '.join(VALID_TYPES)})"))
            continue
        paths = change.get("paths") or []
        missing = [p for p in paths if not os.path.exists(p)]
        if missing:
            if kind == "REMOVE":
                untracked = [p for p in missing if not path_in_head(p)]
                if untracked:
                    reasons.append((
                        ext,
                        "fichiers absents du disque et absents de HEAD: "
                        f"{', '.join(untracked)}",
                    ))
            else:
                reasons.append((ext, f"fichiers absents du disque: "
                                     f"{', '.join(missing)}"))
        if kind == "REMOVE":
            still_present = [p for p in paths if os.path.exists(p)]
            if still_present:
                reasons.append((
                    ext,
                    "REMOVE mais fichier(s) toujours present(s): "
                    f"{', '.join(still_present)}",
                ))
        if not paths:
            reasons.append((ext, "aucun fichier liste"))
        # Regle symetrique du prompt : REGISTRY_RECHECK est le seul type
        # autorise a porter le registre, et le registre + ses fiches de preuve
        # sont les seuls fichiers qu'il peut porter. Sans ce controle, un chemin
        # `engine/` glisse dans l'item ferait passer du code .ts dans une PR
        # « registre », et le verdict de site serait relu comme du code.
        if kind == "REGISTRY_RECHECK":
            off_registry = [p for p in paths if not is_registry_path(p)]
            if off_registry:
                reasons.append((
                    ext,
                    f"REGISTRY_RECHECK ne peut porter que {REGISTRY_FILE} "
                    f"ou une fiche {REGISTRY_EVIDENCE_PREFIX}<lang>/<ext>.md "
                    f"(recu: {', '.join(off_registry)})",
                ))
            if REGISTRY_FILE not in paths:
                reasons.append((
                    ext,
                    f"REGISTRY_RECHECK doit porter {REGISTRY_FILE}",
                ))
        else:
            carried = [p for p in paths if is_registry_path(p)]
            if carried:
                reasons.append((
                    ext,
                    f"{kind} ne peut pas porter {', '.join(carried)} "
                    f"(seul REGISTRY_RECHECK le peut)",
                ))
    # Un verdict de site engage une decision durable: il ne doit jamais
    # partager une PR avec un scraper, sinon une relecture superficielle du
    # diff de scraper valide le verdict sans le voir.
    if is_registry_group(group) and any(
            c.get("type") != "REGISTRY_RECHECK" for c in group):
        reasons.append((
            ", ".join(exts),
            "REGISTRY_RECHECK ne peut pas etre groupe avec un autre "
            "type de changement",
        ))
    return reasons


def normalize_noops(handoff: dict, changes: list[dict]) -> tuple[list[dict], list[str]]:
    """Valide et normalise les no-ops declares dans le handoff.

    Un no-op est une extension volontairement non soumise (NO_IMPACT ou
    DEJA_TRAITE). Il ne doit jamais masquer un changement annonce: une meme
    extension dans `changes` et `noops` rend le handoff ambigu et doit donc
    rester une erreur visible.
    """
    raw = handoff.get("noops", [])
    if raw is None:
        raw = []
    if not isinstance(raw, list):
        return [], ["`noops` n'est pas une liste"]

    change_exts = {
        safe_ext(change.get("ext", ""))
        for change in changes
        if isinstance(change, dict)
    }
    noops: list[dict] = []
    problems: list[str] = []
    seen: set[str] = set()

    for item in raw:
        if not isinstance(item, dict):
            problems.append("`noops` contient une entree qui n'est pas un objet")
            continue
        raw_ext = str(item.get("ext") or "").strip()
        ext = safe_ext(raw_ext)
        reason = str(item.get("reason") or "").strip()
        if not raw_ext or ext == "change":
            problems.append("`noops` contient une entree sans extension")
            continue
        if ext in seen:
            problems.append(f"`{ext}` est declaree plusieurs fois dans `noops`")
            continue
        if ext in change_exts:
            problems.append(
                f"`{ext}` figure a la fois dans `changes` et `noops`: "
                "un changement soumis ne peut pas etre un no-op"
            )
            continue
        if not reason:
            problems.append(f"`{ext}` est declaree dans `noops` sans reason")
            continue
        seen.add(ext)
        noops.append({"ext": ext, "reason": reason})

    return noops, problems


def no_diff_reason(label: str, group: list[dict]) -> str:
    """Motif lisible quand un changement annonce ne produit aucun diff."""
    kinds = sorted({
        str(change.get("type") or "?")
        for change in group
        if isinstance(change, dict)
    })
    kind = "/".join(kinds) or "?"
    return (
        f"`{label}` (handoff {kind} sans aucun diff vs main; "
        "declarer NO_IMPACT/DEJA_TRAITE dans `noops` si aucun changement "
        "n'est requis)"
    )


def run(*args: str, check: bool = True) -> str:
    result = subprocess.run(args, capture_output=True, text=True)
    if check and result.returncode != 0:
        print(f"ERROR: {' '.join(args)}\n{result.stdout}\n{result.stderr}")
        sys.exit(1)
    return result.stdout.strip()


def has_changes_vs_main(paths: list[str]) -> bool:
    result = subprocess.run(
        ["git", "status", "--porcelain", "--", *paths],
        capture_output=True, text=True,
    )
    if result.returncode != 0:
        print(f"ERROR: git status --porcelain -- {' '.join(paths)}"
              f"\n{result.stderr}")
        sys.exit(1)
    return bool(result.stdout.strip())


def has_staged_changes(paths: list[str]) -> bool:
    result = subprocess.run(["git", "diff", "--cached", "--quiet", "--", *paths])
    if result.returncode not in (0, 1):
        print(f"ERROR: git diff --cached --quiet -- {' '.join(paths)}")
        sys.exit(1)
    return result.returncode == 1


def next_free_branch(base: str) -> str:
    for suffix in range(2, 100):
        candidate = f"{base}-r{suffix}"
        existing = run(
            "gh", "pr", "list", "--head", candidate, "--repo", REPO,
            "--state", "all", "--json", "number", "-q", "length",
            check=False,
        ).strip()
        if existing in ("", "0"):
            return candidate
    raise RuntimeError(f"aucune branche libre pour {base}")


def main() -> None:
    if not os.path.exists(HANDOFF):
        print("Aucun handoff produit par l'agent, rien a soumettre.")
        return

    with open(HANDOFF, encoding="utf-8") as f:
        handoff = json.load(f)

    changes = handoff.get("changes", [])
    noops, noop_problems = normalize_noops(handoff, changes)

    run("git", "config", "user.name", COMMITTER_NAME)
    run("git", "config", "user.email", COMMITTER_EMAIL)

    # Validation prealable de TOUS les handoffs, avant toute creation de
    # branche. Un chemin absent doit etre signale ici: decouvert plus tard,
    # au moment du `git add`, le script meurt au milieu de la boucle, la
    # liste des PRs n'est jamais ecrite, et tout le cycle est perdu alors
    # que les PRs deja creees etaient valides. On ecarte le changement
    # fautif et on continue, plutot que d'abandonner les autres.
    groups = split_registry_changes(changes)
    skipped: list[str] = list(noop_problems)
    usable: list[list[dict]] = []
    for group in groups:
        exts = [safe_ext(c.get("ext", "")) for c in group]
        reasons = validate_group(group)
        if reasons:
            # Un groupe est indivisible: si un de ses membres est invalide,
            # toute la PR est ecartee, car une PR autonome ne peut pas
            # embarquer la moitie d'un moteur partage.
            for ext, reason in reasons:
                print(f"SKIP: {ext}, {reason}")
                skipped.append(f"`{ext}` ({reason})")
            print(f"SKIP: groupe {', '.join(exts)} ecarte ({len(reasons)} "
                  f"membre(s) invalide(s))")
            continue
        usable.append(group)

    pr_urls: list[str] = []
    for group in usable:
        slug = group_slug(group)
        branch = f"fix/keiyoushi-{ISSUE}-{slug}"
        paths = group_paths(group)
        exts = [safe_ext(c.get("ext", "")) for c in group]
        label = registry_label(group) if is_registry_group(group) else (
            exts[0] if len(exts) == 1 else f"{exts[0]} (+{len(exts) - 1})")
        title = group_title(group)
        commit_msg = f"{title} (#{ISSUE})"

        # Dedup: verifie si une PR existe deja pour cette branche (open OU merged,
        # meme si la branche a ete supprimee apres merge).
        existing_pr = run("gh", "pr", "list", "--head", branch, "--repo", REPO,
                          "--state", "all", "--json", "state,url,number",
                          "-q", "if length > 0 then .[0] | \"\\(.state)||\\(.url)||\\(.number)\" else \"\" end",
                          check=False)
        if existing_pr:
            state, _, rest = existing_pr.partition("||")
            url, _, number = rest.partition("||")
            if state == "MERGED":
                if not has_changes_vs_main(paths):
                    print(f"PR #{number} (branch {branch}) deja MERGED et "
                          "contenu identique, skip (rien a re-submit)")
                    continue
                branch = next_free_branch(branch)
                print(f"PR #{number} deja MERGED mais le contenu a change: "
                      f"nouvelle PR sur {branch}")
            if state == "OPEN":
                # La branche distante appartient au pipeline : on la
                # reconstruit depuis main, ce qui la desynchronise de
                # l'existant. Un push simple echoue donc toujours en
                # non-fast-forward; il faut --force-with-lease, qui refuse
                # si quelqu'un a pousse entre-temps. Sans ce lease (et sans
                # check), le push echouait en silence et la PR gardait ses
                # anciens commits -- le symptome "correction absente de la PR".
                run("git", "fetch", "--quiet", "origin", branch, check=False)
                lease = run("git", "rev-parse", "--verify", "--quiet",
                            f"origin/{branch}", check=False)
                run("git", "branch", "-D", branch, check=False)
                run("git", "stash", "push", "-u", "-m",
                    f"keiyoushi-{ISSUE}-pending", check=False)
                run("git", "switch", "-c", branch, "main", check=False)
                run("git", "stash", "pop")
                run("git", "add", "-A", "--", *paths)
                if not has_staged_changes(paths):
                    print(f"PR #{number} ({label}): rien de nouveau a pousser, "
                          "la branche est deja a jour")
                else:
                    run("git", "commit", "-m", commit_msg)
                    if lease:
                        run("git", "push", "--force-with-lease="
                            f"{branch}:{lease}", "origin", f"HEAD:{branch}")
                    else:
                        # pas de branche distante connue: push de creation
                        run("git", "push", "-u", "origin", f"HEAD:{branch}")
                run("git", "switch", "main", check=False)
                print(f"PR existante ouverte #{number} pour {label}: {url} "
                      "(branche reconstruite depuis main, force-with-lease)")
                pr_urls.append(url)
                continue
            if state == "CLOSED":
                # PR fermee: elle n'empeche une nouvelle soumission que si la
                # branche occupee existe encore. Branche fermee ET supprimee =
                # cycle propre, on repart sur une PR neuve (c'etait le cas de
                # #334 et #317, ignorees en silence au run #155).
                run("git", "fetch", "--quiet", "origin", branch, check=False)
                if run("git", "rev-parse", "--verify", "--quiet",
                       f"origin/{branch}", check=False):
                    print(f"PR #{number} fermee et branche {branch} encore "
                          "presente: ecarte")
                    skipped.append(
                        f"`{label}` (PR #{number} fermee sur {branch}, branche "
                        "encore presente: la supprimer pour re-soumettre)")
                    continue
                print(f"PR #{number} fermee et branche {branch} supprimee: "
                      "nouvelle soumission")

        run("git", "stash", "push", "-u", "-m", f"keiyoushi-{ISSUE}-pending", check=False)
        run("git", "branch", "-D", branch, check=False)
        run("git", "switch", "-c", branch, "main")
        run("git", "stash", "pop", check=False)

        run("git", "add", "-A", "--", *paths)
        if not has_staged_changes(paths):
            # Rien de neuf: soit le contenu annonce est deja identique sur
            # la branche, soit l'agent a annonce un changement sans ecrire
            # de diff. Les deux cas sont des handoffs invalides et doivent
            # rester visibles dans verify, avec un motif exact.
            if not has_changes_vs_main(paths):
                reason = no_diff_reason(label, group)
            else:
                reason = f"`{label}` (rien a committer: contenu deja present)"
            print(f"SKIP: {label} rien a committer, aucun diff a soumettre")
            skipped.append(reason)
            run("git", "switch", "main", check=False)
            run("git", "branch", "-D", branch, check=False)
            continue
        run("git", "commit", "-m", commit_msg)
        run("git", "push", "-u", "--force", "origin", branch)

        body_file = f"/tmp/keiyoushi_pr_body_{slug}.md"
        os.makedirs(os.path.dirname(body_file) or ".", exist_ok=True)
        with open(body_file, "w", encoding="utf-8") as f:
            f.write(group_body(group))
        created = run("gh", "pr", "create", "--repo", REPO,
                      "--title", title, "--body-file", body_file, check=False)
        if not created:
            # La branche est poussee mais aucune PR n'existe: on le dit
            # explicitement plutot que de perdre le travail en silence.
            reason = f"branche {branch} poussee mais `gh pr create` a echoue"
            skipped.append(f"`{label}` ({reason})")
            print(f"SKIP: {label}, {reason}")
            continue
        print(f"PR creee pour {label}: {created}")
        pr_urls.append(created)

    pr_list = []
    for url in pr_urls:
        number = run("gh", "pr", "view", url, "--repo", REPO,
                     "--json", "number,title", "-q", r'"\(.number)||\(.title)"')
        num, _, title = number.partition("||")
        pr_list.append({"number": int(num), "title": title, "url": url})
    with open(PR_LIST_FILE, "w", encoding="utf-8") as f:
        json.dump(pr_list, f, indent=2)

    # Marqueur de cycle incomplet: merge et verify le lisent pour ne pas
    # fermer l'issue alors que des extensions n'ont pas ete soumises.
    with open(SKIPPED_FILE, "w", encoding="utf-8") as f:
        json.dump({"skipped": skipped, "noops": noops}, f, indent=2)

    print(json.dumps({
        "ok": not skipped,
        "pr_urls": pr_urls,
        "pr_list_written": PR_LIST_FILE,
        "skipped": skipped,
        "noops": noops,
    }, indent=2))


if __name__ == "__main__":
    main()
