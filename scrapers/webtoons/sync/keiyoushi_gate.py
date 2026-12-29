#!/usr/bin/env python3
"""Deterministic verification gate for keiyoushi PRs.

Reads the PR list (or discovers PRs by issue), checks scope, compiles the
branch, runs targeted live tests, compares the scraper baseUrl with upstream,
and writes a REVIEW_FILE compatible with keiyoushi_merge.py.
"""

import argparse
import ipaddress
import json
import os
import re
import subprocess
import sys
import tempfile
from urllib.parse import urlparse

REPO = os.environ.get("GITHUB_REPOSITORY", "KOUSSEMONAUREL/Project-WebMedia")
ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.dirname(
    os.path.abspath(__file__)))))
TS_DIR = os.path.join(ROOT, "scrapers", "webtoons")
TSC = os.path.join(TS_DIR, "node_modules", ".bin", "tsc")
TSX = os.path.join(TS_DIR, "node_modules", ".bin", "tsx")
REGISTRY = "scrapers/webtoons/registry/sources.jsonl"
REGISTRY_EVIDENCE_RE = re.compile(
    r"^scrapers/webtoons/registry/evidence/[a-z]{2,3}/"
    r"[A-Za-z0-9][A-Za-z0-9_.-]*\.md$"
)
REGISTRY_VERDICTS = ("IGNORE", "UNKNOWN", "BLOCKED", "BUILD", "RETIRE")
REGISTRY_EXT_RE = re.compile(
    r"^[a-z]{2,3}/[A-Za-z0-9][A-Za-z0-9_.-]*$"
)
DEFAULT_REVIEW_FILE = "/tmp/keiyoushi_review.json"
DEFAULT_HANDOFF = "/tmp/keiyoushi_handoff.json"
DEFAULT_PR_LIST = "/tmp/keiyoushi_prs.json"
APP_UA = os.environ.get(
    "APP_UA",
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 "
    "(KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36",
)
PROTECTED = (
    "scrapers/webtoons/sync/keiyoushi_gate.py",
    "scrapers/webtoons/sync/test_keiyoushi_gate.py",
    "scrapers/webtoons/tests/gate_scraper.ts",
)

DEFINITION_RE = re.compile(
    r"^scrapers/webtoons/definitions/webtoons/([^/]+)/([^/]+)\.ts$")
ENGINE_RE = re.compile(r"^scrapers/webtoons/engine/[^/]+\.ts$")

SECRET_RE = (
    re.compile(r"\bghp_[A-Za-z0-9]{20,}\b"),
    re.compile(r"\bgithub_pat_[A-Za-z0-9_]{20,}\b"),
    re.compile(r"\bAKIA[0-9A-Z]{16}\b"),
    re.compile(r"\bAIza[0-9A-Za-z_-]{35}\b"),
    re.compile(r"-----BEGIN [A-Z ]*PRIVATE KEY-----"),
    re.compile(r"\bSUPABASE_SERVICE_ROLE\b"),
    re.compile(r"postgres(?:ql)?://[^ \t]+:[^ \t]+@"),
)

# Firebase Web API keys are public by design and shipped in client code.
# Only explicitly verified public keys may bypass the secret scanner.
PUBLIC_FIREBASE_KEYS = {
    "AIzaSyCf2juYah43MfbuEtGndbh08zzC2tN4m8E",
}

DANGEROUS_RE = (
    re.compile(r"\bchild_process\b"),
    re.compile(r"\bprocess\.env\b"),
    re.compile(r"\beval\s*\("),
    re.compile(r"\bnew\s+Function\b"),
    re.compile(r"from\s+['\"]node:fs['\"]"),
    re.compile(r"from\s+['\"]fs['\"]"),
    re.compile(r"require\(\s*['\"]fs['\"]\s*\)"),
)

CHALLENGE_MARKERS = (
    "/cdn-cgi/challenge-platform/",
    "enable javascript and cookies to continue",
    "window._cf_chl_opt",
    "cf_chl_opt",
    "challenge-form",
    "<title>just a moment...</title>",
)

VERDICTS = ("IGNORE", "UNKNOWN", "BLOCKED", "BUILD", "ADAPT", "REMOVE", "FIX")
RETIRED_VERDICTS = ("RETIRE", "RETIRÉ")


class CommandError(RuntimeError):
    pass


def run(args, cwd=ROOT, timeout=120, env=None, check=False):
    try:
        result = subprocess.run(
            args,
            cwd=cwd,
            capture_output=True,
            text=True,
            timeout=timeout,
            env=env,
        )
    except subprocess.TimeoutExpired as exc:
        raise CommandError(
            f"timeout after {timeout}s: {' '.join(str(a) for a in args)}"
        ) from exc
    if check and result.returncode != 0:
        raise CommandError(
            f"command failed ({result.returncode}): {' '.join(args)}\n"
            f"{result.stdout}\n{result.stderr}"
        )
    return result


def scrubbed_env():
    env = dict(os.environ)
    for key in (
        "GH_TOKEN",
        "GITHUB_TOKEN",
        "GOOGLE_GENERATIVE_AI_API_KEY",
        "SUPABASE_DATABASE_URL",
        "SUPABASE_SERVICE_ROLE_KEY",
        "OPENAI_API_KEY",
        "ANTHROPIC_API_KEY",
    ):
        env.pop(key, None)
    return env


