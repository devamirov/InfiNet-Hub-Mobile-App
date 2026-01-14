# Google Play Console Warning Verification

## Quick Command

Run the verification script from the `google-InfiNetHub` directory:

```bash
cd /Users/amirov/Desktop/Working/google-InfiNetHub
./verify-google-play-warnings.sh build-1766695539882.aab
```

Or if you're already in the `google-InfiNetHub` directory:

```bash
./verify-google-play-warnings.sh build-1766695539882.aab
```

Or with full path:

```bash
./verify-google-play-warnings.sh ./build-1766695539882.aab
```

## What the script checks:

1. **Deprecated edge-to-edge APIs (Android 15)**
   - Verifies MainActivity.kt uses WindowInsetsController (not deprecated systemUiVisibility)

2. **Resizability and orientation restrictions (Android 16)**
   - Verifies app.json has orientation: "default"
   - Checks for no screen orientation restrictions

3. **16 KB native library alignment (Android 16)**
   - Verifies expo.useLegacyPackaging=false
   - Checks build.gradle configuration

## Expected Output:

If all warnings are resolved, you should see:
```
✅ ALL GOOGLE PLAY CONSOLE WARNINGS APPEAR TO BE RESOLVED
Your AAB build should pass Google Play Console validation
```






