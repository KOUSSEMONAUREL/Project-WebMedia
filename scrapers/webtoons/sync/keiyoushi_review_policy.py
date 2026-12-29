#!/usr/bin/env python3
"""Fusion des verdicts du gate deterministe et de la revue IA.

Le gate reste la couche de securite: un FAIL deterministe ne peut jamais
etre transforme en PASS par un modele. La revue IA peut confirmer un PASS,
refuser un PASS, ou debloquer un HOLD uniquement avec une preuve explicite:
live verifie avec des preuves non vides pour un scraper dont le gate a
identifie l'extension, ou registre valide pour une PR registre. Une revue IA
absente fait retomber le pipeline sur le gate; une revue presente mais
invalide ne peut jamais transformer un PASS du gate en merge automatique.
"""

import json
import re

VERDICTS = ("PASS", "FAIL", "HOLD")
GATE_VERSION = 1
AI_REVIEW_VERSION = 1
MAX_REASON = 4000
HEAD_RE = re.compile(r"^[0-9a-fA-F]{40,64}$")
REGISTRY_PATH = "scrapers/webtoons/registry/sources.jsonl"
LEGACY_REGISTRY_PATH = "scrapers/webtoons/SOURCES_NON_SCRAPPABLES.md"


def load_json(path):
    try:
        with open(path, encoding="utf-8") as handle:
            return json.load(handle)
    except (OSError, ValueError):
        return None


ENTRY_STATUSES = (
    "CRITIQUE", "NOUVEAU", "SUPPRIME", "INFORMATIF", "BUILD",
)
SUMMARY_VERDICTS = (
    "BUILD", "ADAPT", "NO_IMPACT", "IGNORE", "KEEP", "DEJA_TRAITE",
    "REMOVE", "REGISTRY_RECHECK", "UNKNOWN",
)
EXT_CELL_RE = re.compile(r"^([a-z]{2,3}/[A-Za-z0-9][A-Za-z0-9_.-]*)$")


def _table_cells(line):
    stripped = line.strip()
    if not stripped.startswith("|"):
        return []
    return [cell.strip() for cell in stripped.strip("|").split("|")]


def _ext_name(cell):
    value = cell.strip().strip("`[]()")
    match = EXT_CELL_RE.fullmatch(value)
    return match.group(1) if match else None


def issue_document(issue_body, comments):
    """Texte de l'issue + commentaires de delta upstream uniquement.

    Les commentaires de synthese ou de cloture ne sont pas des sources
    d'entrees: seuls le body initial et les commentaires commencant par le
    titre produit par le moniteur contiennent un tableau de changements.
    """
    parts = [issue_body] if isinstance(issue_body, str) else []
    if isinstance(comments, list):
        for comment in comments:
            if not isinstance(comment, dict):
                continue
            body = comment.get("body")
            if isinstance(body, str) and body.startswith(
                "## Changements upstream keiyoushi"
            ):
                parts.append(body)
    return "\n\n".join(parts)


def issue_entry_exts(issue_body):
    """Extensions listees dans les tableaux de l'issue, dans l'ordre."""
    if not isinstance(issue_body, str):
        return []
    exts = []
    for line in issue_body.splitlines():
        cells = _table_cells(line)
        if len(cells) < 2:
            continue
        status = cells[0].upper()
        if not any(label in status for label in ENTRY_STATUSES):
            continue
        ext = _ext_name(cells[1])
        if ext and ext not in exts:
            exts.append(ext)
    return exts


def summary_row_verdicts(summary_md):
    """Association extension -> verdict lue dans le tableau de synthese."""
    if not isinstance(summary_md, str):
        return {}
    verdicts = {}
    for line in summary_md.splitlines():
        cells = _table_cells(line)
        if len(cells) < 2:
            continue
        ext = None
        ext_index = None
        for index, cell in enumerate(cells):
            candidate = _ext_name(cell)
            if candidate:
                ext = candidate
                ext_index = index
                break
        if not ext:
            continue
        other_cells = [
            cell for index, cell in enumerate(cells) if index != ext_index
        ]
        if other_cells:
            first = other_cells[0].strip().strip("`*_ ").upper()
            if first in ENTRY_STATUSES:
                other_cells = other_cells[1:]
        verdict = None
        for cell in other_cells:
            token = cell.strip().strip("`*_ ").upper()
            if token in SUMMARY_VERDICTS:
                verdict = token
                break
        if verdict:
            verdicts.setdefault(ext, verdict)
    return verdicts


def summary_entry_exts(summary_md):
    """Extensions citees dans le tableau de synthese du handoff."""
    if not isinstance(summary_md, str):
        return []
    exts = []
    for line in summary_md.splitlines():
        for cell in _table_cells(line):
            ext = _ext_name(cell)
            if ext and ext not in exts:
                exts.append(ext)
    return exts


