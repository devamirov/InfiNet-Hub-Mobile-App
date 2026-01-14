#!/bin/bash

# Script to sign APK for installation
# Usage: ./sign-apk.sh [debug|release]

set -e

cd /Users/amirov/Desktop/Working/google-InfiNetHub

# Set Java path
export PATH="/usr/local/opt/openjdk/bin:$PATH"

APK_FILE="build-extracted/universal.apk"
SIGNED_APK="build-extracted/universal-signed.apk"

if [ ! -f "$APK_FILE" ]; then
    echo "Error: APK file not found: $APK_FILE"
    exit 1
fi

# Determine which keystore to use
KEYSTORE_TYPE="${1:-debug}"

if [ "$KEYSTORE_TYPE" = "debug" ]; then
    KEYSTORE="android/app/debug.keystore"
    KEYSTORE_PASSWORD="android"
    KEY_ALIAS="androiddebugkey"
    KEY_PASSWORD="android"
    echo "Using DEBUG keystore (for testing)"
elif [ "$KEYSTORE_TYPE" = "release" ]; then
    KEYSTORE="android/app/release.keystore"
    echo "Using RELEASE keystore"
    read -sp "Enter keystore password: " KEYSTORE_PASSWORD
    echo ""
    read -sp "Enter key password: " KEY_PASSWORD
    echo ""
    KEY_ALIAS="your-key-alias"  # Change this to your actual key alias
    echo "Please update KEY_ALIAS in the script if needed"
else
    echo "Usage: $0 [debug|release]"
    exit 1
fi

if [ ! -f "$KEYSTORE" ]; then
    echo "Error: Keystore not found: $KEYSTORE"
    exit 1
fi

echo "Signing APK..."
echo "APK: $APK_FILE"
echo "Output: $SIGNED_APK"
echo ""

# Use apksigner to sign
APKSIGNER="/Users/amirov/Library/Android/sdk/build-tools/36.0.0/apksigner"

# Sign the APK
"$APKSIGNER" sign \
    --ks "$KEYSTORE" \
    --ks-pass "pass:$KEYSTORE_PASSWORD" \
    --ks-key-alias "$KEY_ALIAS" \
    --key-pass "pass:$KEY_PASSWORD" \
    --out "$SIGNED_APK" \
    "$APK_FILE"

echo ""
echo "Verifying signature..."

# Verify signature
if "$APKSIGNER" verify "$SIGNED_APK" >/dev/null 2>&1; then
    echo "✅ APK signed successfully!"
    echo ""
    echo "Signed APK location:"
    echo "  $(pwd)/$SIGNED_APK"
    echo ""
    echo "To install on device:"
    echo "  adb install $SIGNED_APK"
else
    echo "❌ Signature verification failed"
    exit 1
fi






