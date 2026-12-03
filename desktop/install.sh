#!/bin/sh
set -eu
src=$(CDPATH= cd -- "$(dirname -- "$0")" && pwd)
base=${XDG_DATA_HOME:-"$HOME/.local/share"}
dest="$base/picsakk"
mkdir -p "$dest" "$base/applications"
install -m 644 "$src/Studio.html" "$src/linux_studio.py" "$src/icon.png" "$dest/"
install -m 755 "$src/launch.sh" "$dest/"
python3 - "$base/applications/picsakk.desktop" "$dest" <<'PY'
import sys
from pathlib import Path
path, root = sys.argv[1:]
def quote(value):
    value = value.replace('\\', '\\\\').replace('"', '\\"').replace('$', '\\$').replace(chr(96), '\\' + chr(96)).replace('%', '%%')
    return '"' + value.replace('\\', '\\\\') + '"'
Path(path).write_text('[Desktop Entry]\nType=Application\nName=Picsakk\nExec=' + quote(root+'/launch.sh') + '\nIcon=' + root + '/icon.png\nTerminal=false\nCategories=Graphics;Publishing;\n', encoding='utf-8')
PY
echo 'Installed Picsakk in your applications menu.'
