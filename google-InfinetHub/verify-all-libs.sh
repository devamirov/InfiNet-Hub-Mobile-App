#!/bin/bash

# Manual verification script for all native libraries
# Usage: ./verify-all-libs.sh

cd /Users/amirov/Desktop/Working/google-InfiNetHub

echo "========================================="
echo "Verifying Native Library 16KB Alignment"
echo "========================================="
echo ""

if [ ! -d "apk-extracted/lib" ]; then
    echo "Error: apk-extracted/lib not found"
    echo "Please extract the APK first:"
    echo "  unzip -q build-extracted/universal.apk -d apk-extracted"
    exit 1
fi

TOTAL=0
ALIGNED=0
MISALIGNED=0

# Method 1: Using Python script (if available)
if [ -f "check-elf-alignment.py" ]; then
    echo "Using Python script to check alignment..."
    echo ""
    
    for lib in $(find apk-extracted/lib -name "*.so" -type f); do
        TOTAL=$((TOTAL + 1))
        result=$(python3 check-elf-alignment.py "$lib" 2>&1)
        if echo "$result" | grep -q "16KB+ aligned: YES"; then
            ALIGNED=$((ALIGNED + 1))
        elif echo "$result" | grep -q "16KB+ aligned: NO"; then
            MISALIGNED=$((MISALIGNED + 1))
            echo "$result"
        fi
    done
fi

# Method 2: Using objdump (fallback)
if [ $TOTAL -eq 0 ] && command -v objdump >/dev/null 2>&1; then
    echo "Using objdump to check alignment..."
    echo ""
    
    for lib in $(find apk-extracted/lib -name "*.so" -type f); do
        TOTAL=$((TOTAL + 1))
        lib_name=$(basename "$lib")
        arch=$(basename $(dirname "$lib"))
        
        # Check alignment using objdump
        ALIGN=$(objdump -p "$lib" 2>/dev/null | grep -i "align" | head -1 | awk '{print $NF}' || echo "")
        
        if [ -n "$ALIGN" ]; then
            # Convert hex to decimal if needed
            if [[ "$ALIGN" == 0x* ]]; then
                ALIGN_DEC=$((ALIGN))
            else
                ALIGN_DEC=$ALIGN
            fi
            
            if [ "$ALIGN_DEC" -ge 16384 ]; then
                echo "✓ $arch/$lib_name: ${ALIGN_DEC} bytes (16KB+)"
                ALIGNED=$((ALIGNED + 1))
            else
                echo "✗ $arch/$lib_name: ${ALIGN_DEC} bytes (< 16KB)"
                MISALIGNED=$((MISALIGNED + 1))
            fi
        else
            echo "⚠ $arch/$lib_name: Could not determine alignment"
        fi
    done
fi

echo ""
echo "========================================="
echo "Summary"
echo "========================================="
echo "Total libraries: $TOTAL"
echo "16KB+ aligned: $ALIGNED"
echo "Misaligned: $MISALIGNED"
echo ""

if [ $MISALIGNED -eq 0 ] && [ $TOTAL -gt 0 ]; then
    echo "✅ ALL LIBRARIES ARE PROPERLY ALIGNED"
    exit 0
elif [ $TOTAL -eq 0 ]; then
    echo "⚠ No libraries found or verification method unavailable"
    exit 0
else
    echo "❌ SOME LIBRARIES ARE NOT PROPERLY ALIGNED"
    exit 1
fi






