#!/bin/sh
set -eu
cd "$(dirname "$0")"
xcodegen generate
xcodebuild -project MiniMTA.xcodeproj -scheme MiniMTA -configuration Debug \
  -destination 'generic/platform=iOS Simulator' CODE_SIGNING_ALLOWED=NO build
