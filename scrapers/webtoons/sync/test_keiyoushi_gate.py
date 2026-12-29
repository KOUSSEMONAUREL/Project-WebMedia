import json
import os
import sys
import unittest
from unittest import mock

sys.path.insert(0, os.path.dirname(__file__))

import keiyoushi_gate as gate


class NormalizeBaseUrlTest(unittest.TestCase):
    def test_strips_www_and_trailing_slash(self):
        self.assertEqual(
            gate.normalize_base_url("https://www.Example.com/"),
            "https://example.com",
        )

    def test_keeps_scheme(self):
        self.assertEqual(
            gate.normalize_base_url("http://example.com"),
            "http://example.com",
        )


class ScopeTest(unittest.TestCase):
    def test_allowed_paths(self):
        self.assertTrue(gate.is_allowed_path(
            "scrapers/webtoons/definitions/webtoons/fr/foo.ts"))
        self.assertTrue(gate.is_allowed_path(
            "scrapers/webtoons/engine/foo.ts"))
        self.assertTrue(gate.is_allowed_path(gate.REGISTRY))
        self.assertTrue(gate.is_allowed_path(
            "scrapers/webtoons/registry/evidence/all/foo.md"))

    def test_forbidden_paths(self):
        for path in (
            ".github/workflows/keiyoushi-monitor.yml",
            "scrapers/webtoons/sync/keiyoushi_merge.py",
            "scrapers/webtoons/package.json",
            "scrapers/webtoons/tests/gate_scraper.ts",
            "scrapers/webtoons/registry/history/SOURCES_NON_SCRAPPABLES-2026-12-29.md",
            "scrapers/webtoons/registry/evidence/all/../all/foo.md",
        ):
            self.assertFalse(gate.is_allowed_path(path), path)

    def test_registry_mixed_with_code_fails(self):
        files = [
            ("added", gate.REGISTRY),
            ("added", "scrapers/webtoons/definitions/webtoons/fr/foo.ts"),
        ]
        kind, reasons = gate.evaluate_scope(files, [])
        self.assertEqual(kind, "registry")
        self.assertTrue(any("mixes" in reason for reason in reasons))

    def test_paths_outside_handoff_fail(self):
        path = "scrapers/webtoons/definitions/webtoons/fr/foo.ts"
        files = [("added", path)]
        _, reasons = gate.evaluate_scope(files, [{"paths": ["other.ts"]}])
        self.assertTrue(any("outside handoff" in reason for reason in reasons))

    def test_paths_inside_handoff_pass(self):
        path = "scrapers/webtoons/definitions/webtoons/fr/foo.ts"
        files = [("added", path)]
        kind, reasons = gate.evaluate_scope(files, [{"paths": [path]}])
        self.assertEqual(kind, "code")
        self.assertEqual(reasons, [])


class SecurityTest(unittest.TestCase):
    def test_secret_detected(self):
        reasons = gate.scan_added_lines(["const token = 'ghp_" + "a" * 30 + "';"])
        self.assertTrue(any("secret-like" in reason for reason in reasons))

    def test_dangerous_api_detected(self):
        reasons = gate.scan_added_lines(["import { exec } from 'child_process';"])
        self.assertTrue(any("forbidden API" in reason for reason in reasons))

    def test_clean_line_passes(self):
        self.assertEqual(
            gate.scan_added_lines(["const url = 'https://example.com';"]),
            [],
        )

    def test_public_firebase_key_passes(self):
        line = "const key = 'AIzaSyCf2juYah43MfbuEtGndbh08zzC2tN4m8E';"
        self.assertEqual(gate.scan_added_lines([line]), [])

    def test_other_firebase_key_fails(self):
        line = "const key = 'AIzaSyAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA';"
        reasons = gate.scan_added_lines([line])
        self.assertTrue(any("secret-like" in reason for reason in reasons))