def load_json(path):
    try:
        with open(path, encoding="utf-8") as handle:
            return json.load(handle)
    except (OSError, ValueError):
        return None


def normalize_base_url(url):
    if not url:
        return ""
    if not url.startswith(("http://", "https://")):
        url = "https://" + url
    parsed = urlparse(url)
    host = parsed.netloc.lower()
    if host.startswith("www."):
        host = host[4:]
    path = parsed.path.rstrip("/")
    return f"{parsed.scheme}://{host}{path}"


def is_registry_path(path):
    if path == REGISTRY:
        return True
    return REGISTRY_EVIDENCE_RE.fullmatch(path) is not None


def is_allowed_path(path):
    return bool(
        DEFINITION_RE.match(path)
        or ENGINE_RE.match(path)
        or is_registry_path(path)
    )


def added_lines(diff):
    lines = []
    for line in diff.splitlines():
        if line.startswith("+") and not line.startswith("+++"):
            lines.append(line[1:])
    return lines


def removed_lines(diff):
    lines = []
    for line in diff.splitlines():
        if line.startswith("-") and not line.startswith("---"):
            lines.append(line[1:])
    return lines


def scan_added_lines(lines):
    reasons = []
    for line in lines:
        scanned = line
        for key in PUBLIC_FIREBASE_KEYS:
            scanned = scanned.replace(key, "<public-firebase-key>")
        for pattern in SECRET_RE:
            if pattern.search(scanned):
                reasons.append(f"secret-like value: {pattern.pattern}")
        for pattern in DANGEROUS_RE:
            if pattern.search(line):
                reasons.append(f"forbidden API: {pattern.pattern}")
    return sorted(set(reasons))


def evaluate_scope(files, matched_changes):
    paths = [path for _, path in files]
    reasons = []
    if not paths:
        reasons.append("empty diff")
    bad = [path for path in paths if not is_allowed_path(path)]
    if bad:
        reasons.append("forbidden paths: " + ", ".join(bad))
    registry_paths = [path for path in paths if is_registry_path(path)]
    if registry_paths and len(registry_paths) != len(paths):
        reasons.append("registry PR mixes registry and code paths")
    if matched_changes:
        allowed = set()
        for change in matched_changes:
            allowed.update(change.get("paths", []))
        extra = [path for path in paths if path not in allowed]
        if extra:
            reasons.append("paths outside handoff: " + ", ".join(extra))
    kind = "registry" if registry_paths else "code"
    return kind, reasons


def ext_from_path(path):
    match = DEFINITION_RE.match(path)
    if not match:
        return None
    return match.group(1), match.group(2)


def collect_exts(files, matched_changes):
    found = []
    seen = set()
    for _, path in files:
        parsed = ext_from_path(path)
        if parsed and parsed not in seen:
            seen.add(parsed)
            found.append((parsed[0], parsed[1], path))
    if not found and matched_changes:
        for change in matched_changes:
            ext = str(change.get("ext", "")).split("/")[-1]
            for path in change.get("paths", []):
                parsed = ext_from_path(path)
                if parsed and parsed not in seen:
                    seen.add(parsed)
                    found.append((parsed[0], parsed[1], path))
    return found


def resolve_gradle_base_url(value, text):
    variables = re.findall(r"\$\{?([A-Za-z_][A-Za-z0-9_]*)\}?", value)
    if len(variables) != 1:
        return None
    pairs = re.findall(
        r'["\']([A-Za-z0-9_-]+)["\']\s+to\s+["\']([^"\']+)["\']', text)
    if not pairs:
        return None
    mapping = dict(pairs)
    replacement = mapping.get("en") or pairs[0][1]
    resolved = value.replace(
        "${" + variables[0] + "}", replacement).replace(
        "$" + variables[0], replacement)
    return resolved if resolved.startswith(("http://", "https://")) else None


def parse_upstream_base_urls(text):
    """Toutes les baseUrl declarees par un module gradle multi-sources."""
    urls = []
    for match in re.finditer(
            r'baseUrl\s*=\s*["\']([^"\']+)["\']', text):
        value = match.group(1)
        if "$" in value:
            resolved = resolve_gradle_base_url(value, text)
            if resolved:
                urls.append(resolved)
                continue
            variables = re.findall(
                r"\$\{?([A-Za-z_][A-Za-z0-9_]*)\}?", value)
            if variables == ["it"]:
                list_match = re.search(r"listOf\(([^)]*)\)", text)
                if list_match:
                    for lang in re.findall(
                            r'["\']([^"\']+)["\']', list_match.group(1)):
                        urls.append(
                            value.replace("${it}", lang).replace("$it", lang))
            continue
        if value:
            urls.append(value)
    for block in re.findall(r"baseUrl\s*\{([^}]*)\}", text, re.S):
        for match in re.finditer(
                r'["\'](https?://[^"\']+)["\']', block):
            urls.append(match.group(1))
    seen = set()
    unique = []
    for url in urls:
        normalized = normalize_base_url(url)
        if normalized and normalized not in seen:
            seen.add(normalized)
            unique.append(url)
    return unique


