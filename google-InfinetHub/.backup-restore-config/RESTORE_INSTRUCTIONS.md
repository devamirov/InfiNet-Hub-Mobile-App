# Restore Instructions

After running `npx expo prebuild --platform android` to regenerate the icon, restore the following files:

## Files to Restore:

1. **MainActivity.kt**
   - Location: `android/app/src/main/java/services/infinet/hub/MainActivity.kt`
   - Backup: `.backup-restore-config/MainActivity.kt`
   - Contains: Transparent navigation bar + immersive mode code

2. **build.gradle**
   - Location: `android/app/build.gradle`
   - Backup: `.backup-restore-config/build.gradle`
   - Contains: versionCode 14, release signing config, minifyEnabled, shrinkResources, ProGuard config

3. **proguard-rules.pro**
   - Location: `android/app/proguard-rules.pro`
   - Backup: `.backup-restore-config/proguard-rules.pro`
   - Note: Current backup only has minimal rules. If you have a comprehensive 195-line version, restore that instead.

4. **gradle.properties**
   - Location: `android/gradle.properties`
   - Backup: `.backup-restore-config/gradle.properties`
   - Add these lines if missing:
     - `android.enableMinifyInReleaseBuilds=true`
     - `android.enableR8.fullMode=true`

5. **release.keystore**
   - Location: `android/app/release.keystore`
   - Status: NOT FOUND in current directory
   - Action: You'll need to restore this from your own backup or regenerate it.

## Quick Restore Commands:

```bash
# Restore MainActivity.kt
cp .backup-restore-config/MainActivity.kt android/app/src/main/java/services/infinet/hub/MainActivity.kt

# Restore build.gradle
cp .backup-restore-config/build.gradle android/app/build.gradle

# Restore proguard-rules.pro
cp .backup-restore-config/proguard-rules.pro android/app/proguard-rules.pro

# Restore gradle.properties (or merge manually to add missing properties)
cp .backup-restore-config/gradle.properties android/gradle.properties
```

## Additional Notes:

- **versionCode**: Set to 14 in build.gradle (user requested, not 15)
- **namespace & applicationId**: Should be "services.infinet.hub" (not "com.infinet")
- **release.keystore**: Make sure this file exists in `android/app/` directory
- **ProGuard Rules**: Current backup is minimal. If you have comprehensive rules, restore those instead.