class UpstreamTest(unittest.TestCase):
    def test_parse_assignment(self):
        text = 'baseUrl = "https://example.com"\n'
        self.assertEqual(gate.parse_upstream_base_url(text), "https://example.com")

    def test_parse_block(self):
        text = 'baseUrl {\n  "https://example.com"\n}\n'
        self.assertEqual(gate.parse_upstream_base_url(text), "https://example.com")

    def test_missing(self):
        self.assertIsNone(gate.parse_upstream_base_url("name = 'x'"))

    def test_parse_gradle_subdomain_template(self):
        text = '''
        val subdomains = mapOf(
            "pt-BR" to "br",
            "en" to "www",
        )
        subdomains.forEach { (langCode, sub) ->
            source {
                baseUrl = "https://$sub.niadd.com"
            }
        }
        '''
        self.assertEqual(
            gate.parse_upstream_base_url(text), "https://www.niadd.com")

    def test_parse_multi_source_module(self):
        text = '''
        source {
            baseUrl {
                custom("https://saymanhwa.net")
            }
        }
        source {
            name = "Say Comics"
            baseUrl = "https://saycomic.com"
        }
        '''
        self.assertEqual(
            gate.parse_upstream_base_urls(text),
            ["https://saycomic.com", "https://saymanhwa.net"],
        )

    def test_parse_multi_source_dedupes(self):
        text = '''
        source {
            baseUrl = "https://example.com/"
        }
        source {
            baseUrl = "https://www.example.com"
        }
        '''
        self.assertEqual(
            gate.parse_upstream_base_urls(text), ["https://example.com/"])

    def test_fetch_falls_back_to_all_module(self):
        calls = []

        def fake_run(args, **_kwargs):
            calls.append(args[-1])
            if "/src/en/foo/" in args[-1]:
                return mock.Mock(returncode=22, stdout="")
            return mock.Mock(
                returncode=0,
                stdout='baseUrl = "https://foo.example"\n',
            )

        with mock.patch.object(gate, "run", side_effect=fake_run):
            self.assertEqual(
                gate.fetch_upstream_base_urls("en", "foo", "abc"),
                ["https://foo.example"],
            )
        self.assertIn("/src/en/foo/build.gradle.kts", calls[0])
        self.assertIn("/src/all/foo/build.gradle.kts", calls[1])

    def test_fetch_prefers_exact_language_module(self):
        calls = []

        def fake_run(args, **_kwargs):
            calls.append(args[-1])
            return mock.Mock(
                returncode=0,
                stdout='baseUrl = "https://exact.example"\n',
            )

        with mock.patch.object(gate, "run", side_effect=fake_run):
            self.assertEqual(
                gate.fetch_upstream_base_urls("en", "foo", "abc"),
                ["https://exact.example"],
            )
        self.assertEqual(len(calls), 1)


