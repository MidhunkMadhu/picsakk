"""Build and verify a local sideload APK using a JDK and Android SDK build tools.

With --bundletool, also build Picsakk-Android.aab for Google Play, signed with the
upload key in .android-local/upload.p12 (created on first use)."""
import argparse
import os
from pathlib import Path
import secrets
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
parser.add_argument("--bundletool", type=Path, help="Path to bundletool.jar; also builds the Google Play bundle")
args = parser.parse_args()
out = args.output.resolve()
jdk = args.jdk.resolve() / "bin"
tools = args.tools.resolve()
jar = args.platform.resolve()
keydir = root.parent / ".android-local"  # signing keys stay at the repository root, never committed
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
    shutil.copyfile(root / "web/icons/icon-192.png", tmp / "res/drawable-nodpi/icon.png")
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

    if args.bundletool:
        # Google Play upload key. Keep upload.p12 and upload-password backed up outside this Mac.
        upload, password = keydir / "upload.p12", keydir / "upload-password"
        if not upload.exists():
            password.write_text(secrets.token_urlsafe(24))
            os.chmod(password, 0o600)
            secret = password.read_text().strip()
            run(jdk / "keytool", "-genkeypair", "-keystore", upload, "-storetype", "PKCS12", "-alias", "upload",
                "-storepass", secret, "-keypass", secret, "-keyalg", "RSA", "-keysize", "4096",
                "-validity", "10000", "-dname", "CN=Picsakk Upload Key")
            os.chmod(upload, 0o600)
        # aapt2 writes the protobuf manifest and resource table that app bundles require.
        run(tools / "aapt2", "compile", "--dir", tmp / "res", "-o", tmp / "res.zip")
        proto = tmp / "proto.apk"
        run(tools / "aapt2", "link", "--proto-format", "-o", proto, "-I", jar,
            "--manifest", root / "android/AndroidManifest.xml", "-R", tmp / "res.zip", "--auto-add-overlay")
        base = tmp / "base.zip"
        with zipfile.ZipFile(proto) as linked, zipfile.ZipFile(base, "w", zipfile.ZIP_DEFLATED) as module:
            for item in linked.namelist():
                target = "manifest/AndroidManifest.xml" if item == "AndroidManifest.xml" else item
                module.writestr(target, linked.read(item))
            module.write(tmp / "dex/classes.dex", "dex/classes.dex")
            module.write(tmp / "assets/Studio.html", "assets/Studio.html")
        bundle = out / "Picsakk-Android.aab"
        bundle.unlink(missing_ok=True)
        tool = [jdk / "java", "-jar", args.bundletool.resolve()]
        run(*tool, "build-bundle", "--modules", base, "--output", bundle)
        run(jdk / "jarsigner", "-keystore", upload, "-storetype", "PKCS12", "-storepass:file", password,
            "-sigalg", "SHA256withRSA", "-digestalg", "SHA-256", bundle, "upload")
        run(jdk / "jarsigner", "-verify", bundle)
        run(*tool, "validate", "--bundle", bundle)
