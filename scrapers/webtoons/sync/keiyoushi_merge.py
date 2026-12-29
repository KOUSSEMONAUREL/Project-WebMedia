#!/usr/bin/env python3
"""Application des verdicts et merge des PRs keiyoushi.

Pipeline: agent (analyse) -> submit (cree branches + PRs, ecrit la PR list)
-> gate deterministe (verdicts dans $REVIEW_FILE) -> revue IA independante
(verdicts dans $AI_REVIEW_FILE) -> ce script applique la fusion des deux
couches: le gate FAIL reste definitif, la revue IA peut confirmer/refuser un
PASS ou debloquer un HOLD avec preuve. Les PRs PASS sont mergees en squash;
les FAIL/HOLD restent ouvertes.

Si la revue IA est absente, seuls les verdicts du gate sont appliques, sauf
si `AI_REVIEW_REQUIRED=1`: l'absence est alors traitee comme une revue
invalide et les PASS du gate sont bloques en HOLD. Si elle est presente mais
invalide ou partielle, les PASS du gate concernes sont bloques en HOLD; les
FAIL/HOLD du gate restent definitifs. L'IA ne fait jamais le merge elle-meme.
"""

import json
import os
import subprocess
import sys
import time

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

import keiyoushi_review_policy as policy  # noqa: E402

REPO = os.environ.get("GITHUB_REPOSITORY", "KOUSSEMONAUREL/Project-WebMedia")
ISSUE = os.environ["ISSUE_NUMBER"]
HANDOFF = os.environ.get("HANDOFF_FILE", "/tmp/keiyoushi_handoff.json")
PR_LIST_FILE = os.environ.get("PR_LIST_FILE", "/tmp/keiyoushi_prs.json")
REVIEW_FILE = os.environ.get("REVIEW_FILE", "/tmp/keiyoushi_review.json")
AI_REVIEW_FILE = os.environ.get(
    "AI_REVIEW_FILE", "/tmp/keiyoushi_ai_review.json"
)
AI_REVIEW_STATUS_FILE = os.environ.get(
    "AI_REVIEW_STATUS_FILE", "/tmp/keiyoushi_ai_review_status.json"
)
AI_REVIEW_REQUIRED = os.environ.get(
    "AI_REVIEW_REQUIRED", ""
).strip().lower() in ("1", "true", "yes", "on")
SKIPPED_FILE = os.environ.get("SKIPPED_FILE", "/tmp/keiyoushi_skipped.json")
REGISTRY_FILE = os.environ.get(
    "REGISTRY_FILE", "scrapers/webtoons/SOURCES_NON_SCRAPPABLES.md"
)


def skipped_changes() -> list[str]:
    try:
        with open(SKIPPED_FILE, encoding="utf-8") as f:
            data = json.load(f)
    except (OSError, ValueError):
        return []
    if not isinstance(data, dict):
        return []
    raw = data.get("skipped", [])
    return [str(x) for x in raw] if isinstance(raw, list) else []


def noop_changes() -> list[dict]:
    try:
        with open(SKIPPED_FILE, encoding="utf-8") as f:
            data = json.load(f)
    except (OSError, ValueError):
        return []
    if not isinstance(data, dict):
        return []
    raw = data.get("noops", [])
    if not isinstance(raw, list):
        return []
    return [
        item for item in raw
        if isinstance(item, dict) and str(item.get("ext") or "").strip()
    ]


def load_ai_status() -> dict:
    try:
        with open(AI_REVIEW_STATUS_FILE, encoding="utf-8") as f:
            data = json.load(f)
    except (OSError, ValueError):
        return {}
    return data if isinstance(data, dict) else {}


def ai_status_detail(status: dict) -> str:
    label = str(status.get("status") or "").strip()
    if label not in ("unavailable", "running"):
        return ""
    reason = " ".join(str(status.get("reason") or "").split())
    return reason[:600] if reason else label


def run_raw(*args: str) -> subprocess.CompletedProcess:
    return subprocess.run(args, capture_output=True, text=True)


def run(*args: str, check: bool = True) -> str:
    result = run_raw(*args)
    if check and result.returncode != 0:
        print(f"ERROR: {' '.join(args)}\n{result.stdout}\n{result.stderr}")
        sys.exit(1)
    return result.stdout.strip()


def comment_issue(body: str) -> None:
    path = "/tmp/keiyoushi_final_comment.md"
    with open(path, "w", encoding="utf-8") as f:
        f.write(body)
    result = run_raw(
        "gh", "issue", "comment", str(ISSUE), "--repo", REPO,
        "--body-file", path,
    )
    if result.returncode != 0:
        print(
            "COMMENT_WARNING: issue: "
            f"{(result.stderr or result.stdout).strip()}"
        )


