#!/usr/bin/env python3
"""Deterministic, zero-dependency privacy and secret-leak scanner.

Shared single source of truth for both the local pre-commit hook
(.githooks/pre-commit) and GitHub Actions CI
(.github/workflows/privacy-check.yml).

Never prints matched text, line content, or denylist patterns.
"""

from __future__ import annotations

import argparse
import base64
import binascii
import os
import re
import subprocess
import sys
from dataclasses import dataclass
from pathlib import Path
from typing import Iterable, List, Optional, Sequence, Tuple

MAX_FILE_BYTES = 250 * 1024  # 256,000 bytes

BLOCKED_BASENAMES = frozenset(
    {
        ".env",
        ".privacy-denylist.local",
        ".npmrc",
        ".netrc",
        "id_rsa",
        "id_ed25519",
        "credentials.json",
    }
)

BLOCKED_PREFIXES = (
    ".env.",
    "cantonese-ankidroid",
    "cantonese-vocab-backup",
)

BLOCKED_EXTENSIONS = frozenset(
    {
        ".pem",
        ".key",
        ".p12",
        ".pfx",
        ".jks",
        ".kdbx",
        ".sqlite",
        ".sqlite3",
        ".db",
        ".bak",
        ".tsv",
        ".csv",
        ".u8",
        ".cedict",
        ".apkg",
        ".zip",
        ".tar",
        ".gz",
        ".7z",
    }
)

BLOCKED_NAME_PATTERNS: Tuple[Tuple[str, re.Pattern[str]], ...] = (
    ("service account credentials file", re.compile(r"^service-account.*\.json$", re.IGNORECASE)),
    ("OAuth client secret file", re.compile(r"^client_secret.*\.json$", re.IGNORECASE)),
    ("backup JSON dump", re.compile(r"backup.*\.json$", re.IGNORECASE)),
    (
        "sensitive credential/token/secret file",
        re.compile(r"(?:secret|token|credentials).*\.(?:json|txt|yml|yaml|ini|cfg)$", re.IGNORECASE),
    ),
)

# Constructed dynamically where needed so this scanner never self-triggers.
PEM_PRIVATE_HEADER = "-----BEGIN [A-Z ]*" + "PRIVATE KEY-----"
ANDROID_STORAGE_PREFIX = "/storage/" + "emulated/"

CONTENT_RULES: Tuple[Tuple[str, str, re.Pattern[str]], ...] = (
    (
        "secret-pattern",
        "GitHub token pattern",
        re.compile(r"\b(?:gh[pousr]_[A-Za-z0-9]{20,}|github_pat_[A-Za-z0-9_]{20,})\b"),
    ),
    (
        "secret-pattern",
        "Google API key pattern",
        re.compile(r"\bAIza[0-9A-Za-z_-]{35}\b"),
    ),
    (
        "secret-pattern",
        "Google OAuth access token pattern",
        re.compile(r"\bya29\.[0-9A-Za-z_-]{20,}\b"),
    ),
    (
        "secret-pattern",
        "AWS access key ID pattern",
        re.compile(r"\bAKIA[0-9A-Z]{16}\b"),
    ),
    (
        "secret-pattern",
        "API secret key pattern",
        re.compile(r"\bsk-(?:proj-|ant-)?[A-Za-z0-9_-]{20,}\b"),
    ),
    (
        "secret-pattern",
        "PEM private key header",
        re.compile(PEM_PRIVATE_HEADER),
    ),
    (
        "secret-pattern",
        "hardcoded secret assignment",
        re.compile(
            r"""(?i)\b(?:api[_-]?key|access[_-]?token|auth[_-]?token|client[_-]?secret|private[_-]?key)\b\s*[:=]\s*["'][A-Za-z0-9_./+=-]{16,}["']"""
        ),
    ),
    (
        "email-address",
        "email address",
        re.compile(r"\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b"),
    ),
    (
        "google-drive-ref",
        "Google Workspace URL",
        re.compile(r"https?://(?:drive|docs|sheets|slides)\.google\.com/\S+", re.IGNORECASE),
    ),
    (
        "google-drive-ref",
        "Google Drive URL ID segment",
        re.compile(
            r"(?:file/d/|folders/|document/d/|spreadsheets/d/|presentation/d/|[?&]id=)[A-Za-z0-9_-]{25,44}"
        ),
    ),
    (
        "google-drive-ref",
        "Google Drive/Doc/Sheet/Folder ID assignment",
        re.compile(
            r"""(?i)\b(?:drive|gdrive|gdocs|gsheets|folder|doc|sheet|file)[_-]?id\b\s*[:=]\s*["']?[A-Za-z0-9_-]{25,44}["']?"""
        ),
    ),
    (
        "local-path",
        "POSIX home directory path",
        re.compile(r"(?<![A-Za-z0-9_])/(?:home|Users)/[A-Za-z0-9._-]+/"),
    ),
    (
        "local-path",
        "Windows user directory path",
        re.compile(r"(?<![A-Za-z0-9_])[A-Za-z]:\\Users\\[A-Za-z0-9._-]+"),
    ),
    (
        "local-path",
        "WSL Windows user path",
        re.compile(r"(?<![A-Za-z0-9_])/mnt/[a-z]/Users/[A-Za-z0-9._-]+"),
    ),
    (
        "local-path",
        "Android emulated storage path",
        re.compile(r"(?<![A-Za-z0-9_])" + re.escape(ANDROID_STORAGE_PREFIX)),
    ),
)

