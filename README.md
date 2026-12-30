# Tab Search

Safari extension to search open tabs.

- Open: Command+Shift+A
- Move: Up/Down or Control+K/Control+J
- Switch: Return (the previous tab is preselected)
- Order: last used first, current tab last; when searching, best match first
- Close: Control+W

## Install

Requires Xcode and an Apple ID (free works).

1. Put `DEVELOPMENT_TEAM = YOURTEAMID` in `xcode/Tab Search/Local.xcconfig`.
2. Run `./install.sh`.
3. Enable the extension in Safari and allow it on every website.

## Shortcut conflict

Safari's AutoFill Form also uses Command+Shift+A. The AutoFill Form shortcut can be changed to, e.g., Control+Shift+A:

```bash
defaults write com.apple.Safari NSUserKeyEquivalents -dict-add "AutoFill Form" '^$a'
```

The extension shortcut can be changed in Safari or `manifest.json`.

## Make a zip

```bash
xcodebuild -project "xcode/Tab Search/Tab Search.xcodeproj" -scheme "Tab Search" -configuration Release -destination "generic/platform=macOS" -derivedDataPath build build
ditto -c -k --keepParent "build/Build/Products/Release/Tab Search.app" Tab-Search.zip
rm -rf build
```

## Uninstall

```bash
rm -rf "/Applications/Tab Search.app"
```