class RegistryTest(unittest.TestCase):
    row = (
        "| `foo` | `foo.example` | IGNORE | Domaine expiré | "
        "Revérifier au prochain audit |"
    )

    @staticmethod
    def json_entry(**overrides):
        entry = {
            "ext": "all/foo",
            "baseUrl": "foo.example",
            "verdict": "IGNORE",
            "summary": "Domaine expire, aucun catalogue.",
            "revival": "Revenification lors du prochain audit.",
            "evidence": "scrapers/webtoons/registry/evidence/all/foo.md",
            "updated": "2026-12-29",
            "issue": 830,
        }
        entry.update(overrides)
        return json.dumps(entry, ensure_ascii=False, separators=(",", ":"))

    @mock.patch.object(gate, "probe_url", return_value="NON (HTTP 404)")
    def test_valid_row_passes(self, _probe):
        verdict, reason, probes = gate.evaluate_registry([self.row], [])
        self.assertEqual(verdict, "PASS")
        self.assertIn("registry", reason)
        self.assertEqual(len(probes or []), 1)

    @mock.patch.object(gate, "probe_url", return_value="NON (HTTP 404)")
    def test_json_entry_passes(self, _probe):
        verdict, reason, probes = gate.evaluate_registry(
            [self.json_entry()], [])
        self.assertEqual(verdict, "PASS", reason)
        self.assertIn("registry", reason)
        self.assertEqual(len(probes or []), 1)

    @mock.patch.object(gate, "probe_url", return_value="NON (HTTP 404)")
    def test_json_modified_entry_is_not_a_removal(self, _probe):
        old = self.json_entry(verdict="UNKNOWN", summary="A verifier.")
        new = self.json_entry()
        verdict, reason, _ = gate.evaluate_registry([new], [old])
        self.assertEqual(verdict, "PASS", reason)

    @mock.patch.object(gate, "probe_url", return_value="NON (HTTP 404)")
    def test_json_missing_revival_fails(self, _probe):
        entry = json.loads(self.json_entry())
        del entry["revival"]
        verdict, reason, _ = gate.evaluate_registry(
            [json.dumps(entry, separators=(",", ":"))], [])
        self.assertEqual(verdict, "FAIL")
        self.assertIn("missing revival condition", reason)

    @mock.patch.object(gate, "probe_url", return_value="NON (HTTP 404)")
    def test_json_evidence_path_mismatch_fails(self, _probe):
        verdict, reason, _ = gate.evaluate_registry(
            [self.json_entry(
                evidence="scrapers/webtoons/registry/evidence/fr/foo.md")],
            [],
        )
        self.assertEqual(verdict, "FAIL")
        self.assertIn("evidence path must be", reason)

    def test_json_invalid_line_fails(self):
        verdict, reason, _ = gate.evaluate_registry(["{not json"], [])
        self.assertEqual(verdict, "FAIL")
        self.assertIn("invalid JSON", reason)

    @mock.patch.object(gate, "probe_url", return_value="NON (HTTP 404)")
    def test_json_bad_verdict_fails(self, _probe):
        verdict, reason, _ = gate.evaluate_registry(
            [self.json_entry(verdict="MAYBE")], [])
        self.assertEqual(verdict, "FAIL")
        self.assertIn("unknown verdict", reason)

    @mock.patch.object(gate, "probe_url", return_value="NON (HTTP 404)")
    def test_json_bad_updated_fails(self, _probe):
        verdict, reason, _ = gate.evaluate_registry(
            [self.json_entry(updated="29/12/2026")], [])
        self.assertEqual(verdict, "FAIL")
        self.assertIn("invalid updated", reason)

    @mock.patch.object(gate, "probe_url", return_value="NON (HTTP 404)")
    def test_json_non_string_field_fails(self, _probe):
        verdict, reason, _ = gate.evaluate_registry(
            [self.json_entry(summary=123)], [])
        self.assertEqual(verdict, "FAIL")
        self.assertIn("summary must be a string", reason)

    def test_multi_language_base_url_template(self):
        text = (
            'listOf("en", "fr", "de").forEach {\n'
            '    source {\n'
            '        baseUrl = "https://www.tappytoon.com/$it"\n'
            '    }\n'
            '}'
        )
        urls = gate.parse_upstream_base_urls(text)
        self.assertIn("https://www.tappytoon.com/en", urls)
        self.assertIn("https://www.tappytoon.com/fr", urls)
        self.assertTrue(
            gate.base_url_matches("https://www.tappytoon.com", urls))
        self.assertFalse(
            gate.base_url_matches("https://example.com", urls))

    def test_mobile_alias_matches_desktop_base_url(self):
        self.assertTrue(gate.base_url_matches(
            "https://www.scan-manga.com",
            ["https://m.scan-manga.com"],
        ))
        self.assertTrue(gate.base_url_matches(
            "https://m.scan-manga.com",
            ["https://www.scan-manga.com"],
        ))

    def test_mobile_alias_requires_same_scheme_and_path(self):
        self.assertFalse(gate.base_url_matches(
            "http://www.scan-manga.com",
            ["https://m.scan-manga.com"],
        ))
        self.assertFalse(gate.base_url_matches(
            "https://www.scan-manga.com/foo",
            ["https://m.scan-manga.com"],
        ))

    def test_unrelated_subdomain_does_not_match(self):
        self.assertFalse(gate.base_url_matches(
            "https://foo.example.com",
            ["https://example.com"],
        ))

    @mock.patch.object(gate, "probe_url", return_value="OUI (Cloudflare)")
    def test_retired_verdict_passes(self, _probe):
        row = (
            "| `foo` | `foo.example` | RETIRÉ | Revu : catalogue 200 | "
            "n/a — source rouverte |"
        )
        verdict, reason, _ = gate.evaluate_registry([row], [])
        self.assertEqual(verdict, "PASS")
        self.assertIn("registry", reason)

    @mock.patch.object(gate, "probe_url", return_value="CHALLENGE (Cloudflare)")
    def test_ignore_on_challenge_fails(self, _probe):
        verdict, reason, _ = gate.evaluate_registry([self.row], [])
        self.assertEqual(verdict, "FAIL")
        self.assertIn("runner blocking", reason)

    def test_missing_row_fails(self):
        verdict, reason, _ = gate.evaluate_registry([], [])
        self.assertEqual(verdict, "FAIL")
        self.assertIn("no registry row", reason)

    @mock.patch.object(gate, "probe_url", return_value="NON (HTTP 404)")
    def test_bad_verdict_fails(self, _probe):
        row = (
            "| `foo` | `foo.example` | MAYBE | evidence | condition |"
        )
        verdict, reason, _ = gate.evaluate_registry([row], [])
        self.assertEqual(verdict, "FAIL")
        self.assertIn("unknown verdict", reason)

    @mock.patch.object(gate, "probe_url", return_value="NON (LiteSpeed)")
    def test_documented_removal_passes(self, _probe):
        added = ["`foo` a été construit le 2026-10-25."]
        verdict, reason, _ = gate.evaluate_registry(added, [self.row])
        self.assertEqual(verdict, "PASS")
        self.assertIn("registry", reason)

    @mock.patch.object(gate, "probe_url", return_value="CHALLENGE (Cloudflare)")
    def test_removal_of_blocked_site_fails(self, _probe):
        added = ["`foo` retiré."]
        verdict, reason, _ = gate.evaluate_registry(added, [self.row])
        self.assertEqual(verdict, "FAIL")
        self.assertIn("still not readable", reason)

    @mock.patch.object(gate, "probe_url", return_value="NON (LiteSpeed)")
    def test_removal_superseded_by_port_passes(self, _probe):
        added = [
            "`foo` a été porté sur `new.example` (voir le cycle).",
            "| `foo` | `new.example` | PORTÉ (#42) | gate live PASS |",
        ]
        verdict, reason, probes = gate.evaluate_registry(added, [self.row])
        self.assertEqual(verdict, "PASS")
        self.assertIn("registry", reason)
        self.assertTrue(any("ported:" in probe for probe in probes or []))

    @mock.patch.object(gate, "probe_url", return_value="CHALLENGE (Cloudflare)")
    def test_removal_superseded_by_unreadable_port_fails(self, _probe):
        added = [
            "`foo` a été porté sur `new.example`.",
            "| `foo` | `new.example` | PORTÉ (#42) | gate live PASS |",
        ]
        verdict, reason, _ = gate.evaluate_registry(added, [self.row])
        self.assertEqual(verdict, "FAIL")
        self.assertIn("ported domain not readable", reason)

    @mock.patch.object(gate, "probe_url", return_value="NON (LiteSpeed)")
    def test_undocumented_removal_fails(self, _probe):
        verdict, reason, _ = gate.evaluate_registry([], [self.row])
        self.assertEqual(verdict, "FAIL")
        self.assertIn("not documented", reason)

    @mock.patch.object(gate, "probe_url", return_value="NON (HTTP 404)")
    def test_modified_row_is_not_a_removal(self, probe):
        added = [
            "| `foo` | `foo.example` | IGNORE | Reconfirmé le 2026-10-31 | "
            "Revérifier au prochain audit |",
        ]
        verdict, reason, _ = gate.evaluate_registry(added, [self.row])
        self.assertEqual(verdict, "PASS")
        self.assertNotIn("not documented", reason)
        self.assertEqual(probe.call_count, 1)

    upstream_row = (
        "| `fr/foo` | `foo.example` | IGNORE | Supprimée upstream | "
        "Le domaine ressert un catalogue lisible |"
    )

    @mock.patch.object(gate, "upstream_module_exists", return_value=False)
    @mock.patch.object(gate, "probe_url", return_value="ERREUR: curl 6")
    def test_upstream_removed_accepts_inconclusive_probe(self, _probe, _up):
        verdict, reason, probes = gate.evaluate_registry(
            [self.upstream_row], [], upstream_sha="14e2239")
        self.assertEqual(verdict, "PASS")
        self.assertIn("upstream absent", " ".join(probes or []))
        _up.assert_called_once()
        self.assertEqual(_up.call_args.args[:2], ("fr", "foo"))

    @mock.patch.object(gate, "upstream_module_exists", return_value=True)
    @mock.patch.object(gate, "probe_url", return_value="ERREUR: curl 6")
    def test_inconclusive_probe_fails_when_upstream_exists(self, _probe, _up):
        verdict, reason, _ = gate.evaluate_registry(
            [self.upstream_row], [], upstream_sha="14e2239")
        self.assertEqual(verdict, "FAIL")
        self.assertIn("probe inconclusive", reason)

    @mock.patch.object(gate, "probe_url", return_value="TIMEOUT")
    def test_inconclusive_probe_fails_without_upstream_sha(self, _probe):
        verdict, reason, _ = gate.evaluate_registry([self.upstream_row], [])
        self.assertEqual(verdict, "FAIL")
        self.assertIn("probe inconclusive", reason)

    @mock.patch.object(gate, "probe_url", return_value="ERREUR: curl 7")
    def test_local_registry_row_skips_probe(self, probe):
        row = (
            "| `all/komga` | `https://127.0.0.1:25600` | IGNORE | "
            "Source auto-hébergée | Une instance publique |"
        )
        verdict, reason, probes = gate.evaluate_registry([row], [])
        self.assertEqual(verdict, "PASS")
        self.assertIn("registry", reason)
        self.assertIn("local", " ".join(probes or []))
        probe.assert_not_called()


