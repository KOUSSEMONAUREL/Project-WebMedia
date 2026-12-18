#!/usr/bin/env python3
"""Resolve live opencode models at job start. No hardcoded model IDs.

Pipeline:
  1. `opencode models` -> provider models actually served right now
     (live truth; filter on PROVIDER, no positional argument for CLI v2).
  2. models.dev registry -> capabilities (free + tool_call) + context ranking.
  3. Export the top-ranked models to PRIMARY_MODEL / FALLBACK_MODEL /
     FALLBACK3_MODEL / FALLBACK4_MODEL in $GITHUB_ENV and $GITHUB_OUTPUT
     (or stdout as `export K=V` locally), so the separate read-only review
     job reuses the exact chain.
  4. Never smoke-test models and never fail the resolution step: generation
     calls consume the shared free quota, and Gemini must still run when no
     free model is resolved.

The analysis agent and the independent IA review share the same chain:
PRIMARY first, then FALLBACK_MODEL, then Gemini, then the remaining slots.
The deterministic gate still runs first and remains the security layer.
"""

import json
import os
import subprocess
import sys
import urllib.request

PROVIDER = "opencode"
REGISTRY_URL = "https://models.dev/api.json"

ENV_SLOTS = [
    "PRIMARY_MODEL",
    "FALLBACK_MODEL",
    "FALLBACK3_MODEL",
    "FALLBACK4_MODEL",
]

# Qualite modele: famille connue (deepseek v4, glm, ...) en premier, puis
# contexte, puis ordre alphabetique comme dernier recours. Le tri pur par
# contexte faisait remonter des modeles de second plan (grande fenetre, faible
# capacite de raisonnement) devant des modeles plus competents, et le
# debrouillage alphabetique finissait par choisir le propre nom de l'agent.
MODEL_QUALITY_TIER: dict[str, int] = {
    # Tier 0: modeles de reference (raisonnement + tool_call avances)
    "deepseek-v4": 0,
    "deepseek-v4.1": 0,
    "deepseek-v4.1-flash": 0,
    "deepseek-v4-flash": 0,
    "glm-5": 0,
    "glm-5.3": 0,
    "glm-5.3-flash": 0,
    # Tier 1: modeles solides connus
    "big-pickle": 1,
    "flint-40b": 1,
    "mimo-v2.6": 1,
    "nemotron-3.5": 1,
    "nemotron-3-ultra": 1,
    # Tier 2: tout le reste (dernier recours)
}


def model_tier(short: str) -> int:
    for prefix, tier in MODEL_QUALITY_TIER.items():
        if short.startswith(prefix):
            return tier
    return 2


def run(*args: str, timeout: int = 60) -> tuple[int, str]:
    try:
        p = subprocess.run(
            list(args), capture_output=True, text=True, timeout=timeout,
        )
        return p.returncode, (p.stdout or "") + (p.stderr or "")
    except subprocess.TimeoutExpired as e:
        partial = ""
        for stream in (e.stdout, e.stderr):
            if stream:
                partial += stream if isinstance(stream, str) \
                    else stream.decode("utf-8", "replace")
        return 1, f"ERROR: timeout after {timeout}s; partial={partial[-600:]}"
    except OSError as e:
        return 1, f"ERROR: {e}"


def live_ids() -> list[str]:
    rc, out = run("opencode", "models", timeout=60)
    if rc != 0:
        print(f"WARN: `opencode models` failed:\n{out[-500:]}")
        return []
    prefix = f"{PROVIDER}/"
    ids = [
        ln.strip() for ln in out.splitlines()
        if ln.strip().startswith(prefix)
    ]
    # dedup, keep order
    seen: set[str] = set()
    uniq = [i for i in ids if not (i in seen or seen.add(i))]
    print(f"live: {len(uniq)} modeles desservis par {PROVIDER}")
    return uniq


def registry_caps() -> dict[str, int]:
    """Map short model id -> context size, for free + tool_call models only.
    Empty dict when the registry is unreachable (degraded mode: CLI order)."""
    try:
        req = urllib.request.Request(
            REGISTRY_URL, headers={"User-Agent": "webmedia-ci/1.0"},
        )
        with urllib.request.urlopen(req, timeout=30) as r:
            data = json.load(r)
        models = data.get(PROVIDER, {}).get("models", {})
        caps = {}
        for mid, m in models.items():
            cost = m.get("cost", {})
            if cost.get("input", 1) == 0 and cost.get("output", 1) == 0 \
                    and m.get("tool_call") is True:
                caps[mid] = m.get("limit", {}).get("context", 0) or 0
        print(f"registry: {len(caps)} modeles gratuits + tool_call")
        return caps
    except Exception as e:  # noqa: BLE001 - degraded mode must never crash
        print(f"WARN: models.dev injoignable ({e}), ordre CLI seul")
        return {}


def main() -> int:
    ids = live_ids()
    if not ids:
        print(
            "WARN: aucun modele live retourne par opencode; "
            "Gemini prendra le relais",
            flush=True,
        )
        return 0

    caps = registry_caps()

    def key(mid: str) -> tuple[int, int, str]:
        short = mid.split("/", 1)[-1]
        return (
            model_tier(short),
            -caps.get(short, -1),
            mid,
        )

    ids.sort(key=key)
    selected = ids[:len(ENV_SLOTS)]
    print("ordre: qualite (deepseek v4 / glm d'abord), puis contexte, puis nom")
    print("resolution (sans smoke):")
    exports = {
        slot: selected[i]
        for i, slot in enumerate(ENV_SLOTS)
        if i < len(selected)
    }
    for k, v in exports.items():
        print(f"  {k}={v}")

    github_env = os.environ.get("GITHUB_ENV")
    if github_env:
        with open(github_env, "a", encoding="utf-8") as f:
            for k, v in exports.items():
                f.write(f"{k}={v}\n")
        print(f"ecrit dans $GITHUB_ENV ({len(exports)} vars)")

    github_output = os.environ.get("GITHUB_OUTPUT")
    if github_output:
        with open(github_output, "a", encoding="utf-8") as f:
            for k, v in exports.items():
                f.write(f"{k.lower()}={v}\n")
        print(f"ecrit dans $GITHUB_OUTPUT ({len(exports)} vars)")

    if not github_env:
        for k, v in exports.items():
            print(f"export {k}={v}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