def parse_upstream_base_url(text):
    urls = parse_upstream_base_urls(text)
    return urls[0] if urls else None


def is_mobile_alias(url_a, url_b):
    """Accepte m.example et example/www.example pour un meme chemin."""
    parsed_a = urlparse(url_a)
    parsed_b = urlparse(url_b)
    if parsed_a.scheme != parsed_b.scheme or parsed_a.path != parsed_b.path:
        return False
    host_a = parsed_a.netloc.lower()
    host_b = parsed_b.netloc.lower()
    for mobile, desktop in ((host_a, host_b), (host_b, host_a)):
        if mobile.startswith("m.") and mobile[2:] == desktop:
            return True
    return False


def base_url_matches(actual, expected_urls):
    """Accepte la racine commune d'un module gradle multi-langues."""
    actual_norm = normalize_base_url(actual)
    if not actual_norm or not expected_urls:
        return False
    expected_norms = [normalize_base_url(url) for url in expected_urls]
    if actual_norm in expected_norms:
        return True
    if any(is_mobile_alias(actual_norm, expected) for expected in expected_norms):
        return True
    parsed = urlparse(actual_norm)
    if parsed.path:
        return False
    prefix = actual_norm.rstrip("/") + "/"
    return all(normalize_base_url(url).startswith(prefix)
               for url in expected_urls)


def is_local_host(value):
    text = value.strip().strip("` ").split("+")[0].strip()
    if not text:
        return False
    if "://" not in text:
        text = "http://" + text
    try:
        host = (urlparse(text).hostname or "").lower()
    except ValueError:
        return False
    if not host:
        return False
    if host in ("localhost", "127.0.0.1", "::1", "0.0.0.0") or \
            host.endswith(".local"):
        return True
    try:
        address = ipaddress.ip_address(host)
    except ValueError:
        return False
    return address.is_loopback or address.is_private or address.is_link_local


def fetch_upstream_base_urls(lang, ext, sha):
    """BaseUrls upstream, avec repli sur le module `all/` si besoin.

    Certains modules multi-langues vivent sous `all/<ext>` alors que notre
    port porte une langue precise (`en/mangamulti`). Le module exact reste
    prioritaire; `all/<ext>` n'est lu que si l'exact est absent ou vide.
    """
    languages = [lang] if lang == "all" else [lang, "all"]
    for candidate_lang in languages:
        url = (
            "https://raw.githubusercontent.com/keiyoushi/extensions-source/"
            f"{sha}/src/{candidate_lang}/{ext}/build.gradle.kts"
        )
        result = run(
            ["curl", "-fsSL", "--max-time", "15", "-A", APP_UA, url],
            timeout=20,
        )
        if result.returncode != 0:
            continue
        urls = parse_upstream_base_urls(result.stdout)
        if urls:
            return urls
    return []


def fetch_upstream_base_url(lang, ext, sha):
    urls = fetch_upstream_base_urls(lang, ext, sha)
    return urls[0] if urls else None


def upstream_module_exists(lang, ext, sha):
    """True/False si le module upstream existe au SHA, None si indetermine.

    Un 404 sur le `build.gradle.kts` au commit courant prouve que l'extension
    a ete retiree upstream: cette preuve ne depend ni du DNS ni de la
    reachabilite du site, contrairement a `probe_url`. On l'utilise pour
    accepter un verdict IGNORE dont le domaine ne repond plus depuis le
    runner, sans transformer tout echec DNS transitoire en site mort.
    """
    if not re.fullmatch(r"[A-Za-z0-9_-]+", str(lang)):
        return None
    if not re.fullmatch(r"[A-Za-z0-9_.-]+", str(ext)):
        return None
    if not re.fullmatch(r"[A-Za-z0-9_.-]+", str(sha)):
        return None
    url = (
        "https://raw.githubusercontent.com/keiyoushi/extensions-source/"
        f"{sha}/src/{lang}/{ext}/build.gradle.kts"
    )
    try:
        result = run(
            ["curl", "-sS", "-o", os.devnull, "-w", "%{http_code}",
             "--max-time", "15", "-A", APP_UA, url],
            timeout=20,
        )
    except CommandError:
        return None
    code = (result.stdout or "").strip()
    if code == "200":
        return True
    if code == "404":
        return False
    return None


