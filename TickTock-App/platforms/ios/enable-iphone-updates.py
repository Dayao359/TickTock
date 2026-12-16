"""Enable launch-time OTA checks on a copy of a personal TickTock IPA before AltStore signing."""
import argparse
import copy
import json
import os
import plistlib
import uuid
import zipfile
from pathlib import Path

parser = argparse.ArgumentParser(description=__doc__)
parser.add_argument("source", type=Path)
parser.add_argument("output", type=Path)
args = parser.parse_args()
if args.source.resolve() == args.output.resolve():
    parser.error("Choose an output path separate from the original IPA.")

app = "Payload/TickTock.app/"
expo_plist = app + "Expo.plist"
with zipfile.ZipFile(args.source) as src:
    info = plistlib.loads(src.read(app + "Info.plist"))
    expected = json.loads(Path(__file__).with_name("app.config.json").read_text("utf-8"))["bundleIdentifier"]
    if info.get("CFBundleIdentifier") != expected:
        parser.error("Use the original TickTock build artifact before personal signing.")
    original = src.read(expo_plist)
    config = plistlib.loads(original)
    if not config.get("EXUpdatesEnabled") or not config.get("EXUpdatesURL") or not config.get("EXUpdatesRuntimeVersion"):
        parser.error("This IPA needs a native build with Expo Updates configured.")
    config["EXUpdatesCheckOnLaunch"] = "ALWAYS"
    fmt = plistlib.FMT_BINARY if original.startswith(b"bplist") else plistlib.FMT_XML
    updated = plistlib.dumps(config, fmt=fmt, sort_keys=False)
    args.output.parent.mkdir(parents=True, exist_ok=True)
    tmp_path = args.output.with_suffix("." + uuid.uuid4().hex + ".tmp")
    try:
        with tmp_path.open("xb") as stream, zipfile.ZipFile(stream, "w") as dst:
            dst.comment = src.comment
            for item in src.infolist():
                data = updated if item.filename == expo_plist else src.read(item)
                dst.writestr(copy.copy(item), data)
        os.replace(tmp_path, args.output)
    finally:
        tmp_path.unlink(missing_ok=True)
print(args.output)
