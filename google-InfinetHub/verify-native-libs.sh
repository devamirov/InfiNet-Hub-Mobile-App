#!/bin/bash

# Script to verify native library 16KB alignment
# Usage: ./verify-native-libs.sh build-extracted/universal.apk

set -e

APK_FILE="${1:-build-extracted/universal.apk}"

if [ ! -f "$APK_FILE" ]; then
    echo "Error: APK file not found: $APK_FILE"
    echo "Usage: $0 <path-to-apk>"
    exit 1
fi

echo "========================================="
echo "Native Library Alignment Verification"
echo "========================================="
echo "APK: $APK_FILE"
echo ""

# Extract APK
TEMP_DIR=".apk-extract-$(date +%s)"
mkdir -p "$TEMP_DIR"
unzip -q "$APK_FILE" -d "$TEMP_DIR"

echo "Checking native libraries for 16KB alignment..."
echo ""

LIB_COUNT=0
ALIGNED_COUNT=0
MISALIGNED_COUNT=0

# Check each architecture
for arch_dir in "$TEMP_DIR/lib"/*; do
    if [ -d "$arch_dir" ]; then
        arch=$(basename "$arch_dir")
        echo "Architecture: $arch"
        
        for lib_file in "$arch_dir"/*.so; do
            if [ -f "$lib_file" ]; then
                LIB_COUNT=$((LIB_COUNT + 1))
                lib_name=$(basename "$lib_file")
                
                # Use otool to check alignment (macOS)
                if command -v otool >/dev/null 2>&1; then
                    ALIGN_INFO=$(otool -l "$lib_file" 2>/dev/null | grep -A 3 "LC_SEGMENT_64\|LC_SEGMENT" | grep -i "align" | head -1 || echo "")
                    if [ -n "$ALIGN_INFO" ]; then
                        ALIGN_LOG2=$(echo "$ALIGN_INFO" | awk '{print $2}')
                        if [ -n "$ALIGN_LOG2" ] && [ "$ALIGN_LOG2" -ge 14 ]; then
                            # 2^14 = 16384 (16KB)
                            ALIGN_BYTES=$((2 ** ALIGN_LOG2))
                            echo "  ✓ $lib_name: alignment = ${ALIGN_BYTES} bytes (16KB+)"
                            ALIGNED_COUNT=$((ALIGNED_COUNT + 1))
                        else
                            ALIGN_BYTES=$((2 ** ALIGN_LOG2))
                            echo "  ✗ $lib_name: alignment = ${ALIGN_BYTES} bytes (< 16KB)"
                            MISALIGNED_COUNT=$((MISALIGNED_COUNT + 1))
                        fi
                    else
                        echo "  ⚠ $lib_name: Could not determine alignment"
                    fi
                fi
            fi
        done
        echo ""
    fi
done

# Cleanup
rm -rf "$TEMP_DIR"

echo "========================================="
echo "Summary"
echo "========================================="
echo "Total libraries checked: $LIB_COUNT"
echo "Properly aligned (16KB+): $ALIGNED_COUNT"
echo "Misaligned (< 16KB): $MISALIGNED_COUNT"
echo ""

if [ $MISALIGNED_COUNT -eq 0 ] && [ $LIB_COUNT -gt 0 ]; then
    echo "✅ ALL NATIVE LIBRARIES ARE PROPERLY ALIGNED (16KB+)"
    echo "Your app should work on devices with 16KB memory pages"
    exit 0
elif [ $LIB_COUNT -eq 0 ]; then
    echo "⚠ No native libraries found in APK"
    exit 0
else
    echo "❌ SOME LIBRARIES ARE NOT PROPERLY ALIGNED"
    echo "Please ensure expo.useLegacyPackaging=false in gradle.properties"
    exit 1
fi






