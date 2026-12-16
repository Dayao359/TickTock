"""Package an Expo export as a platform-specific Gitea release attachment."""
import argparse
import base64
import hashlib
import json
import mimetypes
import subprocess
import uuid
import zipfile
from datetime import datetime, timezone
from pathlib import Path

root = Path(__file__).resolve().parents[1]
parser = argparse.ArgumentParser(description=__doc__)
parser.add_argument("platform", choices=("ios", "android"))
parser.add_argument("export", nargs="?", type=Path)
parser.add_argument("--paired-apk", type=Path, help="Use the Android APK's embedded update for its companion archive only")
args = parser.parse_args()
if args.paired_apk and args.platform != "android":
    parser.error("--paired-apk requires Android")
export = args.export or root / "build-artifacts" / (args.platform + "-export")
destination = export.parent / ("ticktock-" + args.platform + "-ota.zip")
platform = json.loads((export / "metadata.json").read_text("utf-8"))["fileMetadata"][args.platform]
# Read the same public config that prebuild uses, including build-time .env settings.
config = json.loads(subprocess.check_output([
    "node", "-e", "require('@expo/env').load(process.cwd(), { silent: true });"
    "process.stdout.write(JSON.stringify(require('expo/config').getConfig(process.cwd(), { isPublicConfig: true }).exp))"
], cwd=root, encoding="utf-8"))
if not config["updates"].get("enabled") or not config["updates"].get("url"):
    parser.error("Set EXPO_PUBLIC_MOBILE_UPDATES_URL before building the native app and exporting updates.")
build = int(config["ios"]["buildNumber"] if args.platform == "ios" else config["android"]["versionCode"])
version = config[args.platform].get("version") or config["version"]
manifest = {
    "id": str(uuid.uuid4()), "createdAt": datetime.now(timezone.utc).isoformat(timespec="milliseconds").replace("+00:00", "Z"),
    "runtimeVersion": f"{version}({build})", "metadata": {}, "extra": {"expoClient": config}
}

def read_companion(apk):
    # A native release has one update identity. Only share it when packaging the actual
    # embedded bundle, with the matching app config and original Metro assets.
    with zipfile.ZipFile(apk) as package:
        embedded = json.loads(package.read("assets/app.manifest"))
        if json.loads(package.read("assets/app.config")) != config:
            raise ValueError("APK and export config differ")
        bundle = package.read("assets/index.android.bundle")
    manifest["id"] = str(uuid.UUID(embedded["id"]))
    timestamp = datetime.fromtimestamp(embedded["commitTime"] / 1000, timezone.utc)
    manifest["createdAt"] = timestamp.isoformat(timespec="milliseconds").replace("+00:00", "Z")
    return bundle, sorted(item["packagerHash"] for item in embedded["assets"])


def write_archive(archive):
    written = set()

    def asset(data, extension=None):
        digest = base64.urlsafe_b64encode(hashlib.sha256(data).digest()).decode().rstrip("=")
        if digest not in written:
            archive.writestr("assets/" + digest, data)
            written.add(digest)
        result = {"hash": digest, "key": hashlib.md5(data).hexdigest(), "contentType": "application/javascript"}
        if extension:
            result.update(fileExtension="." + extension, contentType=mimetypes.guess_type("asset." + extension)[0] or "application/octet-stream")
        return result

    manifest["assets"] = [asset((export / entry["path"]).read_bytes(), entry["ext"]) for entry in platform["assets"]]
    if args.paired_apk:
        bundle, expected = read_companion(args.paired_apk)
        if sorted(item["key"] for item in manifest["assets"]) != expected:
            raise ValueError("APK and export assets differ")
    else:
        bundle = (export / platform["bundle"]).read_bytes()
    manifest["launchAsset"] = asset(bundle)
    archive.writestr("release.json", json.dumps({"platform": args.platform, "version": version, "build": build, "manifest": manifest}, ensure_ascii=False))


staged = destination.with_suffix("." + manifest["id"] + ".tmp")
try:
    with zipfile.ZipFile(staged, "x", zipfile.ZIP_DEFLATED) as archive:
        write_archive(archive)
    staged.replace(destination)
finally:
    staged.unlink(missing_ok=True)
print(destination)
