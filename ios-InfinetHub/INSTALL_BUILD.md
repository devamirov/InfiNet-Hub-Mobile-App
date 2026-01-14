# How to Install/Run an Already-Built iOS App

## Method 1: Using Xcode (Easiest)

1. **Open Xcode**
2. **Open the workspace**: `ios-InfiNetHub/ios/InfiNet.xcworkspace`
3. **Connect your device** via USB
4. **Select your device** from the device dropdown (top toolbar)
5. **Product > Run** (Cmd+R) - This will install the existing build if it's up to date, or rebuild if needed

## Method 2: Using Command Line (Quick Install)

### Find the Built App
The app is typically located at:
```
~/Library/Developer/Xcode/DerivedData/InfiNet-*/Build/Products/Debug-iphoneos/InfiNet.app
```

### Install Using xcrun devicectl (macOS 15+)
```bash
cd ios-InfiNetHub
xcrun devicectl device install app --device 00008120-000E4C522200C01E \
  ~/Library/Developer/Xcode/DerivedData/InfiNet-*/Build/Products/Debug-iphoneos/InfiNet.app
```

### Install Using ios-deploy (if installed)
```bash
ios-deploy --bundle ~/Library/Developer/Xcode/DerivedData/InfiNet-*/Build/Products/Debug-iphoneos/InfiNet.app
```

## Method 3: Using Expo (Recommended - Handles Everything)

This will use the existing build if available, or rebuild if needed:

```bash
cd ios-InfiNetHub
npx expo run:ios -d 00008120-000E4C522200C01E --no-build-cache
```

The `--no-build-cache` flag ensures it uses the latest build.

## Method 4: Create an IPA and Install

If you want a distributable file:

1. **Archive in Xcode**: Product > Archive
2. **Export**: Window > Organizer > Distribute App > Development
3. **Install IPA**: Use Apple Configurator 2 or Xcode

## Quick Reference

**Your Device UDID**: `00008120-000E4C522200C01E`

**Most Common Command**:
```bash
cd ios-InfiNetHub && npx expo run:ios -d 00008120-000E4C522200C01E
```

This will:
- Use existing build if code hasn't changed
- Rebuild if needed
- Install on your device
- Start Metro bundler

