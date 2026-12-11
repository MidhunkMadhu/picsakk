"""Refresh the static site cache and build a portable offline edition."""
import argparse
import base64
import hashlib
import json
from pathlib import Path
import re
import zipfile
from xml.etree import ElementTree

root = Path(__file__).resolve().parents[1]
dist = root / "web"
parser = argparse.ArgumentParser(description=__doc__)
parser.add_argument("output", type=Path)
out = parser.parse_args().output.resolve()
out.mkdir(parents=True, exist_ok=True)

def data_url(path, mime):
    return "data:" + mime + ";base64," + base64.b64encode(path.read_bytes()).decode("ascii")

html = (dist / "index.html").read_text()
manifest = ElementTree.parse(root / "android/AndroidManifest.xml").getroot()
version = manifest.attrib["{http://schemas.android.com/apk/res/android}versionName"]
if f'<meta name="application-version" content="{version}">' not in html:
    raise SystemExit("The web and Android release versions must match.")

# Cache names include the bytes of every resource. Caching is atomic per release.
resources = sorted(p for p in dist.rglob("*") if p.is_file() and p.name not in {"sw.js", ".DS_Store"})
fingerprint = hashlib.sha256()
paths = []
for path in resources:
    name = "./" + path.relative_to(dist).as_posix()
    paths.append(name)
    fingerprint.update(name.encode())
    fingerprint.update(hashlib.sha256(path.read_bytes()).digest())
cache_name = "picsakk-" + fingerprint.hexdigest()[:20]
worker = """const cacheName = CACHE_NAME;
const assets = ASSETS;
self.addEventListener('install', event => {
  event.waitUntil(caches.open(cacheName).then(cache => cache.addAll(assets)));
});
self.addEventListener('activate', event => {
  event.waitUntil(caches.keys().then(keys => Promise.all(keys
    .filter(key => key.startsWith('picsakk-') && key !== cacheName)
    .map(key => caches.delete(key)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', event => {
  const request = event.request;
  if (request.method !== 'GET' || new URL(request.url).origin !== self.location.origin) return;
  event.respondWith(caches.open(cacheName).then(async cache => {
    const cached = await cache.match(request);
    if (cached) return cached;
    if (request.mode === 'navigate') {
      const index = await cache.match(new URL('./index.html', self.location.href));
      if (index) return index;
    }
    return fetch(request);
  }));
});
"""
(dist / "sw.js").write_text(worker.replace("CACHE_NAME", json.dumps(cache_name)).replace("ASSETS", json.dumps(paths, indent=2)))
with zipfile.ZipFile(out / "Picsakk-Web.zip", "w", zipfile.ZIP_DEFLATED) as archive:
    for path in [*resources, dist / "sw.js"]:
        archive.write(path, path.relative_to(dist))

font_urls = {"./" + p.relative_to(dist).as_posix(): data_url(p, "font/woff2") for p in (dist / "fonts").glob("*.woff2")}
credits = "\n\n".join(p.read_text() for p in sorted((dist / "fonts/licenses").glob("*.txt")))
modules = []
for name in ["collage", "dimensions", "font-catalog", "text-runs", "symbols", "backgrounds","effects", "render", "crop-editor", "collage-editor", "background-editor", "project", "pdf", "powerpoint", "save", "draft","brand", "selection", "text-clipboard", "surface", "export-panel", "window-controls", "app"]:
    js = (dist / (name + ".js")).read_text()
    js = re.sub(r"import\s*\{([^}]+)\}\s*from\s*'\./([\w-]+)\.js';",
                lambda m: "const {" + m[1] + "} = module_" + m[2].replace("-", "_") + ";", js)
    symbols = re.findall(r"^export (?:async )?(?:function|const) (\w+)", js, re.M)
    js = re.sub(r"^export ", "", js, flags=re.M)
    if name == "font-catalog":
        js = "const embedded = " + json.dumps(font_urls) + ";\n" + js.replace("new URL(path, import.meta.url)", "embedded[path]")
    if name == "app":
        js = "const embeddedCredits = " + json.dumps(credits) + ";\n" + js
    modules.append("const module_" + name.replace("-", "_") + " = (()=>{\n" + js + "\nreturn {" + ", ".join(symbols) + "};\n})();")
html = html.replace('<link rel="manifest" href="./manifest.webmanifest">', "")
html = html.replace('./icons/icon-192.png', data_url(dist / "icons/icon-192.png", "image/png"))
html = html.replace('<link rel="stylesheet" href="./style.css">', '<style>\n' + (dist / "style.css").read_text() + '\n</style>')
vendor_path = "vendor/pptxgen.bundle.js"
vendor = (dist / vendor_path).read_text().replace("</script", "<\\/script")
notices = (dist / "vendor/notices.txt").read_text()
html = html.replace(f'<script src="./{vendor_path}"></script>',
                    "<script>/*" + notices.replace("*/", "* /") + "*/\n" + vendor + "\n</script>")
html = html.replace('<script type="module" src="./app.js"></script>', '<script type="module">\n' + '\n'.join(modules).replace('</script', '<\\/script') + '\n</script>')
(out / "Picsakk.html").write_text(html)
# Keep the former file URL usable for existing browser drafts and bookmarks.
(out / "Studio.html").write_text(html)
print(f"Built {len(paths)} cached resources and a {len(html.encode()) / 1048576:.1f} MiB portable editor.")