PRIVATE_CARD_PATTERN = re.compile(r"""["']visibility["']\s*:\s*["']private["']""")


@dataclass(frozen=True)
class DenylistEntry:
    source: str
    index: int
    pattern: re.Pattern[str]


@dataclass(frozen=True)
class Finding:
    rule_id: str
    path: str
    line: Optional[int]
    message: str


class ConfigError(Exception):
    """Raised when denylist configuration is invalid."""


def run_git(repo_root: Path, args: Sequence[str]) -> bytes:
    proc = subprocess.run(
        ["git", *args],
        cwd=str(repo_root),
        stdout=subprocess.PIPE,
        stderr=subprocess.PIPE,
        check=False,
    )
    if proc.returncode != 0:
        err = proc.stderr.decode("utf-8", errors="replace").strip()
        raise RuntimeError(f"git {' '.join(args)} failed: {err}")
    return proc.stdout


def find_repo_root(start: Path) -> Path:
    proc = subprocess.run(
        ["git", "rev-parse", "--show-toplevel"],
        cwd=str(start),
        stdout=subprocess.PIPE,
        stderr=subprocess.PIPE,
        check=False,
    )
    if proc.returncode == 0:
        return Path(proc.stdout.decode("utf-8", errors="replace").strip())
    return start.resolve()


def parse_denylist_text(text: str, source: str) -> List[DenylistEntry]:
    entries: List[DenylistEntry] = []
    entry_index = 0
    for raw_line in text.splitlines():
        line = raw_line.strip()
        if not line or line.startswith("#"):
            continue
        entry_index += 1
        if line.startswith("regex:"):
            expr = line[len("regex:") :].strip()
            if not expr:
                raise ConfigError(f"Empty regex in {source} denylist entry #{entry_index}.")
            try:
                compiled = re.compile(expr, re.IGNORECASE)
            except re.error as exc:
                raise ConfigError(
                    f"Invalid regex in {source} denylist entry #{entry_index}: {exc.msg}"
                ) from exc
        else:
            compiled = re.compile(re.escape(line), re.IGNORECASE)
        entries.append(DenylistEntry(source=source, index=entry_index, pattern=compiled))
    return entries


