#!/usr/bin/env bash
set -euo pipefail
: "${RUNNER_TEMP:?Set RUNNER_TEMP to an empty temporary directory}"
test "$(git rev-parse HEAD)" = "${GITHUB_SHA:?}"
node --test tests/*.test.mjs routes/*.test.mjs tests/*.test.cjs
python3 -B .github/release/stage.py "$RUNNER_TEMP/site"
python3 -B .github/release/archive.py "$RUNNER_TEMP"
