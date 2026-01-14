#!/bin/bash
# Restore custom files after expo prebuild --clean
# This restores MainActivity.kt, build.gradle custom tasks, proguard-rules.pro, and gradle.properties

echo "========================================="
echo "RESTORING CUSTOM ANDROID FILES"
echo "========================================="

BACKUP_DIR="android.backup"
TARGET_DIR="android"

# Check if backup exists
if [ ! -d "$BACKUP_DIR" ]; then
    echo "❌ ERROR: Backup directory '$BACKUP_DIR' not found!"
    exit 1
fi

# Check if target directory exists (should exist after prebuild)
if [ ! -d "$TARGET_DIR" ]; then
    echo "❌ ERROR: Target directory '$TARGET_DIR' not found!"
    echo "   Make sure you've run: npx expo prebuild --platform android --clean"
    exit 1
fi

echo ""
echo "Restoring MainActivity.kt..."
if [ -f "$BACKUP_DIR/app/src/main/java/services/infinet/hub/MainActivity.kt" ]; then
    cp "$BACKUP_DIR/app/src/main/java/services/infinet/hub/MainActivity.kt" \
       "$TARGET_DIR/app/src/main/java/services/infinet/hub/MainActivity.kt"
    echo "✅ MainActivity.kt restored"
else
    echo "❌ ERROR: MainActivity.kt backup not found!"
    exit 1
fi

echo ""
echo "Restoring MainApplication.kt..."
if [ -f "$BACKUP_DIR/app/src/main/java/services/infinet/hub/MainApplication.kt" ]; then
    cp "$BACKUP_DIR/app/src/main/java/services/infinet/hub/MainApplication.kt" \
       "$TARGET_DIR/app/src/main/java/services/infinet/hub/MainApplication.kt"
    echo "✅ MainApplication.kt restored"
else
    echo "⚠️  WARNING: MainApplication.kt backup not found (may be auto-generated)"
fi

echo ""
echo "Restoring custom build.gradle tasks and configurations..."
if [ -f "$BACKUP_DIR/app/build.gradle" ]; then
    # Backup the new build.gradle first (in case we need to reference it)
    cp "$TARGET_DIR/app/build.gradle" "$TARGET_DIR/app/build.gradle.new" 2>/dev/null
    cp "$BACKUP_DIR/app/build.gradle" "$TARGET_DIR/app/build.gradle"
    echo "✅ build.gradle restored (with custom patchReactNativeFormatCache tasks)"
    echo "   Note: New build.gradle saved as build.gradle.new for reference"
else
    echo "❌ ERROR: build.gradle backup not found!"
    exit 1
fi

echo ""
echo "Restoring proguard-rules.pro..."
if [ -f "$BACKUP_DIR/app/proguard-rules.pro" ]; then
    cp "$BACKUP_DIR/app/proguard-rules.pro" "$TARGET_DIR/app/proguard-rules.pro"
    echo "✅ proguard-rules.pro restored"
else
    echo "⚠️  WARNING: proguard-rules.pro backup not found"
fi

echo ""
echo "Restoring gradle.properties..."
if [ -f "$BACKUP_DIR/gradle.properties" ]; then
    cp "$BACKUP_DIR/gradle.properties" "$TARGET_DIR/gradle.properties"
    echo "✅ gradle.properties restored"
else
    echo "⚠️  WARNING: gradle.properties backup not found"
fi

echo ""
echo "Checking AndroidManifest.xml for custom configurations..."
if [ -f "$BACKUP_DIR/app/src/main/AndroidManifest.xml" ]; then
    # Check if there are custom entries that need to be preserved
    if grep -q "android:requestLegacyExternalStorage\|android:enableOnBackInvokedCallback" "$BACKUP_DIR/app/src/main/AndroidManifest.xml"; then
        echo "⚠️  AndroidManifest.xml has custom configurations"
        echo "   Compare backup with new file and merge if needed:"
        echo "   Backup: $BACKUP_DIR/app/src/main/AndroidManifest.xml"
        echo "   New:    $TARGET_DIR/app/src/main/AndroidManifest.xml"
    fi
fi

echo ""
echo "========================================="
echo "✅ RESTORATION COMPLETE"
echo "========================================="
echo ""
echo "Restored files:"
echo "  ✅ MainActivity.kt (custom window background, immersive mode, back button)"
echo "  ✅ MainApplication.kt"
echo "  ✅ build.gradle (custom patchReactNativeFormatCache tasks)"
echo "  ✅ proguard-rules.pro (custom ProGuard rules)"
echo "  ✅ gradle.properties (NDK version, custom settings)"
echo ""
echo "⚠️  IMPORTANT: Review the restored files:"
echo "    1. Check android/app/build.gradle:"
echo "       - versionCode should be 32 (or update if needed)"
echo "       - versionName should be 1.0.0 (or update if needed)"
echo "       - package name should be services.infinet.hub"
echo ""
echo "    2. The new app icon should now be generated from:"
echo "       assets/images/app-icon-android.png"
echo ""
echo "Next steps:"
echo "  1. Review android/app/build.gradle (versionCode/versionName)"
echo "  2. Build your APK/AAB with the new icon"
echo "  3. The icon should now appear smaller (90% size) on your device!"
echo ""
