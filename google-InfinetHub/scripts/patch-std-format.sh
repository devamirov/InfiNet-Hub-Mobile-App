#!/usr/bin/env bash
set +e

echo "========================================="
echo "Patching std::format in Gradle cache..."
echo "========================================="

# Specific cache file path from error logs
CACHE_FILE="/Users/amirov/.gradle/caches/8.14.3/transforms/8dd563c36fdc8ed25724b885e60d3aa7/transformed/react-android-0.81.5-release/prefab/modules/reactnative/include/react/renderer/core/graphicsConversions.h"

PATCH_COUNT=0
FAILED_COUNT=0

# Function to patch a single file
patch_file() {
    local file="$1"
    
    if [ ! -f "$file" ]; then
        return 0
    fi
    
    # Check if file needs patching
    if grep -q 'std::format.*dimension.value' "$file" 2>/dev/null; then
        echo "Found file needing patch: $file"
        
        # Create temp file for patching
        local tmp_file="${file}.tmp"
        
        # Add sstream include if missing
        if ! grep -q '#include <sstream>' "$file"; then
            awk '/#include <array>/ { print; print "#include <sstream>"; next }1' "$file" > "$tmp_file"
            mv "$tmp_file" "$file"
        fi
        
        # Replace std::format with ostringstream
        # Use perl for more reliable multi-line replacement on macOS
        perl -i.bak -pe 's/case YGUnitPercent:\s*return std::format\("{}%", dimension\.value\);/case YGUnitPercent: {\n      std::ostringstream ss;\n      ss << dimension.value << "%";\n      return ss.str();\n    }/g' "$file" 2>/dev/null || {
            # Fallback: use sed with proper macOS syntax
            sed -i.bak 's|case YGUnitPercent:.*return std::format("{}%", dimension.value);|case YGUnitPercent: {\
      std::ostringstream ss;\
      ss << dimension.value << "%";\
      return ss.str();\
    }|' "$file" 2>/dev/null || {
                # Last resort: line-by-line replacement
                python3 << 'PYEOF'
import sys
import re

file_path = sys.argv[1]
with open(file_path, 'r') as f:
    content = f.read()

# Replace std::format pattern
pattern = r'case YGUnitPercent:\s*return std::format\("{}%", dimension\.value\);'
replacement = '''case YGUnitPercent: {
      std::ostringstream ss;
      ss << dimension.value << "%";
      return ss.str();
    }'''

new_content = re.sub(pattern, replacement, content)

if new_content != content:
    with open(file_path, 'w') as f:
        f.write(new_content)
    print(f"Patched {file_path}")
else:
    print(f"No changes needed for {file_path}")
PYEOF
                python3 - "$file" << 'PYEOF'
import sys
import re

file_path = sys.argv[1]
with open(file_path, 'r') as f:
    content = f.read()

# Replace std::format pattern
pattern = r'case YGUnitPercent:\s*return std::format\("{}%", dimension\.value\);'
replacement = '''case YGUnitPercent: {
      std::ostringstream ss;
      ss << dimension.value << "%";
      return ss.str();
    }'''

new_content = re.sub(pattern, replacement, content)

if new_content != content:
    with open(file_path, 'w') as f:
        f.write(new_content)
    print(f"Patched {file_path}")
else:
    print(f"No changes needed for {file_path}")
PYEOF
            }
        }
        
        # Verify patch worked
        if grep -q 'std::format.*dimension.value' "$file" 2>/dev/null; then
            echo "ERROR: Failed to patch $file"
            FAILED_COUNT=$((FAILED_COUNT+1))
            return 1
        else
            echo "SUCCESS: Patched $file"
            PATCH_COUNT=$((PATCH_COUNT+1))
            # Remove backup file
            rm -f "${file}.bak" 2>/dev/null || true
            return 0
        fi
    elif grep -q 'std::ostringstream.*dimension.value' "$file" 2>/dev/null; then
        echo "Already patched: $file"
        return 0
    else
        echo "No patch needed: $file"
        return 0
    fi
}

# Patch the specific cache file
if [ -f "$CACHE_FILE" ]; then
    patch_file "$CACHE_FILE"
fi

# Also find and patch any other cache files (limit search to avoid timeout)
find ~/.gradle/caches/8.14.3/transforms -name "graphicsConversions.h" -type f 2>/dev/null | head -10 | while read file; do
    patch_file "$file"
done

echo "========================================="
echo "Patch Summary:"
echo "  Files patched: $PATCH_COUNT"
echo "  Files failed: $FAILED_COUNT"
echo "========================================="

# Final verification: check the specific cache file
if [ -f "$CACHE_FILE" ]; then
    if grep -q 'std::format.*dimension.value' "$CACHE_FILE" 2>/dev/null; then
        echo "CRITICAL ERROR: Cache file still has std::format!"
        echo "File: $CACHE_FILE"
        exit 0  # Non-fatal: Node.js script will handle patching
    else
        echo "VERIFIED: Cache file is patched correctly"
    fi
fi

if [ $FAILED_COUNT -gt 0 ]; then
    echo "CRITICAL ERROR: $FAILED_COUNT files failed to patch!"
    exit 0  # Non-fatal: Node.js script will handle patching
fi

echo "SUCCESS: All files patched successfully!"
exit 0
