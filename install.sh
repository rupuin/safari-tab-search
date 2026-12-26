#!/bin/bash
# Builds Tab Search and installs it in Applications as the only copy Safari can find.
set -euo pipefail
cd "$(dirname "$0")"

project_dir="xcode/Tab Search"
installed_app="/Applications/Tab Search.app"

if [ ! -f "$project_dir/Local.xcconfig" ]; then
  echo "Missing $project_dir/Local.xcconfig (see README)." >&2
  exit 1
fi

build_dir=$(mktemp -d)
trap 'rm -rf "$build_dir"' EXIT

echo "Building..."
if ! xcodebuild -project "$project_dir/Tab Search.xcodeproj" -scheme "Tab Search" \
  -configuration Release -destination "generic/platform=macOS" \
  -derivedDataPath "$build_dir" -allowProvisioningUpdates build > "$build_dir/build.log" 2>&1; then
  grep "error:" "$build_dir/build.log" >&2 || tail -20 "$build_dir/build.log" >&2
  exit 1
fi

built_app="$build_dir/Build/Products/Release/Tab Search.app"
codesign --verify --deep --strict "$built_app"

rm -rf "$installed_app"
ditto "$built_app" "$installed_app"

# Remove copies left by Xcode's Run button, which Safari would load as duplicates.
rm -rf "$HOME/Library/Developer/Xcode/DerivedData/Tab_Search-"*/Build/Products

# Opening the app once registers its extension with macOS.
pluginkit -r "$built_app/Contents/PlugIns/Tab Search Extension.appex" 2>/dev/null || true
open -gj "$installed_app"
registered=false
for _ in {1..15}; do
  sleep 1
  if pluginkit -m -A -D -v -i local.rup.tabsearch.Extension | grep -qF "$installed_app"; then
    registered=true
    break
  fi
done
pkill -x "Tab Search" || true

if [ "$registered" = false ]; then
  echo "Installed, but macOS hasn't registered the extension. Open Tab Search from Applications once." >&2
  exit 1
fi
echo "Installed. Restart Safari to load it."
