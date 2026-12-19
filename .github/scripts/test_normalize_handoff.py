import json
import os
import sys
import tempfile
import unittest
from pathlib import Path
from unittest import mock

sys.path.insert(0, os.path.dirname(__file__))
import normalize_handoff


class NormalizeHandoffTest(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        self.root = Path(self.tmp.name)
        self.workspace = self.root / "workspace"
        self.workspace.mkdir()
        self.target = self.root / "keiyoushi_handoff.json"
        self.env = {
            "HANDOFF_FILE": str(self.target),
            "GITHUB_WORKSPACE": str(self.workspace),
        }

    def write(self, path, payload=None):
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_text(json.dumps(payload or {"close": True, "changes": []}))

    def run_main(self):
        with mock.patch.dict(os.environ, self.env, clear=False):
            return normalize_handoff.main()

    def test_rescues_sibling_hyphen_alias_and_removes_it(self):
        alias = self.root / "keiyoushi-handoff.json"
        self.write(alias)
        self.assertEqual(self.run_main(), 0)
        self.assertTrue(self.target.is_file())
        self.assertEqual(json.loads(self.target.read_text())["close"], True)
        self.assertFalse(alias.exists())

    def test_rescues_workspace_alias_and_removes_it(self):
        alias = self.workspace / "keiyoushi-handoff.json"
        self.write(alias)
        self.assertEqual(self.run_main(), 0)
        self.assertTrue(self.target.is_file())
        self.assertFalse(alias.exists())

    def test_keeps_valid_target_and_cleans_aliases(self):
        self.write(self.target, {"close": False, "changes": []})
        alias = self.workspace / "keiyoushi-handoff.json"
        self.write(alias, {"close": True, "changes": []})
        self.assertEqual(self.run_main(), 0)
        self.assertEqual(json.loads(self.target.read_text())["close"], False)
        self.assertFalse(alias.exists())

    def test_prefers_valid_alias_over_invalid_target(self):
        self.target.write_text("{broken")
        alias = self.root / "keiyoushi-handoff.json"
        self.write(alias)
        self.assertEqual(self.run_main(), 0)
        self.assertEqual(json.loads(self.target.read_text())["close"], True)
        self.assertFalse(alias.exists())

    def test_noop_without_any_handoff(self):
        self.assertEqual(self.run_main(), 0)
        self.assertFalse(self.target.exists())


if __name__ == "__main__":
    unittest.main()
