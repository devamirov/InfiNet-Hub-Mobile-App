# Converting AAB to APK and Verifying Native Libraries

## Prerequisites

1. **Java Runtime Environment (JRE)** - Required to run bundletool
   - Check if installed: `java -version`
   - If not installed, download from: https://adoptium.net/ or use Homebrew: `brew install openjdk`

2. **bundletool.jar** - Google's official tool for AAB conversion
   - Found in your system: `~/.gradle/caches/modules-2/files-2.1/com.android.tools.build/bundletool/1.9.0/...`
   - Or download latest: https://github.com/google/bundletool/releases

## Step 1: Convert AAB to APK

### Option A: Using bundletool from Gradle cache

```bash
# Navigate to project directory
cd /Users/amirov/Desktop/Working/google-InfiNetHub

# Set path to bundletool (replace version if different)
BUNDLETOOL_JAR="$HOME/.gradle/caches/modules-2/files-2.1/com.android.tools.build/bundletool/1.9.0/e144fc87490d12ee601c79dbcb60798a23d1b702/bundletool-1.9.0.jar"

# Convert AAB to APKS (universal APK mode)
java -jar "$BUNDLETOOL_JAR" build-apks \
  --bundle=build-1766695539882.aab \
  --output=build-1766695539882.apks \
  --mode=universal \
  --ks=android/app/release.keystore \
  --ks-pass=pass:your-keystore-password \
  --ks-key-alias=your-key-alias \
  --key-pass=pass:your-key-password

# If using Google Play App Signing (managed keystore), use:
java -jar "$BUNDLETOOL_JAR" build-apks \
  --bundle=build-1766695539882.aab \
  --output=build-1766695539882.apks \
  --mode=universal
```

### Option B: Download latest bundletool

```bash
# Download latest bundletool
cd /Users/amirov/Desktop/Working/google-InfiNetHub
curl -L -o bundletool.jar https://github.com/google/bundletool/releases/latest/download/bundletool-all-1.15.6.jar

# Convert AAB to APKS
java -jar bundletool.jar build-apks \
  --bundle=build-1766695539882.aab \
  --output=build-1766695539882.apks \
  --mode=universal
```

### Step 2: Extract APK from APKS

```bash
# APKS is just a ZIP file - extract it
unzip build-1766695539882.apks -d build-extracted

# The universal APK will be in the extracted folder
ls -lh build-extracted/universal.apk
```

## Step 2: Verify Native Library Alignment

### Method 1: Using readelf (Linux) or otool (macOS)

```bash
# Extract native libraries from APK
unzip -q build-extracted/universal.apk -d apk-extracted

# Check alignment of each native library
for lib in $(find apk-extracted/lib -name "*.so"); do
    echo "Checking: $lib"
    
    # On macOS, use otool
    otool -l "$lib" | grep -A 3 "LC_SEGMENT" | grep -i "align"
    
    # On Linux, use readelf
    # readelf -l "$lib" | grep -i "LOAD" | head -1
done
```

### Method 2: Using Python script

```bash
# Create a Python script to check alignment
cat > check_lib_alignment.py << 'EOF'
import zipfile
import struct
import sys

def check_alignment(apk_path):
    """Check native library alignment in APK"""
    with zipfile.ZipFile(apk_path, 'r') as apk:
        for name in apk.namelist():
            if name.startswith('lib/') and name.endswith('.so'):
                data = apk.read(name)
                # Check ELF header alignment
                if data[:4] == b'\x7fELF':
                    # Read program header alignment (offset 0x20 for 32-bit, 0x30 for 64-bit)
                    ei_class = data[4]
                    if ei_class == 1:  # 32-bit
                        p_align_offset = 0x20
                    else:  # 64-bit
                        p_align_offset = 0x30
                    
                    if len(data) > p_align_offset + 8:
                        alignment = struct.unpack('<Q', data[p_align_offset:p_align_offset+8])[0]
                        print(f"{name}: alignment = {alignment} bytes ({'✓ 16KB+' if alignment >= 16384 else '✗ < 16KB'})")

if __name__ == '__main__':
    check_alignment(sys.argv[1])
EOF

# Run the script
python3 check_lib_alignment.py build-extracted/universal.apk
```

### Method 3: Quick verification script

```bash
# Simple check using zipinfo and file analysis
unzip -l build-extracted/universal.apk | grep "lib/.*\.so$"

# Check if libraries exist and are properly packaged
for arch in arm64-v8a armeabi-v7a x86 x86_64; do
    if [ -d "apk-extracted/lib/$arch" ]; then
        echo "✓ Found libraries for $arch:"
        ls -lh apk-extracted/lib/$arch/*.so | head -5
    fi
done
```

## Step 3: Use Updated Verification Script

The updated `verify-google-play-warnings.sh` script can now automatically:
1. Convert AAB to APK using bundletool (if available)
2. Extract and verify native library alignment
3. Check all three Google Play Console warnings

Just run:
```bash
./verify-google-play-warnings.sh build-1766695539882.aab
```

The script will automatically detect and use bundletool if available!