def uncovered_entries(issue_body, summary_md):
    """Extensions de l'issue absentes de la synthese (donc non traitees)."""
    issued = issue_entry_exts(issue_body)
    documented = set(summary_entry_exts(summary_md))
    return [ext for ext in issued if ext not in documented]


def registry_ignored_exts(registry_md):
    """Extensions du registre portant effectivement un verdict IGNORE.

    Le format canonique est JSONL (une ligne par source). Les tableaux markdown
    restent acceptes pour les fixtures historiques et les anciens diffs.
    """
    if not isinstance(registry_md, str):
        return set()
    exts = set()
    for line in registry_md.splitlines():
        stripped = line.strip()
        if stripped.startswith("{"):
            try:
                entry = json.loads(stripped)
            except (TypeError, ValueError):
                continue
            if not isinstance(entry, dict):
                continue
            ext = _ext_name(str(entry.get("ext") or ""))
            verdict = str(entry.get("verdict") or "").strip().upper()
            if ext and verdict == "IGNORE":
                exts.add(ext)
            continue
        cells = _table_cells(stripped)
        if len(cells) < 2:
            continue
        ext = _ext_name(cells[0])
        if not ext:
            continue
        tokens = [
            cell.strip().strip("`*_ ").upper() for cell in cells[1:]
        ]
        if "IGNORE" in tokens:
            exts.add(ext)
    return exts


def _is_registry_change_path(path):
    value = str(path)
    return value in (REGISTRY_PATH, LEGACY_REGISTRY_PATH)


def _registry_covered(ext, registry_md, changes):
    if ext in registry_ignored_exts(registry_md):
        return True
    if not isinstance(changes, list):
        return False
    return any(
        isinstance(change, dict)
        and str(change.get("ext") or "") == ext
        and any(
            _is_registry_change_path(path)
            for path in (change.get("paths") or [])
        )
        for change in changes
    )


def unresolved_close_entries(summary_md, registry_md, changes):
    """Entrees empechant une cloture honnete: UNKNOWN ou IGNORE non registre."""
    verdicts = summary_row_verdicts(summary_md)
    unresolved = []
    for ext, verdict in verdicts.items():
        if verdict == "UNKNOWN":
            unresolved.append(f"{ext} (UNKNOWN)")
        elif verdict == "IGNORE" and not _registry_covered(
            ext, registry_md, changes
        ):
            unresolved.append(f"{ext} (IGNORE sans registre)")
    return unresolved


def _is_int(value):
    return type(value) is int


def _valid_number(value):
    return _is_int(value) and value > 0


def _valid_head(value):
    return isinstance(value, str) and HEAD_RE.fullmatch(value) is not None


def _entry_map(review, version_key, version):
    """Retourne (entries, errors, bad_numbers) sans coerction de type."""
    errors = []
    bad_numbers = set()
    if not isinstance(review, dict):
        return {}, [f"{version_key}: revue absente ou JSON non-objet"], bad_numbers
    if not _is_int(review.get(version_key)) or review.get(version_key) != version:
        return {}, [
            f"{version_key}={review.get(version_key)!r}, attendu {version}"
        ], bad_numbers
    raw = review.get("prs")
    if not isinstance(raw, list):
        return {}, [f"{version_key}: prs n'est pas une liste"], bad_numbers

    entries = {}
    for index, entry in enumerate(raw):
        if not isinstance(entry, dict):
            errors.append(f"prs[{index}] n'est pas un objet")
            continue
        number = entry.get("number")
        if not _valid_number(number):
            errors.append(
                f"prs[{index}].number doit etre un entier positif, "
                f"recu {number!r}"
            )
            continue
        if number in entries:
            errors.append(f"PR #{number}: verdict duplique")
            bad_numbers.add(number)
            continue
        entries[number] = entry
    return entries, errors, bad_numbers


def gate_entries(gate):
    return _entry_map(gate, "gate_version", GATE_VERSION)[0]


def ai_entries(ai):
    return _entry_map(ai, "review_version", AI_REVIEW_VERSION)[0]


def normalize_numbers(numbers):
    normalized = set()
    for number in numbers:
        if _valid_number(number):
            normalized.add(number)
    return normalized