class UpstreamModuleTest(unittest.TestCase):
    def test_404_means_absent(self):
        result = mock.Mock(returncode=0, stdout="404")
        with mock.patch.object(gate, "run", return_value=result):
            self.assertFalse(
                gate.upstream_module_exists("fr", "foo", "14e2239"))

    def test_200_means_present(self):
        result = mock.Mock(returncode=0, stdout="200")
        with mock.patch.object(gate, "run", return_value=result):
            self.assertTrue(
                gate.upstream_module_exists("fr", "foo", "14e2239"))

    def test_other_code_is_unknown(self):
        result = mock.Mock(returncode=0, stdout="500")
        with mock.patch.object(gate, "run", return_value=result):
            self.assertIsNone(
                gate.upstream_module_exists("fr", "foo", "14e2239"))

    def test_timeout_is_unknown(self):
        with mock.patch.object(
                gate, "run", side_effect=gate.CommandError("timeout")):
            self.assertIsNone(
                gate.upstream_module_exists("fr", "foo", "14e2239"))

    def test_invalid_components_are_unknown(self):
        self.assertIsNone(gate.upstream_module_exists("../fr", "foo", "abc"))


class DeletionOnlyTest(unittest.TestCase):
    def test_all_removed(self):
        self.assertTrue(gate.is_deletion_only([("removed", "a.ts")]))

    def test_mixed_is_false(self):
        self.assertFalse(gate.is_deletion_only([
            ("removed", "a.ts"), ("modified", "b.ts")]))

    def test_added_is_false(self):
        self.assertFalse(gate.is_deletion_only([("added", "a.ts")]))

    def test_empty_is_false(self):
        self.assertFalse(gate.is_deletion_only([]))


