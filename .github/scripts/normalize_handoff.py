#!/usr/bin/env python3
"""Recentre un handoff ecrit dans un chemin voisin vers HANDOFF_FILE."""

import json
import os
import shutil
import stat
import sys
from pathlib import Path


def alias_candidates(target):
    names = {target.name}
    if "_" in target.name:
        names.add(target.name.replace("_", "-"))
    if "-" in target.name:
        names.add(target.name.replace("-", "_"))
    roots = [target.parent]
    workspace = os.environ.get("GITHUB_WORKSPACE", "").strip()
    if workspace:
        roots.append(Path(workspace))
    seen = set()
    for root in roots:
        if root in seen:
            continue
        seen.add(root)
        for name in sorted(names):
            candidate = root / name
            if candidate != target:
                yield candidate


def nonempty_regular(path):
    try:
        info = path.lstat()
    except OSError:
        return False
    return stat.S_ISREG(info.st_mode) and info.st_size > 0


def valid_json_object(path):
    try:
        with path.open(encoding="utf-8") as handle:
            return isinstance(json.load(handle), dict)
    except (OSError, ValueError):
        return False


def main():
    raw = os.environ.get("HANDOFF_FILE", "").strip()
    if not raw:
        print("HANDOFF_NORMALIZE: HANDOFF_FILE non defini")
        return 0
    target = Path(raw)
    candidates = list(alias_candidates(target))
    target_ready = nonempty_regular(target) and valid_json_object(target)
    rescue = None
    if not target_ready:
        for candidate in candidates:
            if nonempty_regular(candidate) and valid_json_object(candidate):
                rescue = candidate
                break
        if rescue is None and not nonempty_regular(target):
            for candidate in candidates:
                if nonempty_regular(candidate):
                    rescue = candidate
                    break
    if rescue is not None:
        target.parent.mkdir(parents=True, exist_ok=True)
        tmp = target.with_name(f".{target.name}.tmp.{os.getpid()}")
        shutil.copyfile(rescue, tmp)
        os.replace(tmp, target)
        print(f"HANDOFF_RESCUED from={rescue} to={target}")
        target_ready = nonempty_regular(target)
    if target_ready:
        for candidate in candidates:
            if not nonempty_regular(candidate):
                continue
            try:
                candidate.unlink()
                print(f"HANDOFF_ALIAS_REMOVED path={candidate}")
            except OSError as exc:
                print(
                    f"HANDOFF_ALIAS_KEEP path={candidate} error={exc}",
                    file=sys.stderr,
                )
    return 0


if __name__ == "__main__":
    sys.exit(main())
