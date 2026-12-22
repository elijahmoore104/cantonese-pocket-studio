"""Unit tests for scripts/privacy-check.py.

All synthetic secrets, emails, Drive references, and local paths are built
dynamically at runtime so this test file itself passes gitleaks and
privacy-check.py without any exemptions.
"""

from __future__ import annotations

import base64
import os
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path

REPO_ROOT = Path(__file__).resolve().parent.parent
SCANNER = REPO_ROOT / "scripts" / "privacy-check.py"


def run_scanner(
    args: list[str],
    cwd: Path,
    extra_env: dict[str, str] | None = None,
) -> subprocess.CompletedProcess[str]:
    env = os.environ.copy()
    env.pop("PRIVACY_DENYLIST_B64", None)
    if extra_env:
        env.update(extra_env)
    return subprocess.run(
        [sys.executable, str(SCANNER), *args],
        cwd=str(cwd),
        env=env,
        text=True,
        stdout=subprocess.PIPE,
        stderr=subprocess.PIPE,
        check=False,
    )


class PrivacyCheckTests(unittest.TestCase):
    def test_clean_files_including_tokens_css_and_src_visibility_check_pass(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            (root / "styles").mkdir()
            (root / "src").mkdir()
            (root / "data").mkdir()
            (root / "styles" / "tokens.css").write_text(":root { --c1: #2563eb; }\n", encoding="utf-8")
            (root / "src" / "filter.js").write_text(
                "export const isPrivate = (card) => card.visibility === " + "'private';\n",
                encoding="utf-8",
            )
            (root / "data" / "sample.json").write_text(
                '[{"id":"p1","visibility":"public"}]\n',
                encoding="utf-8",
            )
            result = run_scanner(
                ["--files", "styles/tokens.css", "src/filter.js", "data/sample.json"],
                cwd=root,
            )
            self.assertEqual(result.returncode, 0, msg=result.stdout + result.stderr)
            self.assertIn("PASS: privacy-check scanned 3 file(s) with 0 issues.", result.stdout)

    def test_blocked_files_and_extensions_fail(self) -> None:
        blocked_names = [
            ".env",
            ".privacy-denylist.local",
            "foo.pem",
            "cantonese-vocab-backup.json",
            "export.tsv",
            "dict.csv",
            "secrets.json",
        ]
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            for name in blocked_names:
                (root / name).write_text("placeholder\n", encoding="utf-8")
            result = run_scanner(["--files", *blocked_names], cwd=root)
            self.assertEqual(result.returncode, 1)
            for name in blocked_names:
                self.assertIn(f"FAIL [blocked-file] {name}", result.stdout)

    def test_oversized_file_fails(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            big = root / "large.txt"
            big.write_bytes(b"a" * (250 * 1024 + 1))
            result = run_scanner(["--files", "large.txt"], cwd=root)
            self.assertEqual(result.returncode, 1)
            self.assertIn("FAIL [oversized-file] large.txt", result.stdout)

    def test_secret_patterns_fail_without_leaking_values(self) -> None:
        gh_pat = "ghp_" + "a1B2" * 9
        google_key = "AIza" + "B9" * 17 + "x"
        pem_header = "-----BEGIN " + "RSA PRIVATE KEY-----"
        assigned_key = "api_key = " + '"' + "Zz98" * 6 + '"'
        secret_value = "Zz98" * 6

        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            sample = root / "config.txt"
            sample.write_text(
                "\n".join([gh_pat, google_key, pem_header, assigned_key]) + "\n",
                encoding="utf-8",
            )
            result = run_scanner(["--files", "config.txt"], cwd=root)
            self.assertEqual(result.returncode, 1)
            combined = result.stdout + result.stderr
            self.assertEqual(result.stdout.count("[secret-pattern]"), 4)
            for sensitive in (gh_pat, google_key, pem_header, secret_value):
                self.assertNotIn(sensitive, combined)

    def test_personal_data_rules_and_data_private_card_leak(self) -> None:
        email = "person" + "@" + "example.org"
        drive_url = "https://" + "drive.google.com/file/d/" + "X" * 33 + "/view"
        drive_id_line = "drive_id = " + '"' + "Y" * 33 + '"'
        linux_path = "/home/" + "testuser/docs/file.txt"
        mac_path = "/Users/" + "testuser/Desktop/a.txt"
        win_path = "C:\\" + "Users\\" + "testuser\\Documents\\a.txt"
        android_path = "/storage/" + "emulated/0/Download/a.txt"
        private_json = '{"visibility": ' + '"private"}'

        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            (root / "notes.txt").write_text(
                "\n".join(
                    [email, drive_url, drive_id_line, linux_path, mac_path, win_path, android_path]
                )
                + "\n",
                encoding="utf-8",
            )
            (root / "data").mkdir()
            (root / "data" / "sample.json").write_text(private_json + "\n", encoding="utf-8")

            result = run_scanner(["--files", "notes.txt", "data/sample.json"], cwd=root)
            self.assertEqual(result.returncode, 1)
            combined = result.stdout + result.stderr
            self.assertIn("[email-address] notes.txt:1", result.stdout)
            self.assertIn("[google-drive-ref] notes.txt:2", result.stdout)
            self.assertIn("[google-drive-ref] notes.txt:3", result.stdout)
            self.assertIn("[local-path] notes.txt:4", result.stdout)
            self.assertIn("[local-path] notes.txt:5", result.stdout)
            self.assertIn("[local-path] notes.txt:6", result.stdout)
            self.assertIn("[local-path] notes.txt:7", result.stdout)
            self.assertIn("[private-card-leak] data/sample.json:1", result.stdout)
            for leaked in (email, drive_url, "Y" * 33, "testuser", private_json):
                self.assertNotIn(leaked, combined)

    def test_local_and_env_denylists_redact_entries(self) -> None:
        local_term = "alpha" + "Omega" + "Sentinel"
        env_regex_pattern = "code" + r"\d{4}" + "mark"
        env_match_text = "code" + "4821" + "mark"

        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            denylist_path = root / "custom-list.txt"
            denylist_path.write_text(
                f"# Local comment ignored\n\n{local_term}\nregex:foo_bar_\\d+\n",
                encoding="utf-8",
            )
            note = root / "draft.md"
            note.write_text(
                f"line with {local_term.lower()}\nline with {env_match_text}\n",
                encoding="utf-8",
            )
            env_b64 = base64.b64encode(
                f"# CI comment\nregex:{env_regex_pattern}\n".encode("utf-8")
            ).decode("ascii")

            result = run_scanner(
                ["--denylist-file", str(denylist_path), "--files", "draft.md"],
                cwd=root,
                extra_env={"PRIVACY_DENYLIST_B64": env_b64},
            )
            self.assertEqual(result.returncode, 1)
            combined = result.stdout + result.stderr
            self.assertIn("matched local denylist entry #1 (value redacted)", result.stdout)
            self.assertIn("matched ci-env denylist entry #1 (value redacted)", result.stdout)
            for sensitive in (local_term, local_term.lower(), env_regex_pattern, env_match_text):
                self.assertNotIn(sensitive, combined)

    def test_invalid_env_denylist_exits_2(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            (root / "ok.txt").write_text("clean\n", encoding="utf-8")
            result = run_scanner(
                ["--files", "ok.txt"],
                cwd=root,
                extra_env={"PRIVACY_DENYLIST_B64": "not-valid-base64!!!"},
            )
            self.assertEqual(result.returncode, 2)
            self.assertIn("PRIVACY_DENYLIST_B64", result.stderr)

    def test_staged_mode_scans_index_not_unstaged_working_tree(self) -> None:
        email = "staged" + "@" + "example.org"
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            subprocess.run(["git", "init", "-q"], cwd=str(root), check=True)
            tracked = root / "note.md"
            tracked.write_text("safe staged text\n", encoding="utf-8")
            subprocess.run(["git", "add", "note.md"], cwd=str(root), check=True)

            # Write an unstaged leak; --staged must inspect only the index blob.
            tracked.write_text(f"unstaged {email}\n", encoding="utf-8")
            clean_res = run_scanner(["--staged"], cwd=root)
            self.assertEqual(clean_res.returncode, 0, msg=clean_res.stdout + clean_res.stderr)

            # Stage the leak; --staged must now catch it.
            subprocess.run(["git", "add", "note.md"], cwd=str(root), check=True)
            fail_res = run_scanner(["--staged"], cwd=root)
            self.assertEqual(fail_res.returncode, 1)
            self.assertIn("[email-address] note.md:1", fail_res.stdout)
            self.assertNotIn(email, fail_res.stdout + fail_res.stderr)


if __name__ == "__main__":
    unittest.main()
