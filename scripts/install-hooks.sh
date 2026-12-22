#!/usr/bin/env sh
set -eu

git config core.hooksPath .githooks
chmod +x .githooks/pre-commit

echo "Installed git hooks path: .githooks"
echo "Reminder: add any personal terms to gitignored .privacy-denylist.local (one literal term or regex:<pattern> per line)."