def validate_ai_entry(ai_entry, gate_entry, number):
    errors = []
    if not isinstance(ai_entry, dict):
        return [f"PR #{number}: verdict IA n'est pas un objet"]
    if not isinstance(gate_entry, dict):
        return [f"PR #{number}: aucun verdict du gate"]

    verdict = ai_entry.get("verdict")
    if verdict not in VERDICTS:
        errors.append(f"PR #{number}: verdict IA inconnu {verdict!r}")

    gate_verdict = gate_entry.get("verdict")
    if gate_verdict not in VERDICTS:
        errors.append(f"PR #{number}: verdict du gate inconnu {gate_verdict!r}")
        return errors

    if ai_entry.get("gate_verdict") != gate_verdict:
        errors.append(
            f"PR #{number}: gate_verdict={ai_entry.get('gate_verdict')!r}, "
            f"gate reel={gate_verdict!r}"
        )

    gate_head = gate_entry.get("head_sha")
    ai_head = ai_entry.get("head_sha")
    if not _valid_head(gate_head):
        errors.append(f"PR #{number}: head_sha du gate invalide")
    if not _valid_head(ai_head):
        errors.append(f"PR #{number}: head_sha IA invalide")
    elif (
        isinstance(ai_head, str)
        and isinstance(gate_head, str)
        and _valid_head(gate_head)
        and ai_head != gate_head
    ):
        errors.append(
            f"PR #{number}: head_sha IA {ai_head[:12]} != gate {gate_head[:12]}"
        )

    reason = ai_entry.get("reason")
    if not isinstance(reason, str) or not reason.strip():
        errors.append(f"PR #{number}: reason IA vide ou non textuelle")
    elif len(reason) > MAX_REASON:
        errors.append(
            f"PR #{number}: reason IA trop longue ({len(reason)} > {MAX_REASON})"
        )

    for key in ("live_verified", "registry_ok"):
        if key in ai_entry and type(ai_entry[key]) is not bool:
            errors.append(f"PR #{number}: {key} doit etre un booleen")
    if "live_evidence" in ai_entry and not isinstance(
        ai_entry.get("live_evidence"), str
    ):
        errors.append(f"PR #{number}: live_evidence doit etre un texte")

    if gate_verdict == "FAIL" and verdict != "FAIL":
        errors.append(
            f"PR #{number}: le gate FAIL ne peut pas devenir {verdict}"
        )

    if gate_verdict == "HOLD" and verdict == "PASS":
        checks = gate_entry.get("checks")
        checks = checks if isinstance(checks, dict) else {}
        kind = checks.get("kind")
        if kind == "registry":
            if not (
                checks.get("registry_ok") is True
                and ai_entry.get("registry_ok") is True
            ):
                errors.append(
                    f"PR #{number}: HOLD registre debloque sans "
                    "checks.registry_ok + registry_ok"
                )
        elif kind == "code":
            exts = checks.get("exts")
            if (
                not isinstance(exts, list)
                or not exts
                or not all(isinstance(ext, str) and ext for ext in exts)
            ):
                errors.append(
                    f"PR #{number}: HOLD code debloque sans extension de "
                    "scraper identifiee par le gate"
                )
            evidence = ai_entry.get("live_evidence")
            if not (
                ai_entry.get("live_verified") is True
                and isinstance(evidence, str)
                and evidence.strip()
            ):
                errors.append(
                    f"PR #{number}: HOLD code debloque sans live_verified "
                    "et live_evidence non vide"
                )
        else:
            errors.append(
                f"PR #{number}: HOLD debloque avec un kind de gate inconnu"
            )

    return errors


def validate_ai_review(ai, gate, numbers):
    errors = []
    gate_map, gate_errors, gate_bad = _entry_map(
        gate, "gate_version", GATE_VERSION
    )
    ai_map, ai_errors, ai_bad = _entry_map(
        ai, "review_version", AI_REVIEW_VERSION
    )
    errors.extend(gate_errors)
    errors.extend(ai_errors)

    expected = normalize_numbers(numbers)
    if not expected:
        errors.append("aucune PR a reviewer")

    missing = sorted(expected - set(ai_map))
    extra = sorted(set(ai_map) - expected)
    if missing:
        errors.append("PRs sans verdict IA: "
                      + ", ".join(f"#{n}" for n in missing))
    if extra:
        errors.append("verdicts IA pour des PRs hors liste: "
                      + ", ".join(f"#{n}" for n in extra))
    if gate_bad:
        errors.append("verdicts du gate dupliques: "
                      + ", ".join(f"#{n}" for n in sorted(gate_bad)))
    if ai_bad:
        errors.append("verdicts IA dupliques: "
                      + ", ".join(f"#{n}" for n in sorted(ai_bad)))

    for number in sorted(expected):
        gate_entry = gate_map.get(number)
        ai_entry = ai_map.get(number)
        if not isinstance(gate_entry, dict) or number in gate_bad:
            errors.append(f"PR #{number}: aucun verdict du gate valide")
            continue
        if not isinstance(ai_entry, dict) or number in ai_bad:
            if number not in ai_map:
                errors.append(f"PR #{number}: aucun verdict IA valide")
            continue
        errors.extend(validate_ai_entry(ai_entry, gate_entry, number))

    return errors


