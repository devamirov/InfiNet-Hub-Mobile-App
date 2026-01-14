#!/bin/bash

# Quick diagnostic script if build fails
# Usage: ./debug-build-failure.sh

echo "========================================="
echo "Build Failure Diagnostic"
echo "========================================="
echo ""

# Check if patch script ran
echo "1. Checking if patch script ran..."
if grep -q "Patching React Native std::format" build.log 2>/dev/null || grep -q "Patching React Native std::format" *.log 2>/dev/null; then
    echo "   ✅ Patch script executed"
else
    echo "   ❌ Patch script may not have run!"
fi
echo ""

# Check for std::format errors
echo "2. Checking for std::format errors..."
if grep -i "std::format" build.log 2>/dev/null || grep -i "std::format" *.log 2>/dev/null || grep -i "no member named 'format'" build.log 2>/dev/null; then
    echo "   ❌ std::format error found!"
    echo "   Checking cache file..."
    CACHE_FILE="/Users/amirov/.gradle/caches/8.14.3/transforms/8dd563c36fdc8ed25724b885e60d3aa7/transformed/react-android-0.81.5-release/prefab/modules/reactnative/include/react/renderer/core/graphicsConversions.h"
    if [ -f "$CACHE_FILE" ]; then
        if grep -q "std::format.*dimension.value" "$CACHE_FILE"; then
            echo "   ❌ Cache file still has std::format!"
            echo "   Run: node scripts/fix-react-native-format.js"
        else
            echo "   ✅ Cache file is patched"
        fi
    fi
else
    echo "   ✅ No std::format errors found"
fi
echo ""

# Check for CMake errors
echo "3. Checking for CMake/C++ errors..."
if grep -i "CMake\|C\+\+\|ninja.*failed\|build stopped" build.log 2>/dev/null || grep -i "CMake\|C\+\+\|ninja.*failed" *.log 2>/dev/null; then
    echo "   ❌ CMake/C++ build errors found"
    echo "   Check the error messages above"
else
    echo "   ✅ No CMake errors found"
fi
echo ""

# Check for Gradle errors
echo "4. Checking for Gradle errors..."
if grep -i "BUILD FAILED\|Execution failed\|Gradle build failed" build.log 2>/dev/null || grep -i "BUILD FAILED" *.log 2>/dev/null; then
    echo "   ❌ Gradle build failed"
    echo "   Check the error messages above"
else
    echo "   ✅ No Gradle build failures"
fi
echo ""

# Check patch script status
echo "5. Verifying patch script can run..."
cd /Users/amirov/Desktop/aabbuild/google-InfiNetHub
if node scripts/fix-react-native-format.js > /tmp/patch-check.log 2>&1; then
    echo "   ✅ Patch script runs successfully"
    if grep -q "CRITICAL ERROR" /tmp/patch-check.log; then
        echo "   ⚠️  But found issues - check /tmp/patch-check.log"
    fi
else
    echo "   ❌ Patch script failed!"
    echo "   Check /tmp/patch-check.log for details"
fi
echo ""

echo "========================================="
echo "Next Steps:"
echo "========================================="
echo "1. If std::format error: Run 'node scripts/fix-react-native-format.js' manually"
echo "2. If CMake error: Check the specific C++ file mentioned in error"
echo "3. If Gradle error: Check build.gradle configuration"
echo "4. Share the error output and I'll help fix it"
echo ""