def comment_pr(number: int, body: str) -> None:
    path = f"/tmp/keiyoushi_pr_comment_{number}.md"
    with open(path, "w", encoding="utf-8") as f:
        f.write(body)
    result = run_raw(
        "gh", "pr", "comment", str(number), "--repo", REPO,
        "--body-file", path,
    )
    if result.returncode != 0:
        print(
            f"COMMENT_WARNING: PR #{number}: "
            f"{(result.stderr or result.stdout).strip()}"
        )


def pr_state(url: str) -> str:
    return run("gh", "pr", "view", url, "--repo", REPO,
               "--json", "state", "-q", ".state", check=False) or "UNKNOWN"


def pr_mergeable(url: str) -> str:
    return run("gh", "pr", "view", url, "--repo", REPO,
               "--json", "mergeable", "-q", ".mergeable",
               check=False) or "UNKNOWN"


def pr_head(url: str) -> str:
    return run("gh", "pr", "view", url, "--repo", REPO,
               "--json", "headRefOid", "-q", ".headRefOid",
               check=False) or ""


def merge_with_retry(url: str, expected_head: str) -> tuple[bool, str]:
    """Squash-merge une PR deja verifiee par le gate et la revue IA.

    On ne fait pas `update-branch`: cela changerait la tete de la PR apres
    la verification et invaliderait le head_sha du gate. Sans protection de
    branche, GitHub accepte une PR derriere main si elle reste mergeable.
    Un refus est remonte tel quel; on ne retente que le calcul transitoire
    de `mergeable`.
    """
    last_error = "raison inconnue"
    for attempt in range(1, 4):
        result = run_raw(
            "gh", "pr", "merge", "--squash", "--delete-branch",
            "--match-head-commit", expected_head, url, "--repo", REPO,
        )

        state = pr_state(url)
        if state == "MERGED":
            return True, ""
        if result.returncode == 0:
            for _ in range(6):
                state = pr_state(url)
                if state == "MERGED":
                    return True, ""
                if state == "CLOSED":
                    return False, "PR fermee sans etre mergee"
                time.sleep(5)
            last_error = ("merge accepte par gh mais la PR n'est pas "
                          "passee a MERGED apres 30s")
        else:
            if state == "CLOSED":
                return False, "PR fermee sans etre mergee"
            last_error = ((result.stderr or result.stdout).strip()
                          or "refus sans message")
            if pr_mergeable(url) == "UNKNOWN":
                for _ in range(6):
                    time.sleep(10)
                    if pr_mergeable(url) != "UNKNOWN":
                        break
            elif attempt < 3:
                time.sleep(20)

    if pr_mergeable(url) == "UNKNOWN":
        last_error += (" | GitHub rapporte mergeable=UNKNOWN: la tete de la PR "
                       "est desynchronisee de sa branche")
    return False, last_error


def summary_from_handoff() -> str:
    try:
        handoff = json.load(open(HANDOFF, encoding="utf-8"))
        if not isinstance(handoff, dict):
            return ""
        return str(handoff.get("summary_md", ""))
    except (OSError, ValueError):
        return ""


def issue_document() -> str:
    result = run_raw(
        "gh", "issue", "view", str(ISSUE), "--repo", REPO,
        "--json", "body,comments",
    )
    if result.returncode != 0:
        return ""
    try:
        data = json.loads(result.stdout)
    except ValueError:
        return ""
    if not isinstance(data, dict):
        return ""
    return policy.issue_document(data.get("body"), data.get("comments"))


def read_registry() -> str:
    try:
        with open(REGISTRY_FILE, encoding="utf-8") as handle:
            return handle.read()
    except OSError:
        return ""


def cycle_is_complete(pr_list, merged, changes, noops, skipped) -> bool:
    noop_only_cycle = not pr_list and changes == [] and bool(noops)
    all_merged = (
        (bool(pr_list) and len(merged) == len(pr_list))
        or noop_only_cycle
    )
    return all_merged and not skipped