def probe_url(url):
    if not url:
        return "ERREUR: url vide"
    if not url.startswith(("http://", "https://")):
        url = "https://" + url
    with tempfile.TemporaryDirectory() as tmp:
        headers_file = os.path.join(tmp, "headers")
        body_file = os.path.join(tmp, "body")
        try:
            result = run(
                [
                    "curl", "-sS", "-L", "-4", "--max-time", "15",
                    "-A", APP_UA,
                    "-D", headers_file, "-o", body_file,
                    "-w", "%{http_code}", url,
                ],
                timeout=25,
            )
        except CommandError:
            return "TIMEOUT"
        code = (result.stdout or "").strip()
        headers = ""
        body = ""
        try:
            with open(headers_file, encoding="utf-8", errors="replace") as handle:
                headers = handle.read().lower()
        except OSError:
            pass
        try:
            with open(body_file, encoding="utf-8", errors="replace") as handle:
                body = handle.read(50_000).lower()
        except OSError:
            pass
    if result.returncode == 28:
        return "TIMEOUT"
    if result.returncode != 0 and code in ("", "000"):
        return f"ERREUR: curl {result.returncode}"
    if code == "451" or re.search(r"error code:?\s*1026", f"{headers}\n{body}"):
        return "BLOCK IP (451/1026)"
    if "cf-mitigated: challenge" in headers or any(
            marker in body for marker in CHALLENGE_MARKERS):
        return "CHALLENGE (Cloudflare)"
    if "cloudflare" in headers or "cf-ray" in headers:
        if code and not code.startswith(("2", "3")):
            return f"OUI (Cloudflare, HTTP {code})"
        return "OUI (Cloudflare)"
    server = ""
    for line in headers.splitlines():
        if line.startswith("server:"):
            server = line.split(":", 1)[1].strip()
    if code and not code.startswith(("2", "3")):
        return f"NON (HTTP {code}{', ' + server if server else ''})"
    return f"NON ({server or 'accessible'})"


def classify_live(result):
    if not result:
        return "FAIL", "gate_scraper produced no result"
    status = str(result.get("status", "ERROR"))
    stage_status = str(result.get("stageStatus", status))
    probe = result.get("probe")
    if not isinstance(probe, dict):
        probe = {}
    probe_verdict = str(probe.get("verdict", ""))
    probe_detail = str(probe.get("detail", ""))
    base_url = str(result.get("baseUrl", ""))
    if not probe_verdict and base_url and status != "OK":
        probe_text = probe_url(base_url)
        if probe_text.startswith("CHALLENGE") or probe_text.startswith("BLOCK IP"):
            probe_verdict = "BLOCKED"
        elif probe_text.startswith("TIMEOUT") or probe_text.startswith("ERREUR"):
            probe_verdict = "UNKNOWN"
        elif probe_text.startswith("NON (HTTP 404") or probe_text.startswith("NON (HTTP 410"):
            probe_verdict = "DEAD"
        elif probe_text.startswith("OUI") or probe_text.startswith("NON ("):
            probe_verdict = "ALIVE"
        probe_detail = probe_text

    if status == "OK":
        return "PASS", "live OK"
    if status == "BLOCKED":
        return "HOLD", f"live unverified ({stage_status}): {probe_detail or 'blocked'}"
    if status == "DEAD":
        return "FAIL", f"site dead ({stage_status}): {probe_detail or 'dead'}"
    if status == "NETWORK":
        if probe_verdict == "DEAD":
            return "FAIL", f"site dead ({stage_status}): {probe_detail or status}"
        return "HOLD", f"network failure ({stage_status}): {probe_detail or status}"
    if status in ("EMPTY", "UNKNOWN"):
        if probe_verdict in ("BLOCKED", "UNKNOWN"):
            return "HOLD", f"live unverified ({stage_status}): {probe_detail or status}"
        if probe_verdict == "DEAD":
            return "FAIL", f"site dead ({stage_status}): {probe_detail or status}"
        if probe_verdict == "ALIVE":
            return "FAIL", f"site alive but {stage_status.lower()}: {probe_detail or status}"
        return "HOLD", f"live unverified ({stage_status}): {probe_detail or status}"
    if status in ("SEARCH_EMPTY", "CHAPTERS_EMPTY", "PAGES_EMPTY"):
        return "FAIL", f"live parse failure: {status}"
    return "FAIL", f"live error: {result.get('error') or status}"


def _parse_legacy_row(line):
    stripped = line.strip()
    if not stripped.startswith("|") or "`" not in stripped:
        return None
    cells = [
        cell.strip().replace("\\|", "|")
        for cell in re.split(r"(?<!\\)\|", stripped.strip("|"))
    ]
    if len(cells) < 5:
        return None
    return {
        "format": "legacy",
        "ext": cells[0].strip("` "),
        "domain": cells[1].strip("` "),
        "verdict": _normalize_registry_verdict(cells[2]),
        "evidence": cells[3].strip(),
        "revival": cells[4].strip(),
        "evidence_path": None,
        "raw_data": None,
        "errors": [],
    }


def _normalize_registry_verdict(value):
    normalized = str(value or "").strip().strip("`*_ ").upper()
    for accent, plain in (("É", "E"), ("È", "E"), ("Ê", "E")):
        normalized = normalized.replace(accent, plain)
    for token in (
        "IGNORE", "UNKNOWN", "BLOCKED", "BUILD", "RETIRE",
        "ADAPT", "REMOVE", "FIX",
    ):
        if normalized.startswith(token):
            return token
    return normalized


def _parse_json_registry_line(stripped):
    try:
        data = json.loads(stripped)
    except (TypeError, ValueError) as exc:
        return {
            "format": "json",
            "ext": "",
            "domain": "",
            "verdict": "",
            "evidence": "",
            "revival": "",
            "evidence_path": None,
            "raw_data": None,
            "errors": [f"invalid JSON: {exc}"],
        }
    if not isinstance(data, dict):
        return {
            "format": "json",
            "ext": "",
            "domain": "",
            "verdict": "",
            "evidence": "",
            "revival": "",
            "evidence_path": None,
            "raw_data": None,
            "errors": ["registry line is not a JSON object"],
        }
    return {
        "format": "json",
        "ext": str(data.get("ext") or "").strip(),
        "domain": str(data.get("baseUrl") or "").strip(),
        "verdict": _normalize_registry_verdict(data.get("verdict")),
        "evidence": str(data.get("summary") or "").strip(),
        "revival": str(data.get("revival") or "").strip(),
        "evidence_path": data.get("evidence"),
        "raw_data": data,
        "errors": [],
    }


