#!/usr/bin/env python3
"""Tests de la condition de cloture du cycle keiyoushi."""

import os
import sys
import unittest

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
os.environ.setdefault("ISSUE_NUMBER", "698")

import keiyoushi_merge as km  # noqa: E402


class TestCycleComplete(unittest.TestCase):
    def test_noop_only_cycle_is_complete(self):
        self.assertTrue(km.cycle_is_complete(
            [], [], [], [{"ext": "webtoons", "reason": "NO_IMPACT"}], [],
        ))

    def test_noop_only_with_claimed_change_is_not_complete(self):
        self.assertFalse(km.cycle_is_complete(
            [], [], [{"ext": "webtoons"}],
            [{"ext": "webtoons", "reason": "NO_IMPACT"}], [],
        ))

    def test_empty_cycle_without_noop_is_not_complete(self):
        self.assertFalse(km.cycle_is_complete([], [], [], [], []))

    def test_all_prs_merged_is_complete(self):
        self.assertTrue(km.cycle_is_complete(
            [{"number": 814}], ["PR #814"], [{"ext": "webtoons"}], [], [],
        ))

    def test_skipped_change_blocks_close(self):
        self.assertFalse(km.cycle_is_complete(
            [], [], [], [{"ext": "webtoons", "reason": "NO_IMPACT"}],
            ["`webtoons` ecarte"],
        ))


if __name__ == "__main__":
    unittest.main()
