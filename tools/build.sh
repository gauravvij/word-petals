#!/usr/bin/env bash
# Builds dist/word-petals.zip for YouTube Playables and checks certification limits.
set -euo pipefail
cd "$(dirname "$0")/.."
rm -rf dist && mkdir -p dist
( cd game && zip -q -X -r ../dist/word-petals.zip index.html style.css game.js levels.js daily.js )
echo "Bundle contents:"; unzip -l dist/word-petals.zip
fail=0
for f in game/index.html game/style.css game/game.js game/levels.js game/daily.js; do
  n=$(basename "$f"); s=$(stat -c %s "$f")
  [[ "$n" =~ ^[A-Za-z0-9._-]+$ ]] || { echo "BAD NAME $n"; fail=1; }
  (( s < 30*1024*1024 )) || { echo "FILE TOO BIG $n"; fail=1; }
  (( s < 512*1024 )) || echo "warn: $n over 512 KiB (SHOULD)"
done
total=$(stat -c %s dist/word-petals.zip)
echo "Zip size: $total bytes (limit initial 30 MiB, total 250 MiB)"
grep -nE "https?://" game/game.js game/style.css && { echo "external URL in code"; fail=1; } || true
exit $fail