def parse_registry_rows(lines):
    """Parse JSONL entries and legacy markdown table rows.

    JSONL is the canonical format. Legacy markdown rows stay accepted so a
    historical diff (or a test fixture) can still be evaluated without
    weakening the JSONL schema checks.
    """
    entries = []
    for line in lines:
        stripped = line.strip()
        if not stripped:
            continue
        if stripped.startswith("{"):
            entries.append(_parse_json_registry_line(stripped))
            continue
        legacy = _parse_legacy_row(stripped)
        if legacy is not None:
            entries.append(legacy)
    return entries


def parse_ported_rows(lines):
    """Rows from legacy cycle tables that document a live port."""
    ports = {}
    for line in lines:
        stripped = line.strip()
        if not stripped.startswith("|") or "`" not in stripped:
            continue
        cells = [
            cell.strip().replace("\\|", "|")
            for cell in re.split(r"(?<!\\)\|", stripped.strip("|"))
        ]
        if len(cells) < 4:
            continue
        ext = cells[0].strip("` ")
        verdict = cells[2].strip("` ").upper()
        if ext and verdict.startswith(("PORTÉ", "PORTE", "PORTED")):
            ports[ext] = cells[1].strip("` ")
    return ports


def _registry_entry_errors(entry):
    errors = list(entry.get("errors") or [])
    if entry.get("format") != "json":
        return errors
    ext = entry.get("ext") or ""
    data = entry.get("raw_data") or {}
    for field in ("ext", "baseUrl", "verdict", "summary", "revival", "evidence"):
        if field in data and not isinstance(data.get(field), str):
            errors.append(f"{ext or '<json>'}: {field} must be a string")
    if not REGISTRY_EXT_RE.fullmatch(ext):
        errors.append(f"{ext or '<json>'}: invalid ext field")
    if not entry.get("domain"):
        errors.append(f"{ext or '<json>'}: missing baseUrl")
    evidence_path = entry.get("evidence_path")
    expected_path = (
        f"scrapers/webtoons/registry/evidence/{ext}.md"
        if REGISTRY_EXT_RE.fullmatch(ext) else None
    )
    if not isinstance(evidence_path, str) or not evidence_path:
        errors.append(f"{ext or '<json>'}: missing evidence path")
    elif expected_path and evidence_path != expected_path:
        errors.append(f"{ext}: evidence path must be {expected_path}")
    if not entry.get("evidence") or entry.get("evidence", "").strip().lower() in ("-", "n/a"):
        errors.append(f"{ext or '<json>'}: missing evidence")
    if not entry.get("revival"):
        errors.append(f"{ext or '<json>'}: missing revival condition")
    if "updated" in data:
        updated = data.get("updated")
        if not isinstance(updated, str) or not re.fullmatch(r"20\d\d-\d\d-\d\d", updated):
            errors.append(f"{ext}: invalid updated field")
    if "issue" in data:
        issue = data.get("issue")
        if type(issue) is not int or issue <= 0:
            errors.append(f"{ext}: invalid issue field")
    return errors


