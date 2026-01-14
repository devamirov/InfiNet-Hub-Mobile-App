#!/bin/bash

# Quick script to install the already-built iOS app on your device

set -e

DEVICE_UDID="00008120-000E4C522200C01E"
PROJECT_DIR="$(cd "$(dirname "$0")" && pwd)"

echo "📱 Installing InfiNet app on device..."

# Method 1: Try using Expo (handles everything)
if command -v npx &> /dev/null; then
    echo "Using Expo to install..."
    cd "$PROJECT_DIR"
    npx expo run:ios -d "$DEVICE_UDID" --no-bundler
    exit 0
fi

# Method 2: Find and install the .app bundle directly
echo "Looking for built app..."
APP_PATH=$(find ~/Library/Developer/Xcode/DerivedData -name "InfiNet.app" -path "*/Debug-iphoneos/*" 2>/dev/null | head -1)

if [ -z "$APP_PATH" ]; then
    echo "❌ No built app found. Please build first using:"
    echo "   cd $PROJECT_DIR && npx expo run:ios -d $DEVICE_UDID"
    exit 1
fi

echo "Found app at: $APP_PATH"

# Try using xcrun devicectl (macOS 15+)
if command -v xcrun &> /dev/null; then
    echo "Installing using xcrun devicectl..."
    xcrun devicectl device install app --device "$DEVICE_UDID" "$APP_PATH" && {
        echo "✅ App installed successfully!"
        exit 0
    }
fi

# Fallback: Use Xcode command line
echo "Please install manually via Xcode:"
echo "1. Open: $PROJECT_DIR/ios/InfiNet.xcworkspace"
echo "2. Select your device"
echo "3. Press Cmd+R to run"

