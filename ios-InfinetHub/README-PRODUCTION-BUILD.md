# Production Build Configuration Guide

## ✅ What's Configured

All production build configurations are properly set up:

1. **APNS Entitlements**: Will be set to `production` automatically by EAS Build when using `--profile production` with `distribution: "store"`
2. **Notification Permission**: `NSUserNotificationsUsageDescription` added to Info.plist
3. **Minimum iOS Version**: Set to `15.1` in all configuration files
4. **Version Numbers**: Aligned across all files (Build 6, Version 1.0.0)
5. **Distribution**: Configured for App Store submission

## 🚀 Build Command

Use this command to build for App Store submission:

```bash
cd /Users/amirov/Desktop/Working/ios-InfiNetHub && \
npx eas-cli build --platform ios --profile production --local
```

**What this ensures:**
- ✅ Uses `production` profile from `eas.json`
- ✅ Sets `distribution: "store"` (configured in eas.json)
- ✅ Builds with Release configuration
- ✅ `expo-notifications` plugin automatically sets APNS to `production`
- ✅ All configurations from `app.json` are applied
- ✅ Builds locally on your machine

## 🔍 Verify Production Build

After the build completes, verify the IPA:

### Method 1: Use the Verification Script

```bash
cd /Users/amirov/Desktop/Working/ios-InfiNetHub
./verify-production-build.sh path/to/your-build.ipa
```

This will check:
- ✅ APNS environment (should be `production`)
- ✅ Minimum iOS version (should be `15.1`)
- ✅ Notification permission description
- ✅ Build number and version
- ✅ Code signing (should be App Store)

### Method 2: Manual Verification

1. **Check APNS Entitlements:**
```bash
unzip -q your-app.ipa -d temp_dir
codesign -d --entitlements - temp_dir/Payload/InfiNet.app | grep aps-environment
```
Should show: `<string>production</string>`

2. **Check Info.plist:**
```bash
plutil -extract LSMinimumSystemVersion raw temp_dir/Payload/InfiNet.app/Info.plist
```
Should show: `15.1`

3. **Check Notification Permission:**
```bash
plutil -extract NSUserNotificationsUsageDescription raw temp_dir/Payload/InfiNet.app/Info.plist
```
Should show the description text.

## ⚠️ Important Notes

1. **APNS Environment**: 
   - EAS Build with `--profile production` and `distribution: "store"` automatically sets `aps-environment` to `production`
   - The `expo-notifications` plugin also ensures this is set correctly
   - Local development builds will use `development` (this is correct)

2. **Version Incrementing**:
   - `autoIncrement: true` in eas.json will increment build number
   - But `appVersionSource: "local"` uses the version from `app.json`
   - Current build number: **6**

3. **Distribution**:
   - Must use `--profile production` for App Store builds
   - The `distribution: "store"` setting in eas.json ensures App Store signing

## 🎯 Production Checklist

Before submitting to App Store:

- [ ] Build with `--profile production --local`
- [ ] Verify APNS is `production` (use verification script)
- [ ] Verify minimum iOS version is `15.1`
- [ ] Verify notification permission description is present
- [ ] Test the app on a physical device
- [ ] Verify push notifications work (if applicable)

## 📝 Files Modified

- `eas.json`: Added `distribution: "store"` and `buildConfiguration: "Release"` for production
- `app.json`: Added `deploymentTarget: "15.1"` and `NSUserNotificationsUsageDescription`
- `ios/InfiNet/Info.plist`: Updated `LSMinimumSystemVersion` to `15.1`
- `ios/InfiNet.xcodeproj/project.pbxproj`: Updated `CURRENT_PROJECT_VERSION` to `6`