def evaluate_registry(added, removed, upstream_sha=None):
    added_rows = parse_registry_rows(added)
    removed_rows = parse_registry_rows(removed)
    if not added_rows and not removed_rows:
        return "FAIL", "no registry row found in diff", None
    ported = parse_ported_rows(added)
    added_exts = {entry.get("ext", "") for entry in added_rows if entry.get("ext")}
    reasons = []
    probes = []
    for entry in added_rows:
        if entry.get("errors"):
            for error in entry["errors"]:
                if error.startswith("invalid JSON") or error.startswith("registry line"):
                    reasons.append(error)
        ext = entry.get("ext") or "<json>"
        domain = entry.get("domain") or ""
        verdict = entry.get("verdict") or ""
        evidence = entry.get("evidence") or ""
        revival = entry.get("revival") or ""
        for error in _registry_entry_errors(entry):
            if error not in reasons:
                reasons.append(error)
        if entry.get("format") == "json" and verdict not in REGISTRY_VERDICTS:
            reasons.append(f"{ext}: unknown verdict {verdict!r}")
        elif entry.get("format") != "json" and verdict not in VERDICTS and verdict not in RETIRED_VERDICTS:
            reasons.append(f"{ext}: unknown verdict {verdict!r}")
        if entry.get("format") != "json":
            if not evidence or evidence.lower() in ("-", "n/a"):
                reasons.append(f"{ext}: missing evidence")
            if not revival:
                reasons.append(f"{ext}: missing revival condition")
        if revival and revival.lower() in ("n/a", "-") and verdict not in RETIRED_VERDICTS:
            reasons.append(f"{ext}: revival condition is {revival!r}")
        host = domain.split("+")[0].strip().strip("` ")
        if host:
            if is_local_host(host):
                probes.append(f"{ext}: local ({host})")
                continue
            probe = probe_url(host)
            probes.append(f"{ext}: {probe}")
            if verdict == "IGNORE" and (
                    probe.startswith("CHALLENGE") or probe.startswith("BLOCK IP")):
                reasons.append(f"{ext}: IGNORE rests on runner blocking ({probe})")
            if verdict in ("BLOCKED", "UNKNOWN") and probe.startswith("OUI"):
                reasons.append(f"{ext}: {verdict} but site responds ({probe})")
            if probe.startswith("TIMEOUT") or probe.startswith("ERREUR"):
                upstream_removed = False
                if upstream_sha and "/" in ext:
                    lang, module = ext.split("/", 1)
                    if upstream_module_exists(lang, module, upstream_sha) is False:
                        upstream_removed = True
                        probes.append(
                            f"{ext}: upstream absent at "
                            f"{str(upstream_sha)[:12]}")
                if not upstream_removed:
                    reasons.append(f"{ext}: probe inconclusive ({probe})")
    for entry in removed_rows:
        if entry.get("errors"):
            continue
        ext = entry.get("ext") or ""
        domain = entry.get("domain") or ""
        host = domain.split("+")[0].strip().strip("` ")
        if ext in added_exts:
            continue
        mentioned = any(
            ext in line or (host and host in line)
            for line in added
            if line.strip() and not line.strip().startswith(("|", "{"))
        )
        if not mentioned:
            reasons.append(f"{ext}: removal not documented in added prose")
        if ext in ported:
            ported_host = ported[ext]
            if is_local_host(ported_host):
                probes.append(f"{ext}: ported local ({ported_host})")
                continue
            probe = probe_url(ported_host)
            probes.append(f"{ext}: ported: {probe}")
            if probe.startswith(("CHALLENGE", "BLOCK IP", "TIMEOUT", "ERREUR")):
                reasons.append(f"{ext}: removed but ported domain not readable ({probe})")
            if probe.startswith(("NON (HTTP 404", "NON (HTTP 410")):
                reasons.append(f"{ext}: removed but ported domain is dead ({probe})")
            continue
        if host:
            if is_local_host(host):
                probes.append(f"{ext}: removed local ({host})")
                continue
            probe = probe_url(host)
            probes.append(f"{ext}: removed: {probe}")
            if probe.startswith(("CHALLENGE", "BLOCK IP", "TIMEOUT", "ERREUR")):
                reasons.append(f"{ext}: removed but site still not readable ({probe})")
            if probe.startswith(("NON (HTTP 404", "NON (HTTP 410")):
                reasons.append(f"{ext}: removed but site is dead ({probe})")
    if reasons:
        return "FAIL", "; ".join(reasons), probes
    return "PASS", "registry structure and probe ok", probes


def git_clean():
    args = ["git", "clean", "-fd"]
    for path in PROTECTED:
        args.extend(["-e", path])
    run(args, timeout=60, check=True)


def prepare_repo():
    run(["git", "fetch", "origin", "main", "--quiet"], timeout=120, check=True)
    run(["git", "checkout", "--detach", "origin/main", "--force"],
        timeout=120, check=True)
    git_clean()


def cleanup_repo():
    run(["git", "checkout", "--detach", "origin/main", "--force"],
        timeout=120, check=True)
    run(["git", "reset", "--hard", "origin/main"], timeout=120, check=True)
    git_clean()


def pr_view(number):
    result = run(
        ["gh", "pr", "view", str(number), "--repo", REPO, "--json",
         "number,title,url,state,isDraft,baseRefName,headRefName,headRefOid,"
         "mergeable,headRepositoryOwner"],
        timeout=60,
    )
    if result.returncode != 0:
        return None, result.stderr.strip() or "gh pr view failed"
    try:
        return json.loads(result.stdout), ""
    except ValueError as exc:
        return None, f"invalid gh pr view JSON: {exc}"


def pr_files(number):
    result = run(
        ["gh", "api", f"repos/{REPO}/pulls/{number}/files", "--paginate",
         "--jq", '.[] | "\\(.status)\\t\\(.filename)"'],
        timeout=60,
    )
    if result.returncode != 0:
        return None, result.stderr.strip() or "gh api files failed"
    files = []
    for line in result.stdout.splitlines():
        if "\t" not in line:
            continue
        status, path = line.split("\t", 1)
        files.append((status.strip(), path.strip()))
    return files, ""


def pr_diff(number):
    result = run(
        ["gh", "pr", "diff", str(number), "--repo", REPO],
        timeout=90,
    )
    if result.returncode != 0:
        return None, result.stderr.strip() or "gh pr diff failed"
    return result.stdout, ""


def is_deletion_only(files):
    """Vrai si la PR ne supprime que des fichiers (cas REMOVE).

    Une suppression ne peut pas etre testee live: le `.ts` n'existe plus.
    On la traite comme une revue manuelle au lieu de lancer la sonde sur un
    chemin absent, qui produirait un FAIL trompeur.
    """
    return bool(files) and all(
        status == "removed" for status, _ in files
    )


