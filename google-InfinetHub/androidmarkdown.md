# Build Fix & Status Summary

- Target: `google-InfiNetHub` Android (v17), 16KB page size requirement.
- NDK pinned: `26.1.10909125`; `useLegacyPackaging=false` set in `android/app/build.gradle`; `versionCode` set to 17.
- Orientation & edge-to-edge: `orientation: "default"` in `app.json`; `MainActivity` uses `WindowInsetsController` only (no deprecated `systemUiVisibility`); transparent nav bar enabled.
- React Native C++ fix: `graphicsConversions.h` patched to replace `std::format` with `std::ostringstream`; fix script `scripts/fix-react-native-format.js` runs on postinstall; local file already patched.
- Gradle/NDK tooling: cmdline-tools installed; caches cleaned (`~/.gradle/caches/*`, `.cxx` dirs) to force rebuild with patched headers.
- Current action: Local AAB build running via `npx eas-cli build --local --platform android --profile local-aab --non-interactive`. Awaiting output to confirm success or new errors.

If build fails again:
1) Ensure postinstall ran: `npm install` then `node scripts/fix-react-native-format.js`.
2) Re-run the local AAB build; capture last ~100 lines of error for diagnosis.