def load_denylist(repo_root: Path, explicit_file: Optional[str]) -> List[DenylistEntry]:
    entries: List[DenylistEntry] = []

    if explicit_file is not None:
        denylist_path = Path(explicit_file)
        if not denylist_path.is_file():
            raise ConfigError(f"Denylist file not found: {explicit_file}")
        content = denylist_path.read_text(encoding="utf-8")
        entries.extend(parse_denylist_text(content, "local"))
    else:
        default_path = repo_root / ".privacy-denylist.local"
        if default_path.is_file():
            content = default_path.read_text(encoding="utf-8")
            entries.extend(parse_denylist_text(content, "local"))

    env_b64 = os.environ.get("PRIVACY_DENYLIST_B64", "").strip()
    if env_b64:
        compact = "".join(env_b64.split())
        try:
            decoded_bytes = base64.b64decode(compact, validate=True)
            decoded_text = decoded_bytes.decode("utf-8")
        except (binascii.Error, ValueError, UnicodeDecodeError) as exc:
            raise ConfigError(
                "Invalid PRIVACY_DENYLIST_B64 value (expected valid UTF-8 base64)."
            ) from exc
        entries.extend(parse_denylist_text(decoded_text, "ci-env"))

    return entries


def normalise_posix_path(path_str: str) -> str:
    norm = path_str.replace("\\", "/")
    while norm.startswith("./"):
        norm = norm[2:]
    return norm


def check_blocked_file(posix_path: str) -> Optional[Finding]:
    name = posix_path.rsplit("/", 1)[-1]
    lower = name.lower()

    if lower in BLOCKED_BASENAMES:
        return Finding("blocked-file", posix_path, None, "blocked filename")

    for prefix in BLOCKED_PREFIXES:
        if lower.startswith(prefix):
            return Finding("blocked-file", posix_path, None, "blocked filename prefix")

    suffix = Path(lower).suffix
    if suffix in BLOCKED_EXTENSIONS:
        return Finding("blocked-file", posix_path, None, f"blocked extension ({suffix})")

    for label, pattern in BLOCKED_NAME_PATTERNS:
        if pattern.search(name):
            return Finding("blocked-file", posix_path, None, label)

    return None


def scan_blob(
    posix_path: str,
    data: bytes,
    denylist: Sequence[DenylistEntry],
) -> List[Finding]:
    findings: List[Finding] = []

    blocked = check_blocked_file(posix_path)
    if blocked is not None:
        findings.append(blocked)

    if len(data) > MAX_FILE_BYTES:
        findings.append(
            Finding(
                "oversized-file",
                posix_path,
                None,
                f"file exceeds size limit (size={len(data)} bytes, max={MAX_FILE_BYTES} bytes)",
            )
        )

    # Skip line-by-line text matching for binary files.
    if b"\x00" in data:
        return findings

    text = data.decode("utf-8", errors="replace")
    is_data_path = posix_path.startswith("data/")

    for line_no, line in enumerate(text.splitlines(), start=1):
        for rule_id, label, pattern in CONTENT_RULES:
            for match in pattern.finditer(line):
                matched_len = match.end() - match.start()
                findings.append(
                    Finding(
                        rule_id,
                        posix_path,
                        line_no,
                        f"{label} (value redacted, len={matched_len})",
                    )
                )

        if is_data_path:
            for match in PRIVATE_CARD_PATTERN.finditer(line):
                matched_len = match.end() - match.start()
                findings.append(
                    Finding(
                        "private-card-leak",
                        posix_path,
                        line_no,
                        f"private card visibility in data/ (value redacted, len={matched_len})",
                    )
                )

        for entry in denylist:
            if entry.pattern.search(line):
                findings.append(
                    Finding(
                        "custom-denylist",
                        posix_path,
                        line_no,
                        f"matched {entry.source} denylist entry #{entry.index} (value redacted)",
                    )
                )

    return findings


def list_staged_files(repo_root: Path) -> List[str]:
    raw = run_git(repo_root, ["diff", "--cached", "--name-status", "--diff-filter=ACMR", "-z"])
    if not raw:
        return []
    tokens = [tok.decode("utf-8", errors="surrogateescape") for tok in raw.split(b"\x00") if tok]
    paths: List[str] = []
    i = 0
    while i < len(tokens):
        status = tokens[i]
        i += 1
        if status.startswith(("R", "C")):
            # Rename/copy entries carry old path followed by new path.
            if i + 1 < len(tokens):
                paths.append(tokens[i + 1])
            i += 2
        else:
            if i < len(tokens):
                paths.append(tokens[i])
            i += 1
    return paths


