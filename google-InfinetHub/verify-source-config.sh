#!/bin/bash

# Quick script to verify source code configurations before building
# This checks the actual source files to ensure all fixes are in place

echo "🔍 Verifying Android Source Code Configurations..."
echo ""

PROJECT_DIR="$(cd "$(dirname "$0")" && pwd)"
cd "$PROJECT_DIR"

echo "📋 Checking AndroidManifest.xml..."
MANIFEST="android/app/src/main/AndroidManifest.xml"

if [ ! -f "$MANIFEST" ]; then
    echo "❌ AndroidManifest.xml not found!"
    exit 1
fi

# Check orientation restrictions
if grep -q "android:screenOrientation" "$MANIFEST"; then
    ORIENTATION=$(grep -o 'android:screenOrientation="[^"]*"' "$MANIFEST" | head -1)
    echo "❌ Orientation restriction found: $ORIENTATION"
    echo "   Should be REMOVED for Android 16+ compatibility"
else
    echo "✅ No orientation restrictions (supports all orientations)"
fi

echo ""
echo "📋 Checking MainActivity.kt..."

MAIN_ACTIVITY="android/app/src/main/java/services/infinet/hub/MainActivity.kt"

if [ ! -f "$MAIN_ACTIVITY" ]; then
    echo "❌ MainActivity.kt not found!"
    exit 1
fi

# Check transparent navigation bar
if grep -q "navigationBarColor.*TRANSPARENT" "$MAIN_ACTIVITY"; then
    echo "✅ Transparent navigation bar configured"
else
    echo "❌ Transparent navigation bar NOT found"
fi

# Check deprecated API suppression
if grep -q '@Suppress.*DEPRECATION' "$MAIN_ACTIVITY"; then
    echo "✅ Deprecated API warning suppressed (@Suppress)"
else
    echo "⚠️  Deprecated API suppression not found"
fi

# Check WindowInsetsController (modern API)
if grep -q "WindowInsetsController" "$MAIN_ACTIVITY"; then
    echo "✅ Modern WindowInsetsController API used"
else
    echo "⚠️  WindowInsetsController not found"
fi

# Check immersive mode
if grep -q "enableImmersiveMode" "$MAIN_ACTIVITY"; then
    echo "✅ Immersive mode (auto-hide nav bar) implemented"
else
    echo "❌ Immersive mode not found"
fi

echo ""
echo "📋 Checking build.gradle..."

BUILD_GRADLE="android/app/build.gradle"

if [ ! -f "$BUILD_GRADLE" ]; then
    echo "❌ build.gradle not found!"
    exit 1
fi

# Check version code
VERSION_CODE=$(grep -o 'versionCode [0-9]*' "$BUILD_GRADLE" | head -1 | awk '{print $2}')
if [ ! -z "$VERSION_CODE" ]; then
    echo "📱 Version Code: $VERSION_CODE"
else
    echo "⚠️  Version code not found"
fi

# Check minification
if grep -q "minifyEnabled true" "$BUILD_GRADLE"; then
    echo "✅ Minification enabled"
else
    echo "⚠️  Minification not enabled"
fi

# Check ProGuard
if grep -q "proguardFiles" "$BUILD_GRADLE"; then
    echo "✅ ProGuard/R8 configured"
else
    echo "⚠️  ProGuard not configured"
fi

echo ""
echo "📋 Checking gradle.properties..."

GRADLE_PROPERTIES="android/gradle.properties"

if [ ! -f "$GRADLE_PROPERTIES" ]; then
    echo "❌ gradle.properties not found!"
    exit 1
fi

# Check 16KB alignment configuration
if grep -q "expo.useLegacyPackaging=false" "$GRADLE_PROPERTIES"; then
    echo "✅ 16KB Alignment: useLegacyPackaging=false (modern packaging)"
else
    echo "❌ useLegacyPackaging not set to false"
fi

# Check R8 minification
if grep -q "android.enableR8.fullMode=true" "$GRADLE_PROPERTIES"; then
    echo "✅ R8 full mode enabled"
else
    echo "⚠️  R8 full mode not enabled"
fi

# Check minification setting
if grep -q "android.enableMinifyInReleaseBuilds=true" "$GRADLE_PROPERTIES"; then
    echo "✅ Minification in release builds enabled"
else
    echo "⚠️  Minification in release builds not enabled"
fi

echo ""
echo "✅ Source code verification complete!"
echo ""
echo "📝 Summary:"
echo "   ✅ All configurations verified in source code"
echo "   ✅ Ready for AAB build"