def _synthetic_hold(gate_entry, number, detail):
    reason = f"Revue IA absente ou invalide pour un PASS du gate: {detail}"
    return {
        "number": number,
        "verdict": "HOLD",
        "gate_verdict": gate_entry.get("verdict"),
        "head_sha": gate_entry.get("head_sha", ""),
        "reason": reason[:MAX_REASON],
        "live_verified": False,
        "live_evidence": "",
        "registry_ok": False,
    }


def _fallback_entry(gate_entry, number, detail):
    gate_verdict = gate_entry.get("verdict")
    if gate_verdict in ("FAIL", "HOLD"):
        return gate_entry
    return _synthetic_hold(gate_entry, number, detail)


def _safe_selection(gate_map, gate_bad, expected, detail):
    selected = {}
    for number in sorted(expected):
        gate_entry = gate_map.get(number)
        if not isinstance(gate_entry, dict) or number in gate_bad:
            continue
        if gate_entry.get("verdict") not in VERDICTS:
            continue
        selected[number] = _fallback_entry(gate_entry, number, detail)
    return selected


def effective_review(gate, ai, numbers, ai_present=False):
    """Fusionne les deux couches avec un fallback sur par PR.

    - IA absente: le gate decide, comportement historique.
    - IA presente mais globalement invalide: FAIL/HOLD du gate conserves,
      PASS du gate bloques en HOLD.
    - IA partielle ou invalide sur une PR: cette PR suit le meme fallback,
      les autres verdicts IA valides sont conserves.
    - Erreur structurelle (version, entree non-objet, numero invalide):
      toute la revue IA est invalidee et le fallback s'applique.
    """
    expected = normalize_numbers(numbers)
    gate_map, gate_errors, gate_bad = _entry_map(
        gate, "gate_version", GATE_VERSION
    )
    errors = list(gate_errors)

    if not expected:
        errors.append("aucune PR a reviewer")
        return {}, "gate", errors

    if gate_errors:
        return (
            _safe_selection(
                gate_map, gate_bad, expected, "gate structurellement invalide"
            ),
            "fallback",
            errors,
        )

    if ai is None:
        if not ai_present:
            selected = {
                n: gate_map[n] for n in expected
                if n in gate_map and n not in gate_bad
            }
            return selected, "gate", errors
        detail = "revue IA presente mais illisible"
        errors.append(detail)
        return (
            _safe_selection(gate_map, gate_bad, expected, detail),
            "fallback",
            errors,
        )

    ai_map, ai_errors, ai_bad = _entry_map(
        ai, "review_version", AI_REVIEW_VERSION
    )
    errors.extend(ai_errors)

    global_invalid = (
        not isinstance(ai, dict)
        or not _is_int(ai.get("review_version"))
        or ai.get("review_version") != AI_REVIEW_VERSION
        or not isinstance(ai.get("prs"), list)
    )
    if global_invalid:
        return (
            _safe_selection(
                gate_map, gate_bad, expected, "revue IA globalement invalide"
            ),
            "fallback",
            errors,
        )

    if ai_errors:
        return (
            _safe_selection(
                gate_map, gate_bad, expected, "revue IA structurellement invalide"
            ),
            "fallback",
            errors,
        )

    extra = sorted(set(ai_map) - expected)
    if extra:
        errors.append(
            "verdicts IA hors liste: "
            + ", ".join(f"#{n}" for n in extra)
        )
        return (
            _safe_selection(
                gate_map, gate_bad, expected, "verdicts IA hors liste"
            ),
            "fallback",
            errors,
        )

    selected = {}
    ai_used = 0
    fallback_used = 0
    for number in sorted(expected):
        gate_entry = gate_map.get(number)
        if not isinstance(gate_entry, dict) or number in gate_bad:
            errors.append(f"PR #{number}: aucun verdict du gate valide")
            continue
        if gate_entry.get("verdict") not in VERDICTS:
            errors.append(f"PR #{number}: verdict du gate inconnu")
            continue

        if number in ai_bad:
            detail = "verdict IA duplique"
            errors.append(f"PR #{number}: {detail}")
            selected[number] = _fallback_entry(gate_entry, number, detail)
            fallback_used += 1
            continue

        ai_entry = ai_map.get(number)
        if not isinstance(ai_entry, dict):
            detail = "verdict IA absent"
            errors.append(f"PR #{number}: {detail}")
            selected[number] = _fallback_entry(gate_entry, number, detail)
            fallback_used += 1
            continue

        entry_errors = validate_ai_entry(ai_entry, gate_entry, number)
        if entry_errors:
            errors.extend(entry_errors)
            selected[number] = _fallback_entry(
                gate_entry, number, "; ".join(entry_errors)
            )
            fallback_used += 1
            continue

        selected[number] = ai_entry
        ai_used += 1

    if ai_used and fallback_used:
        source = "mixed"
    elif ai_used:
        source = "ai"
    else:
        source = "fallback"
    return selected, source, errors
