# iOS App Troubleshooting Guide

## Quick Fix Steps

### Step 1: Check Device Trust
1. On your iPhone/iPad, go to **Settings > General > VPN & Device Management** (or **Device Management**)
2. Find your developer certificate (usually shows your Apple ID or team name)
3. Tap it and select **Trust [Your Developer Name]**
4. Confirm by tapping **Trust**

### Step 2: Rebuild and Reinstall
1. Connect your device to your Mac via USB
2. Open Xcode
3. Open the workspace: `ios-InfiNetHub/ios/InfiNet.xcworkspace`
4. Select your device from the device dropdown (top toolbar)
5. Clean build folder: **Product > Clean Build Folder** (Shift+Cmd+K)
6. Build and run: **Product > Run** (Cmd+R)

### Step 3: Check Code Signing
1. In Xcode, select the **InfiNet** project in the left sidebar
2. Select the **InfiNet** target
3. Go to **Signing & Capabilities** tab
4. Make sure:
   - ✅ "Automatically manage signing" is checked
   - Your Apple ID/Team is selected
   - Bundle Identifier matches: `services.infinet.hub`

### Step 4: Alternative - Rebuild via Terminal
If Xcode doesn't work, try rebuilding via Expo:

```bash
cd ios-InfiNetHub
npm install
cd ios
pod install
cd ..
npx expo run:ios --device
```

### Step 5: Check Device Logs
If the app crashes, check logs:
1. In Xcode: **Window > Devices and Simulators**
2. Select your device
3. Click **View Device Logs**
4. Look for recent crash logs with your app name

## Common Error Messages

### "Untrusted Developer"
- Solution: Go to Settings > General > VPN & Device Management and trust the developer

### "App Installation Failed"
- Solution: Delete the app from your device, then rebuild and reinstall

### "Code Signing Error"
- Solution: Check your Apple Developer account, regenerate certificates if needed

### App Crashes on Launch
- Check device logs in Xcode
- Verify all dependencies are installed: `cd ios && pod install`
- Try a clean build