def discover_prs(issue):
    result = run(
        ["gh", "pr", "list", "--repo", REPO, "--state", "open",
         "--limit", "100", "--json",
         "number,title,url,headRefName,headRefOid,baseRefName,state"],
        timeout=60,
    )
    if result.returncode != 0:
        raise CommandError(result.stderr.strip() or "gh pr list failed")
    prefix = f"fix/keiyoushi-{issue}-" if issue else "fix/keiyoushi-"
    prs = []
    for item in json.loads(result.stdout):
        if str(item.get("headRefName", "")).startswith(prefix):
            prs.append(item)
    return sorted(prs, key=lambda item: item["number"])


def parse_prs(value):
    return [int(part.strip()) for part in value.split(",") if part.strip()]


def find_matched_changes(paths, handoff):
    if not isinstance(handoff, dict):
        return []
    changes = handoff.get("changes")
    if not isinstance(changes, list):
        return []
    path_set = set(paths)
    matched = []
    for change in changes:
        if not isinstance(change, dict):
            continue
        change_paths = change.get("paths")
        if not isinstance(change_paths, list):
            continue
        if path_set.intersection(change_paths):
            matched.append(change)
    return matched


def count_of(result, key):
    section = result.get(key)
    if isinstance(section, dict):
        value = section.get("count")
        if isinstance(value, int):
            return value
    return None


def ensure_probe_script():
    """Charge la sonde depuis origin/main, independamment de la branche PR.

    Les PRs anciennes peuvent avoir ete creees avant l'ajout de la sonde: le
    gate doit tester leur code avec la sonde de reference, pas echouer sur un
    fichier absent de leur arbre.
    """
    rel = "scrapers/webtoons/tests/gate_scraper.ts"
    result = run(["git", "show", f"origin/main:{rel}"], timeout=30)
    if result.returncode != 0:
        return False
    path = os.path.join(ROOT, rel)
    os.makedirs(os.path.dirname(path), exist_ok=True)
    with open(path, "w", encoding="utf-8") as handle:
        handle.write(result.stdout)
    return True


def run_gate_scraper(path):
    result = run(
        [TSX, "tests/gate_scraper.ts", path],
        cwd=TS_DIR,
        timeout=240,
        env=scrubbed_env(),
    )
    output = (result.stdout or "") + "\n" + (result.stderr or "")
    for line in reversed(output.splitlines()):
        if line.startswith("GATE_JSON:"):
            try:
                data = json.loads(line[len("GATE_JSON:"):])
            except ValueError as exc:
                return {"status": "ERROR", "error": f"invalid GATE_JSON: {exc}"}
            if isinstance(data, dict):
                return data
            return {"status": "ERROR", "error": "GATE_JSON is not an object"}
    return {
        "status": "ERROR",
        "error": f"no GATE_JSON in output: {output[-800:]}",
    }


