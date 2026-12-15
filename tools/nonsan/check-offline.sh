#!/usr/bin/env bash
# Run from repository root with the original #70 objects available locally.
# Read restricted fixtures only in a separate local tree, never in the Pages job.
set -euo pipefail
review=$(mktemp -d)
trap 'rm -rf -- "$review"' EXIT
git archive HEAD | tar -x -C "$review"
git archive c60b02129cf1d07f4de142f07aec8fd05fd209f8 .github/review/nonsan routes/nonsan-{hybrid,official,schedule,transit}.test.mjs tools/nonsan | tar -x -C "$review"
cd "$review"
cp tools/nonsan/offline.mjs ./offline.mjs
node --import ./offline.mjs --test tests/*.test.mjs routes/*.test.mjs tests/*.test.cjs routes/*.review.mjs
python3 -B -m unittest discover -s tools/nonsan