def iter_targets(
    mode: str,
    repo_root: Path,
    explicit_files: Optional[Sequence[str]],
) -> Iterable[Tuple[str, bytes]]:
    if mode == "staged":
        for rel_path in list_staged_files(repo_root):
            posix_path = normalise_posix_path(rel_path)
            blob = run_git(repo_root, ["show", f":{rel_path}"])
            yield posix_path, blob
        return

    if mode == "all":
        raw = run_git(repo_root, ["ls-files", "-z"])
        paths = [tok.decode("utf-8", errors="surrogateescape") for tok in raw.split(b"\x00") if tok]
        for rel_path in paths:
            full_path = repo_root / rel_path
            if not full_path.is_file():
                continue
            posix_path = normalise_posix_path(rel_path)
            yield posix_path, full_path.read_bytes()
        return

    cwd = Path.cwd().resolve()
    for raw_path in explicit_files or ():
        p = Path(raw_path)
        full_path = p if p.is_absolute() else (cwd / p)
        if not full_path.is_file():
            raise ConfigError(f"Target file not found: {raw_path}")
        if p.is_absolute():
            resolved = full_path.resolve()
            try:
                display = normalise_posix_path(str(resolved.relative_to(repo_root.resolve())))
            except ValueError:
                try:
                    display = normalise_posix_path(str(resolved.relative_to(cwd)))
                except ValueError:
                    display = normalise_posix_path(raw_path)
        else:
            display = normalise_posix_path(raw_path)
        yield display, full_path.read_bytes()


def format_finding(finding: Finding) -> str:
    location = f"{finding.path}:{finding.line}" if finding.line is not None else finding.path
    return f"FAIL [{finding.rule_id}] {location} — {finding.message}"


def parse_args(argv: Sequence[str]) -> argparse.Namespace:
    parser = argparse.ArgumentParser(
        description="Deterministic privacy and secret-leak scanner (zero AI, stdlib only)."
    )
    mode_group = parser.add_mutually_exclusive_group()
    mode_group.add_argument(
        "--staged",
        action="store_true",
        help="Scan staged git index blobs.",
    )
    mode_group.add_argument(
        "--all",
        action="store_true",
        help="Scan all tracked files in the repository (default).",
    )
    mode_group.add_argument(
        "--files",
        nargs="+",
        metavar="PATH",
        help="Scan explicit file paths.",
    )
    parser.add_argument(
        "--denylist-file",
        default=None,
        help="Optional path to a local denylist file (defaults to .privacy-denylist.local).",
    )
    return parser.parse_args(argv)


def main(argv: Optional[Sequence[str]] = None) -> int:
    args = parse_args(sys.argv[1:] if argv is None else argv)

    if args.staged:
        mode = "staged"
    elif args.files:
        mode = "files"
    else:
        mode = "all"

    repo_root = find_repo_root(Path.cwd())

    try:
        denylist = load_denylist(repo_root, args.denylist_file)
        scanned = 0
        all_findings: List[Finding] = []
        for posix_path, data in iter_targets(mode, repo_root, args.files):
            scanned += 1
            all_findings.extend(scan_blob(posix_path, data, denylist))
    except ConfigError as exc:
        print(f"ERROR: {exc}", file=sys.stderr)
        return 2
    except (OSError, RuntimeError) as exc:
        print(f"ERROR: {exc}", file=sys.stderr)
        return 2

    if all_findings:
        for finding in all_findings:
            print(format_finding(finding))
        print(f"FAIL: privacy-check found {len(all_findings)} issue(s) across {scanned} file(s).")
        return 1

    print(f"PASS: privacy-check scanned {scanned} file(s) with 0 issues.")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
