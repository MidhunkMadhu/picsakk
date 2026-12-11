"""Package the offline editor for Linux and (when run on macOS) macOS."""
import argparse
from pathlib import Path
import platform
import plistlib
import shutil
import subprocess
import tarfile
import tempfile
from xml.etree import ElementTree

root = Path(__file__).resolve().parents[1]
manifest = ElementTree.parse(root / "android/AndroidManifest.xml").getroot()
android_ns = "{http://schemas.android.com/apk/res/android}"
parser = argparse.ArgumentParser(description=__doc__)
parser.add_argument("output", type=Path)
out = parser.parse_args().output.resolve()
portable = out / "Picsakk.html"
if not portable.is_file():
    raise SystemExit("Run build-web.py first.")
with tempfile.TemporaryDirectory() as work:
    tmp = Path(work)
    linux = tmp / "Picsakk"
    linux.mkdir()
    for name in ["launch.sh", "install.sh", "linux_studio.py"]:
        shutil.copy2(root / "desktop" / name, linux / name)
    shutil.copyfile(root / "web/icons/icon-512.png", linux / "icon.png")
    shutil.copyfile(portable, linux / "Studio.html")
    with tarfile.open(out / "Picsakk-Linux.tar.gz", "w:gz") as archive:
        archive.add(linux, arcname=linux.name)
    if platform.system() == "Darwin":
        app = tmp / "Picsakk.app"
        macos = app / "Contents/MacOS"
        res = app / "Contents/Resources"
        macos.mkdir(parents=True)
        res.mkdir()
        plist = dict(CFBundleName="Picsakk", CFBundleDisplayName="Picsakk",
                     CFBundleIdentifier="io.github.midhunkmadhu.picsakk", CFBundleVersion=manifest.attrib[android_ns + "versionCode"],
                     CFBundleShortVersionString=manifest.attrib[android_ns + "versionName"], CFBundleIconFile="Studio.icns",
                     CFBundleExecutable="Picsakk", CFBundlePackageType="APPL",
                     LSMinimumSystemVersion="13.3", NSHighResolutionCapable=True,
                     NSPrincipalClass="NSApplication")
        (app / "Contents/Info.plist").write_bytes(plistlib.dumps(plist))
        shutil.copyfile(portable, res / "Studio.html")
        shutil.copyfile(root / "desktop/icon.icns", res / "Studio.icns")
        for arch in ["arm64", "x86_64"]:
            subprocess.run(["swiftc", "-module-cache-path", str(Path(tempfile.gettempdir()) / "picsakk-swift-cache"),
                            "-target", arch + "-apple-macos12.0", "-O", root / "desktop/Studio.swift",
                            "-o", tmp / arch], check=True)
        subprocess.run(["lipo", "-create", tmp / "arm64", tmp / "x86_64", "-output", macos / "Picsakk"], check=True)
        subprocess.run(["codesign", "--force", "--sign", "-", app], check=True)
        subprocess.run(["codesign", "--verify", "--strict", app], check=True)
        subprocess.run(["ditto", "-c", "-k", "--keepParent", app, out / "Picsakk-macOS.zip"], check=True)
