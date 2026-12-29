#!/usr/bin/env python3
"""Tests de la validation de handoff de keiyoushi_submit.

L'invariant central: le registre (`registry/sources.jsonl` et ses fiches
evidence) est une decision durable de site, il voyage donc toujours seul dans sa propre PR.
Ces tests verrouillent les deux moities de cette regle.

Lancement: python3 -m unittest discover -s scrapers/webtoons/sync -p 'test_*.py'
"""

import os
import sys
import unittest
from types import SimpleNamespace
from unittest import mock

# `keiyoushi_submit` lit ISSUE_NUMBER a l'import (il est fourni par le runner
# GitHub Actions). On pose une valeur de test pour que le module soit
# importable hors CI; aucune de ces valeurs n'est utilisee par validate_group.
os.environ.setdefault("ISSUE_NUMBER", "0")

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

import keiyoushi_submit as ks  # noqa: E402


REGISTRY = ks.REGISTRY_FILE

# Les chemins des handoffs sont relatifs a la racine du depot, comme en
# production (le runner GitHub Actions s'execute a la racine). Sans cela le
# resultat des tests depend du repertoire d'invocation: depuis
# `scrapers/webtoons/`, `os.path.exists("scrapers/webtoons/...")` echoue et
# tous les tests « registre seul » cassent alors que le code est correct.
REPO_ROOT = os.path.dirname(os.path.dirname(os.path.dirname(
    os.path.dirname(os.path.abspath(__file__)))))


def change(**over):
    """Fixture de handoff complete: les champs absents sont valides par defaut."""
    base = {
        "ext": "all/baobua",
        "type": "REGISTRY_RECHECK",
        "paths": [REGISTRY],
        "commit_msg": "docs: recheck",
        "pr_title": "docs(scrapers): recheck",
        "pr_body": "verdict",
    }
    base.update(over)
    return base


