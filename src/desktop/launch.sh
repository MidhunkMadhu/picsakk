#!/bin/sh
set -eu
base=$(CDPATH= cd -- "$(dirname -- "$0")" && pwd)
if python3 "$base/linux_studio.py" --probe 2>/dev/null; then
    exec python3 "$base/linux_studio.py"
fi
uri=$(python3 -c 'from pathlib import Path; import sys; print(Path(sys.argv[1]).as_uri()+"?desktop=1")' "$base/Studio.html")
for browser in google-chrome-stable google-chrome chromium chromium-browser microsoft-edge; do
    if command -v "$browser" >/dev/null 2>&1; then exec "$browser" --app="$uri"; fi
done
exec xdg-open "$uri"
