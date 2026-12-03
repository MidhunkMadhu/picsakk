"""Build and verify a local sideload APK using a JDK and Android SDK build tools."""
import argparse
import os
from pathlib import Path
import shutil
import subprocess
import tempfile
import zipfile

root = Path(__file__).resolve().parents[1]
parser = argparse.ArgumentParser(description=__doc__)
parser.add_argument("--jdk", type=Path, required=True)
parser.add_argument("--tools", type=Path, required=True)
parser.add_argument("--platform", type=Path, required=True, help="Path to android.jar")
parser.add_argument("--output", type=Path, required=True, help="Release directory containing Picsakk.html")
args = parser.parse_args()
out = args.output.resolve()
jdk = args.jdk.resolve() / "bin"
tools = args.tools.resolve()
jar = args.platform.resolve()
keydir = root / ".android-local"
keydir.mkdir(mode=0o700, exist_ok=True)
key = keydir / "development.p12"
def run(*parts):
    subprocess.run([str(x) for x in parts], check=True)

if not key.exists():
    run(jdk / "keytool", "-genkeypair", "-keystore", key, "-alias", "studio-dev", "-storepass", "android",
        "-keypass", "android", "-keyalg", "RSA", "-keysize", "3072", "-validity", "10000",
        "-dname", "CN=Picsakk Local Development")
    os.chmod(key, 0o600)
with tempfile.TemporaryDirectory() as work:
    tmp = Path(work)
    for name in ("classes", "dex", "res/drawable-nodpi", "assets"):
        (tmp / name).mkdir(parents=True)
    shutil.copyfile(root / "dist/icons/icon-192.png", tmp / "res/drawable-nodpi/icon.png")
    shutil.copyfile(out / "Picsakk.html", tmp / "assets/Studio.html")
    run(jdk / "javac", "-encoding", "UTF-8", "--release", "8", "-classpath", jar,
        "-d", tmp / "classes", *sorted((root / "android/src").rglob("*.java")))
    run(jdk / "java", "-cp", tools / "lib/d8.jar", "com.android.tools.r8.D8",
        "--min-api", "26", "--lib", jar, "--output", tmp / "dex", *sorted((tmp / "classes").rglob("*.class")))
    unsigned = tmp / "unsigned.apk"
    run(tools / "aapt", "package", "-f", "-M", root / "android/AndroidManifest.xml", "-I", jar,
        "-S", tmp / "res", "-A", tmp / "assets", "-F", unsigned)
    with zipfile.ZipFile(unsigned, "a", compression=zipfile.ZIP_DEFLATED) as package:
        package.write(tmp / "dex/classes.dex", "classes.dex")
    aligned = tmp / "aligned.apk"
    run(tools / "zipalign", "-f", "4", unsigned, aligned)
    apk = out / "Picsakk-Android.apk"
    signer = [jdk / "java", "-jar", tools / "lib/apksigner.jar"]
    run(*signer, "sign", "--ks", key, "--ks-pass", "pass:android", "--v4-signing-enabled", "false", "--out", apk, aligned)
    run(*signer, "verify", "--verbose", apk)
    run(tools / "zipalign", "-c", "4", apk)