class TestValidateGroup(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls._cwd = os.getcwd()
        os.chdir(REPO_ROOT)

    @classmethod
    def tearDownClass(cls):
        os.chdir(cls._cwd)

    def test_registry_recheck_alone_is_valid(self):
        self.assertEqual(ks.validate_group([change()]), [])

    def test_registry_recheck_rejects_engine_path(self):
        group = [change(paths=[REGISTRY, "scrapers/webtoons/engine/foo.ts"])]
        reasons = ks.validate_group(group)
        self.assertTrue(any("ne peut porter que" in r for _, r in reasons), reasons)

    def test_registry_recheck_accepts_jsonl_and_evidence(self):
        group = [change(ext="all/bookorbit", paths=[
            REGISTRY,
            "scrapers/webtoons/registry/evidence/all/bookorbit.md",
        ])]
        self.assertEqual(ks.validate_group(group), [])

    def test_registry_recheck_requires_jsonl(self):
        group = [change(ext="all/bookorbit", paths=[
            "scrapers/webtoons/registry/evidence/all/bookorbit.md",
        ])]
        reasons = ks.validate_group(group)
        self.assertTrue(any("doit porter" in r for _, r in reasons), reasons)

    def test_registry_recheck_rejects_history(self):
        group = [change(paths=[
            REGISTRY,
            "scrapers/webtoons/registry/history/SOURCES_NON_SCRAPPABLES-2026-12-29.md",
        ])]
        reasons = ks.validate_group(group)
        self.assertTrue(any("ne peut porter que" in r for _, r in reasons), reasons)

    def test_build_may_not_carry_the_registry(self):
        # Le cas inverse du precedent: porter le registre depuis un BUILD
        # ferait relire un verdict de site comme un changement de moteur.
        group = [change(type="BUILD", paths=[REGISTRY])]
        reasons = ks.validate_group(group)
        self.assertTrue(any("seul REGISTRY_RECHECK" in r for _, r in reasons),
                        reasons)

    def test_build_may_not_carry_registry_evidence(self):
        group = [change(type="BUILD", paths=[
            "scrapers/webtoons/registry/evidence/all/bookorbit.md",
        ])]
        reasons = ks.validate_group(group)
        self.assertTrue(any("seul REGISTRY_RECHECK" in r for _, r in reasons),
                        reasons)

    def test_unknown_type_is_rejected(self):
        group = [change(type="NOPE")]
        reasons = ks.validate_group(group)
        self.assertTrue(any("type inconnu" in r for _, r in reasons), reasons)

    def test_missing_file_is_rejected(self):
        group = [change(paths=["does/not/exist.md"])]
        reasons = ks.validate_group(group)
        self.assertTrue(any("absents du disque" in r for _, r in reasons), reasons)

    def test_remove_deleted_tracked_file_is_valid(self):
        # Un REMOVE supprime le .ts dans l'arbre de travail: le chemin est
        # absent du disque mais reste present dans HEAD. C'est le cas normal,
        # pas une typo, et il doit passer la validation.
        group = [change(type="REMOVE", paths=["does/not/exist.ts"])]
        with mock.patch.object(ks, "path_in_head", return_value=True):
            self.assertEqual(ks.validate_group(group), [])

    def test_remove_missing_untracked_file_is_rejected(self):
        group = [change(type="REMOVE", paths=["does/not/exist.ts"])]
        with mock.patch.object(ks, "path_in_head", return_value=False):
            reasons = ks.validate_group(group)
        self.assertTrue(any("absents de HEAD" in r for _, r in reasons), reasons)

    def test_remove_still_present_file_is_rejected(self):
        # Un REMOVE qui ne supprime rien produirait une PR vide: on le dit
        # avant de creer la branche.
        group = [change(type="REMOVE", paths=["README.md"])]
        reasons = ks.validate_group(group)
        self.assertTrue(any("toujours present" in r for _, r in reasons), reasons)

    def test_empty_paths_is_rejected(self):
        # Sans chemin, le commit n'aurait rien a porter: la PR serait vide.
        group = [change(paths=[])]
        reasons = ks.validate_group(group)
        self.assertTrue(any("aucun fichier liste" in r for _, r in reasons),
                        reasons)

    def test_registry_not_grouped_with_scraper(self):
        group = [change(), change(ext="all/x", type="BUILD",
                                  paths=["a/b.ts"])]
        reasons = ks.validate_group(group)
        self.assertTrue(any("groupe avec un autre" in r for _, r in reasons),
                        reasons)


class TestSplitAndTitle(unittest.TestCase):
    def test_registry_is_split_from_scrapers(self):
        changes = [
            change(ext="all/baobua"),
            change(ext="all/ono"),
            change(ext="all/japscan", type="BUILD", paths=["scrapers/a.ts"]),
        ]
        groups = ks.split_registry_changes(changes)
        registry_groups = [g for g in groups
                           if ks.is_registry_group(g)]
        self.assertEqual(len(registry_groups), 1)
        self.assertEqual(len(registry_groups[0]), 2)
        self.assertEqual(len(groups), 2)

    def test_single_registry_title_uses_agent_pr_title(self):
        # Une seule entree: l'agent redige un titre qui nomme le verdict.
        group = [change(ext="all/ono", pr_title="docs: ono is alive")]
        self.assertEqual(ks.group_title(group), "docs: ono is alive")

    def test_multi_registry_title_lists_exts(self):
        title = ks.group_title([change(ext="all/baobua"),
                                change(ext="all/ono")])
        self.assertEqual(
            title,
            "docs(scrapers): update non-scrapable registry for "
            "baobua, ono")

    def test_registry_label_keeps_registry_scope(self):
        label = ks.registry_label([change(ext="all/ono")])
        self.assertTrue(label.startswith("SOURCES_NON_SCRAPPABLES"), label)
        self.assertIn("ono", label)

    def test_registry_label_refuses_scraper_group(self):
        with self.assertRaises(ValueError):
            ks.registry_label([change(type="BUILD", paths=["scrapers/a.ts"])])


class TestNoops(unittest.TestCase):
    def test_noop_is_normalized_and_kept_out_of_changes(self):
        handoff = {
            "noops": [{
                "ext": "all/webtoons",
                "reason": "NO_IMPACT: notre .ts n'implemente pas les filtres",
            }]
        }
        changes = [change(ext="pawchive", type="ADAPT",
                          paths=["scrapers/webtoons/definitions/webtoons/all/pawchive.ts"])]
        noops, problems = ks.normalize_noops(handoff, changes)
        self.assertEqual(problems, [])
        self.assertEqual(noops, [{
            "ext": "webtoons",
            "reason": "NO_IMPACT: notre .ts n'implemente pas les filtres",
        }])

    def test_noop_overlapping_a_change_is_rejected(self):
        handoff = {
            "noops": [{"ext": "webtoons", "reason": "NO_IMPACT: filtre"}]
        }
        changes = [change(ext="webtoons", type="ADAPT",
                          paths=["scrapers/webtoons/definitions/webtoons/all/webtoons.ts"])]
        noops, problems = ks.normalize_noops(handoff, changes)
        self.assertEqual(noops, [])
        self.assertTrue(any("a la fois" in p for p in problems), problems)

    def test_noop_requires_a_reason(self):
        noops, problems = ks.normalize_noops(
            {"noops": [{"ext": "webtoons"}]}, []
        )
        self.assertEqual(noops, [])
        self.assertTrue(any("sans reason" in p for p in problems), problems)

    def test_noops_must_be_a_list(self):
        noops, problems = ks.normalize_noops({"noops": {}}, [])
        self.assertEqual(noops, [])
        self.assertTrue(any("n'est pas une liste" in p for p in problems), problems)

    def test_no_diff_reason_points_to_noops(self):
        reason = ks.no_diff_reason("webtoons", [change(
            ext="webtoons", type="ADAPT",
            paths=["scrapers/webtoons/definitions/webtoons/all/webtoons.ts"],
        )])
        self.assertIn("ADAPT", reason)
        self.assertIn("aucun diff", reason)
        self.assertIn("noops", reason)


class TestMergedResubmit(unittest.TestCase):
    def test_next_free_branch_skips_existing_prs(self):
        def fake_run(*args, check=True):
            head = args[args.index("--head") + 1]
            return "1" if head.endswith("-r2") else "0"

        with mock.patch.object(ks, "run", side_effect=fake_run):
            self.assertEqual(
                ks.next_free_branch("fix/keiyoushi-568-kagane"),
                "fix/keiyoushi-568-kagane-r3",
            )

    def test_has_changes_vs_main_detects_modified_and_untracked(self):
        with mock.patch.object(
            ks.subprocess, "run",
            return_value=SimpleNamespace(returncode=0, stdout="?? a.ts\n"),
        ):
            self.assertTrue(ks.has_changes_vs_main(["a.ts"]))
        with mock.patch.object(
            ks.subprocess, "run",
            return_value=SimpleNamespace(returncode=0, stdout=""),
        ):
            self.assertFalse(ks.has_changes_vs_main(["a.ts"]))

    def test_has_staged_changes_reads_diff_exit_code(self):
        with mock.patch.object(
            ks.subprocess, "run",
            return_value=SimpleNamespace(returncode=1),
        ):
            self.assertTrue(ks.has_staged_changes(["a.ts"]))
        with mock.patch.object(
            ks.subprocess, "run",
            return_value=SimpleNamespace(returncode=0),
        ):
            self.assertFalse(ks.has_staged_changes(["a.ts"]))


if __name__ == "__main__":
    unittest.main()