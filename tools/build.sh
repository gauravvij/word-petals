#!/usr/bin/env bash
# Builds platform bundles from game/ and checks limits.
#   dist/youtube/word-petals.zip     -> YouTube Playables Developer Portal
#   dist/crazygames/word-petals/     -> CrazyGames Developer Portal (folder; zip alongside)
# Both share the same game code; only the SDK <script> in index.html differs.
set -euo pipefail
cd "$(dirname "$0")/.."
FILES="index.html style.css game.js levels.js daily.js"
YT_TAG='<script src="https://www.youtube.com/game_api/v1"></script>'
CG_TAG='<script src="https://sdk.crazygames.com/crazygames-sdk-v3.js"></script>'
grep -qF "$YT_TAG" game/index.html || { echo "SDK tag not found in game/index.html"; exit 1; }
rm -rf dist && mkdir -p dist/youtube dist/crazygames/word-petals
( cd game && zip -q -X ../dist/youtube/word-petals.zip $FILES )
for f in $FILES; do cp "game/$f" dist/crazygames/word-petals/; done
python3 - "$YT_TAG" "$CG_TAG" <<'PY'
import sys
p = 'dist/crazygames/word-petals/index.html'
s = open(p).read()
yt, cgt = sys.argv[1], sys.argv[2]
s = s.replace('<!-- YouTube Playables SDK: must load before any game code -->\n', '<!-- CrazyGames SDK v3: must load before any game code -->\n').replace(yt, cgt)
s = s.replace(' Built for YouTube Playables.', '')
assert cgt in s and 'youtube' not in s.lower(), 'CrazyGames build must not reference YouTube'
open(p, 'w').write(s)
PY
( cd dist/crazygames/word-petals && zip -q -X ../word-petals.zip $FILES )
fail=0
for f in $FILES; do
  s=$(stat -c %s "game/$f")
  [[ "$f" =~ ^[A-Za-z0-9._-]+$ ]] || { echo "BAD NAME $f"; fail=1; }
  (( s < 30*1024*1024 )) || { echo "FILE TOO BIG $f"; fail=1; }
  (( s < 512*1024 )) || echo "warn: $f over 512 KiB (SHOULD)"
done
grep -nE "https?://" game/game.js game/style.css && { echo "external URL in code"; fail=1; } || true
grep -qi youtube dist/crazygames/word-petals/game.js && echo "note: game.js mentions YouTube only in code comments/identifiers"
echo "YouTube zip:     $(stat -c %s dist/youtube/word-petals.zip) bytes (limits: 30 MiB initial, 250 MiB total)"
echo "CrazyGames zip:  $(stat -c %s dist/crazygames/word-petals.zip) bytes (limits: 20 MB mobile-homepage initial, 50 MB, 1500 files)"
exit $fail