def main() -> None:
    close = False
    handoff = None
    try:
        handoff = json.load(open(HANDOFF, encoding="utf-8"))
        close = (
            handoff.get("close") is True
            if isinstance(handoff, dict) else False
        )
    except (OSError, ValueError):
        pass

    summary = summary_from_handoff()
    changes = (
        handoff.get("changes")
        if isinstance(handoff, dict) else None
    )
    coverage_note = ""
    coverage_deferred: list[str] = []
    coverage_unresolved: list[str] = []
    if close:
        body = issue_document()
        if not body:
            close = False
            coverage_note = (
                "Impossible de prouver que toutes les entrees de l'issue sont "
                "couvertes: lecture de l'issue echouee."
            )
        else:
            coverage_deferred = policy.uncovered_entries(body, summary)
            coverage_unresolved = policy.unresolved_close_entries(
                summary, read_registry(), changes
            )
            if coverage_deferred or coverage_unresolved:
                close = False
                notes = []
                if coverage_deferred:
                    notes.append(
                        f"{len(coverage_deferred)} entree(s) de l'issue "
                        "(body et commentaires de delta) ne figurent pas dans "
                        "la synthese du handoff"
                    )
                if coverage_unresolved:
                    notes.append(
                        f"{len(coverage_unresolved)} verdict(s) non resolu(s) "
                        "(UNKNOWN ou IGNORE sans registre)"
                    )
                coverage_note = "close=true refuse: " + "; ".join(notes) + "."

    try:
        pr_list = json.load(open(PR_LIST_FILE, encoding="utf-8"))
        if not isinstance(pr_list, list):
            pr_list = []
    except (OSError, ValueError):
        pr_list = []

    gate = policy.load_json(REVIEW_FILE)
    ai = policy.load_json(AI_REVIEW_FILE)
    ai_present = os.path.exists(AI_REVIEW_FILE) or AI_REVIEW_REQUIRED
    numbers = [
        pr["number"] for pr in pr_list
        if (
            isinstance(pr, dict)
            and type(pr.get("number")) is int
            and pr["number"] > 0
        )
    ]
    verdicts, review_source, review_errors = policy.effective_review(
        gate, ai, numbers, ai_present=ai_present
    )
    if (
        not isinstance(gate, dict)
        or type(gate.get("gate_version")) is not int
        or gate.get("gate_version") != 1
    ):
        raw = ""
        try:
            with open(REVIEW_FILE, encoding="utf-8", errors="replace") as f:
                raw = f.read(2000)
        except OSError as e:
            raw = f"<non lisible: {e}>"
        print("REVIEW_ERROR: fichier de gate illisible ou invalide\n"
              f"  path={REVIEW_FILE}\n"
              f"  contenu brut: {raw!r}")
    reviewer_model = (
        str(ai.get("reviewer_model") or "")
        if isinstance(ai, dict) and review_source in ("ai", "mixed")
        else ""
    )
    ai_status = load_ai_status()
    ai_status_text = ai_status_detail(ai_status)
    if (
        review_source in ("ai", "mixed")
        and str(ai_status.get("status") or "") == "unavailable"
    ):
        reviewer_label = (
            "gate deterministe + revue IA indisponible "
            "(PASS bloques en HOLD)"
        )
        if ai_status_text:
            reviewer_label += f" ({ai_status_text})"
    elif review_source == "ai":
        reviewer_label = "gate deterministe + revue IA"
        if reviewer_model:
            reviewer_label += f" ({reviewer_model})"
    elif review_source == "mixed":
        reviewer_label = "gate deterministe + revue IA partielle"
        if reviewer_model:
            reviewer_label += f" ({reviewer_model})"
    elif review_source == "fallback":
        reviewer_label = (
            "gate deterministe (revue IA invalide/partielle: "
            "PASS bloques en HOLD)"
        )
        if ai_status_text:
            reviewer_label += f" ({ai_status_text})"
    else:
        reviewer_label = "gate deterministe seul"
        if ai_status_text:
            reviewer_label += f" (revue IA indisponible: {ai_status_text})"

    merged: list[str] = []
    failed: list[str] = []
    held: list[str] = []
    unreviewed: list[str] = []

    for pr in pr_list:
        if not isinstance(pr, dict):
            continue
        num = pr.get("number")
        if type(num) is not int or num <= 0:
            unreviewed.append("- [ ] PR sans numero entier valide dans la PR list")
            continue
        url = str(pr.get("url") or "")
        title = str(pr.get("title") or "")
        v = verdicts.get(num)
        if not isinstance(v, dict):
            unreviewed.append(
                f"- [ ] PR #{num} ({title}) ({url}) - pas de verdict final"
            )
            continue

        verdict = v.get("verdict")
        reason = str(v.get("reason") or "")[:2000]
        if verdict == "PASS":
            expected = str(v.get("head_sha") or "")
            current = pr_head(url) if url else ""
            if not expected:
                unreviewed.append(
                    f"- [ ] PR #{num} ({title}) ({url}) - PASS sans head_sha "
                    f"(sortie de revue incomplete)"
                )
                continue
            if not current or current != expected:
                failed.append(
                    f"- [ ] PR #{num} ({title}) **head change depuis la revue** ({url})\n"
                    f"  Verifie: {expected[:12]} | actuel: {current[:12] or 'inconnu'}"
                )
                comment_pr(num, (
                    f"Revue: **{reviewer_label}** PASS sur `{expected[:12]}`, "
                    f"mais la tete de la PR est maintenant "
                    f"`{current[:12] or 'inconnue'}`.\n\n"
                    f"Merge refuse: relancer le gate et la revue sur la tete "
                    f"actuelle."
                ))
                continue
            ok, merge_reason = merge_with_retry(url, expected)
            if ok:
                merged.append(f"- [x] PR #{num} ({title}) **merged** ({url})")
            else:
                failed.append(
                    f"- [ ] PR #{num} ({title}) **merge echoue** ({url})\n"
                    f"  Raison: {merge_reason}"
                )
        elif verdict == "FAIL":
            failed.append(
                f"- [ ] PR #{num} ({title}) **FAIL** ({url})\n"
                f"  Raison: {reason}"
            )
            comment_pr(num, (
                f"Revue: **{reviewer_label}**\n\n"
                f"Verdict: **FAIL**\n\n"
                f"Raison: {reason}\n\n"
                f"PR laissee ouverte pour revue humaine."
            ))
        elif verdict == "HOLD":
            held.append(
                f"- [ ] PR #{num} ({title}) **HOLD** ({url})\n"
                f"  Raison: {reason}"
            )
            comment_pr(num, (
                f"Revue: **{reviewer_label}**\n\n"
                f"Verdict: **HOLD** (revue humaine requise)\n\n"
                f"Raison: {reason}\n\n"
                f"PR laissee ouverte, aucun merge automatique."
            ))
        else:
            unreviewed.append(
                f"- [ ] PR #{num} ({title}) ({url}) - verdict inconnu: {verdict!r}"
            )

    parts: list[str] = []
    if coverage_note:
        parts.append("## Issue maintenue ouverte")
        parts.append(coverage_note)
        if coverage_deferred:
            parts.extend(
                f"- [ ] {ext}" for ext in coverage_deferred[:100]
            )
            if len(coverage_deferred) > 100:
                parts.append(
                    f"- ... et {len(coverage_deferred) - 100} autre(s)"
                )
        if coverage_unresolved:
            parts.extend(
                f"- [ ] {entry}" for entry in coverage_unresolved[:100]
            )
            if len(coverage_unresolved) > 100:
                parts.append(
                    f"- ... et {len(coverage_unresolved) - 100} autre(s)"
                )
        parts.append("")
    if merged:
        parts.append("## PRs mergees (squash)")
        parts.extend(merged)
        parts.append("")
    if failed:
        parts.append("## PRs a revoir (FAIL / merge echoue)")
        parts.extend(failed)
        parts.append("")
    if held:
        parts.append("## PRs en attente de revue humaine (HOLD)")
        parts.extend(held)
        parts.append("")
    if unreviewed:
        parts.append("## PRs sans verdict")
        parts.extend(unreviewed)
        parts.append("")

    noops = noop_changes()
    if noops:
        parts.append("## Extensions sans changement de code (no-op declare)")
        parts.extend(
            f"- [x] `{item['ext']}` ({item.get('reason') or 'sans reason'})"
            for item in noops
        )
        parts.append("")
    skipped = skipped_changes()
    if skipped:
        parts.append("## Extensions ecartees du cycle (handoff invalide)")
        parts.extend(f"- [ ] {s}" for s in skipped)
        parts.append("")

    parts.append(
        f"**Revue appliquee**: {reviewer_label}. Le gate deterministe reste "
        "la couche de securite (scope, tsc, live probe native, baseUrl "
        "upstream, registre)."
    )
    if review_errors:
        parts.append(
            "**Revue IA (partielle/invalide)**: "
            + "; ".join(review_errors)[:1200]
        )
    if ai_status_text:
        parts.append(f"**Revue IA**: indisponible ({ai_status_text}).")
    parts.append("")

    body = "\n".join(parts).strip()
    if body:
        comment_issue(body + "\n\n" + summary)

    cycle_complete = cycle_is_complete(
        pr_list, merged, changes, noops, skipped
    )
    if close and cycle_complete:
        close_note = (
            f"Issue traitee: toutes les PRs mergees ({reviewer_label} OK)."
            if pr_list
            else "Issue traitee: aucun changement de code requis (no-op documente)."
        )
        run("gh", "issue", "close", str(ISSUE), "--repo", REPO,
            "--comment", close_note)

    print(json.dumps({
        "ok": True,
        "merged": len(merged),
        "failed": len(failed),
        "held": len(held),
        "unreviewed": len(unreviewed),
        "skipped": len(skipped),
        "noops": len(noops),
        "review_source": review_source,
        "reviewer_model": reviewer_model,
        "ai_review_status": ai_status.get("status"),
        "ai_review_reason": ai_status.get("reason"),
        "review_errors": review_errors,
        "issue_closed": bool(close and cycle_complete),
    }, indent=2))


if __name__ == "__main__":
    main()