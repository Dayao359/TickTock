#!/usr/bin/env bash
set -euo pipefail

cd "$(dirname "$0")/../.."
configuration="${1:-${CONFIGURATION:-Release}}"
case "$configuration" in
  Debug|Release) ;;
  *) echo "Expected Debug or Release" >&2; exit 2 ;;
esac

./node_modules/.bin/expo prebuild --platform ios --no-install
(cd ios && pod install)
work="$(mktemp -d)"
# Only remove the private temporary directory created for this build.
trap 'rm -rf -- "$work"' EXIT
xcodebuild -workspace ios/TickTock.xcworkspace -scheme TickTock \
  -configuration "$configuration" -destination 'generic/platform=iOS' \
  -archivePath "$work/TickTock.xcarchive" \
  CODE_SIGNING_ALLOWED=NO CODE_SIGNING_REQUIRED=NO archive

app="$work/TickTock.xcarchive/Products/Applications/TickTock.app"
test -x "$app/TickTock"
bundle_id="$(node -p "require('./platforms/ios/app.config.json').bundleIdentifier")"
/usr/libexec/PlistBuddy -c 'Print :CFBundleIdentifier' "$app/Info.plist" | grep -Fx "$bundle_id"
mkdir "$work/Payload"
ditto "$app" "$work/Payload/TickTock.app"
ditto -c -k --norsrc --keepParent "$work/Payload" "$work/TickTock.ipa"
output="build-artifacts/iphone/$configuration"
mkdir -p "$output"
mv "$work/TickTock.ipa" "$output/TickTock.ipa"
echo "$output/TickTock.ipa"