class LiveTest(unittest.TestCase):
    def test_ok(self):
        verdict, _ = gate.classify_live({"status": "OK"})
        self.assertEqual(verdict, "PASS")

    def test_blocked_is_hold(self):
        result = {
            "status": "BLOCKED",
            "probe": {"verdict": "BLOCKED", "detail": "challenge"},
        }
        verdict, _ = gate.classify_live(result)
        self.assertEqual(verdict, "HOLD")

    def test_blocked_keeps_stage_reason(self):
        result = {
            "status": "BLOCKED",
            "stageStatus": "PAGES_EMPTY",
            "probe": {"verdict": "BLOCKED", "detail": "HTTP 403"},
        }
        verdict, reason = gate.classify_live(result)
        self.assertEqual(verdict, "HOLD")
        self.assertIn("PAGES_EMPTY", reason)

    def test_empty_but_alive_fails(self):
        result = {
            "status": "EMPTY",
            "probe": {"verdict": "ALIVE", "detail": "HTTP 200"},
        }
        verdict, _ = gate.classify_live(result)
        self.assertEqual(verdict, "FAIL")

    def test_dead_fails(self):
        result = {
            "status": "DEAD",
            "probe": {"verdict": "DEAD", "detail": "HTTP 404"},
        }
        verdict, _ = gate.classify_live(result)
        self.assertEqual(verdict, "FAIL")

    def test_network_unknown_is_hold(self):
        result = {
            "status": "NETWORK",
            "probe": {"verdict": "UNKNOWN", "detail": "timeout"},
        }
        verdict, _ = gate.classify_live(result)
        self.assertEqual(verdict, "HOLD")

    def test_search_empty_fails(self):
        verdict, _ = gate.classify_live({"status": "SEARCH_EMPTY"})
        self.assertEqual(verdict, "FAIL")


class CliTest(unittest.TestCase):
    def test_parse_prs(self):
        self.assertEqual(gate.parse_prs("530, 531,532"), [530, 531, 532])


if __name__ == "__main__":
    unittest.main()