def process_pr(info, handoff, upstream_sha, live):
    number = info["number"]
    entry = {
        "number": number,
        "verdict": "FAIL",
        "head_sha": info.get("headRefOid", ""),
        "reason": "",
        "checks": {},
    }
    reasons = []
    holds = []
    files, error = pr_files(number)
    if error or files is None:
        entry["reason"] = error or "no files returned"
        return entry
    paths = [path for _, path in files]
    deletion_only = is_deletion_only(files)
    matched = find_matched_changes(paths, handoff)
    kind, scope_reasons = evaluate_scope(files, matched)
    reasons.extend(scope_reasons)

    diff, error = pr_diff(number)
    if error:
        reasons.append(error)
        diff = ""
    security = scan_added_lines(added_lines(diff))
    reasons.extend(security)

    entry["checks"]["paths"] = paths
    entry["checks"]["kind"] = kind
    entry["checks"]["deletion_only"] = deletion_only
    entry["checks"]["scope_ok"] = not scope_reasons
    entry["checks"]["security_ok"] = not security

    if reasons:
        entry["reason"] = "; ".join(reasons)
        return entry

    try:
        prepare_repo()
        checkout = run(
            ["gh", "pr", "checkout", str(number), "--repo", REPO,
             "--detach", "--force"],
            timeout=120,
        )
        if checkout.returncode != 0:
            reasons.append(checkout.stderr.strip() or "gh pr checkout failed")
        else:
            head = run(["git", "rev-parse", "HEAD"], timeout=30).stdout.strip()
            entry["checks"]["head_ok"] = head == info.get("headRefOid")
            if head != info.get("headRefOid"):
                reasons.append(
                    f"head changed: tested {head[:12]}, PR {info.get('headRefOid', '')[:12]}"
                )

        if not reasons and kind == "registry":
            verdict, reason, probes = evaluate_registry(
                added_lines(diff), removed_lines(diff),
                upstream_sha=upstream_sha)
            entry["checks"]["registry_probes"] = probes
            if verdict == "FAIL":
                reasons.append(reason)
            else:
                holds.append("registry PR requires manual review")
                entry["checks"]["registry_ok"] = True

        if not reasons and kind == "code":
            typecheck = run(
                [TSC, "--noEmit"],
                cwd=TS_DIR,
                timeout=180,
                env=scrubbed_env(),
            )
            entry["checks"]["tsc_ok"] = typecheck.returncode == 0
            if typecheck.returncode != 0:
                reasons.append(
                    "tsc failed: "
                    + ((typecheck.stdout or "") + (typecheck.stderr or ""))[-600:].strip()
                )

        exts = collect_exts(files, matched)
        entry["checks"]["exts"] = [f"{lang}/{ext}" for lang, ext, _ in exts]
        if not reasons and kind == "code" and not exts:
            holds.append("no scraper ext found in diff")
        if not reasons and kind == "code" and deletion_only:
            matched_types = {
                change.get("type") for change in matched
                if isinstance(change, dict)
            }
            entry["checks"]["removal_ok"] = matched_types == {"REMOVE"}
            holds.append("scraper removal requires manual review")
        if (not reasons and kind == "code"
                and not deletion_only and not live):
            entry["checks"]["live_skipped"] = True
            holds.append("live checks skipped")

        if (not reasons and kind == "code"
                and live and not deletion_only):
            if not ensure_probe_script():
                reasons.append("gate probe script missing from origin/main")
        if (not reasons and kind == "code"
                and live and not deletion_only):
            for lang, ext, path in exts:
                result = run_gate_scraper(path)
                entry["checks"][f"live_{lang}_{ext}"] = {
                    "status": result.get("status"),
                    "popular": count_of(result, "popular"),
                    "search": count_of(result, "search"),
                    "chapters": count_of(result, "chapters"),
                    "pages": count_of(result, "pages"),
                    "probe": result.get("probe"),
                }
                verdict, reason = classify_live(result)
                if verdict == "FAIL":
                    reasons.append(f"{lang}/{ext}: {reason}")
                elif verdict == "HOLD":
                    holds.append(f"{lang}/{ext}: {reason}")
                expected_urls = fetch_upstream_base_urls(
                    lang, ext, upstream_sha)
                actual = result.get("baseUrl", "")
                expected = expected_urls[0] if expected_urls else None
                entry["checks"][f"base_url_{lang}_{ext}"] = {
                    "upstream": expected,
                    "upstream_candidates": expected_urls,
                    "actual": actual,
                }
                if expected is None:
                    holds.append(f"{lang}/{ext}: upstream baseUrl unavailable")
                elif not base_url_matches(actual, expected_urls):
                    reasons.append(
                        f"{lang}/{ext}: baseUrl mismatch upstream="
                        f"{' | '.join(expected_urls)} ts={actual}"
                    )
    except CommandError as exc:
        reasons.append(str(exc))
    finally:
        try:
            cleanup_repo()
        except CommandError as exc:
            reasons.append(f"cleanup failed: {exc}")

    if reasons:
        entry["verdict"] = "FAIL"
        entry["reason"] = "; ".join(reasons)
    elif holds:
        entry["verdict"] = "HOLD"
        entry["reason"] = "; ".join(holds)
    else:
        entry["verdict"] = "PASS"
        parts = ["scope ok", "tsc ok", "live ok", "baseUrl ok"]
        entry["reason"] = "; ".join(parts)
    return entry


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--issue", type=int)
    parser.add_argument("--prs")
    parser.add_argument("--pr-list", default=DEFAULT_PR_LIST)
    parser.add_argument("--handoff", default=DEFAULT_HANDOFF)
    parser.add_argument("--output", default=DEFAULT_REVIEW_FILE)
    parser.add_argument("--upstream-sha", default=os.environ.get(
        "UPSTREAM_SHA", os.environ.get("HEAD_SHA", "main")))
    parser.add_argument("--no-live", action="store_true")
    args = parser.parse_args()

    if args.prs:
        numbers = parse_prs(args.prs)
        prs = []
        for number in numbers:
            info, error = pr_view(number)
            if error:
                print(f"#{number}: {error}", file=sys.stderr)
                continue
            prs.append(info)
    elif args.issue:
        prs = discover_prs(args.issue)
    else:
        data = load_json(args.pr_list) or []
        prs = []
        for item in data:
            info, error = pr_view(item["number"])
            if error:
                print(f"#{item['number']}: {error}", file=sys.stderr)
                continue
            prs.append(info)

    handoff = load_json(args.handoff)
    if not prs:
        print("No PRs to check.")
        return 0

    entries = []
    for index, info in enumerate(prs, start=1):
        number = info["number"]
        print(f"[{index}/{len(prs)}] #{number} {info.get('title', '')}")
        try:
            entry = process_pr(
                info, handoff, args.upstream_sha, not args.no_live)
        except Exception as exc:
            entry = {
                "number": number,
                "verdict": "FAIL",
                "head_sha": info.get("headRefOid", ""),
                "reason": f"gate crash: {exc}",
                "checks": {},
            }
        entries.append(entry)
        print(f"  -> {entry['verdict']}: {entry['reason']}")

    output_dir = os.path.dirname(args.output)
    if output_dir:
        os.makedirs(output_dir, exist_ok=True)
    with open(args.output, "w", encoding="utf-8") as handle:
        json.dump({"prs": entries, "gate_version": 1}, handle, indent=2)
    counts = {}
    for entry in entries:
        counts[entry["verdict"]] = counts.get(entry["verdict"], 0) + 1
    print(json.dumps({"ok": True, "counts": counts, "output": args.output}, indent=2))
    return 0


if __name__ == "__main__":
    sys.exit(main())
