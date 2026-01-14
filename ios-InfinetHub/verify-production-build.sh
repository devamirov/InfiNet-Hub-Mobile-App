#!/bin/bash

# Script to verify production build configuration
# Run this after building your IPA

echo "🔍 Verifying Production Build Configuration..."
echo ""

IPA_PATH="$1"

if [ -z "$IPA_PATH" ]; then
    echo "❌ Error: Please provide path to IPA file"
    echo "Usage: ./verify-production-build.sh path/to/your-app.ipa"
    exit 1
fi

if [ ! -f "$IPA_PATH" ]; then
    echo "❌ Error: IPA file not found at: $IPA_PATH"
    exit 1
fi

echo "📦 Extracting IPA..."
TEMP_DIR=$(mktemp -d)
unzip -q "$IPA_PATH" -d "$TEMP_DIR"

APP_PATH=$(find "$TEMP_DIR" -name "*.app" -type d | head -n 1)

if [ -z "$APP_PATH" ]; then
    echo "❌ Error: Could not find .app bundle in IPA"
    rm -rf "$TEMP_DIR"
    exit 1
fi

echo "✅ IPA extracted successfully"
echo ""

# Check entitlements
echo "📋 Checking Entitlements..."
ENTITLEMENTS=$(codesign -d --entitlements - "$APP_PATH" 2>/dev/null)

# Also check provisioning profile for APNS
PROVISIONING_PROFILE="$APP_PATH/embedded.mobileprovision"
APS_ENV=""

# Check in entitlements first
if echo "$ENTITLEMENTS" | grep -q "aps-environment"; then
    APS_ENV=$(echo "$ENTITLEMENTS" | grep -A 1 "aps-environment" | grep -o "<string>.*</string>" | sed 's/<string>//;s/<\/string>//' | tr -d ' ')
fi

# If not found in entitlements, check provisioning profile
if [ -z "$APS_ENV" ] && [ -f "$PROVISIONING_PROFILE" ]; then
    APS_ENV=$(security cms -D -i "$PROVISIONING_PROFILE" 2>/dev/null | grep -A 1 "aps-environment" | grep -o "<string>.*</string>" | sed 's/<string>//;s/<\/string>//' | tr -d ' ')
fi

if [ "$APS_ENV" = "production" ]; then
    echo "✅ APNS Environment: production (CORRECT)"
elif [ ! -z "$APS_ENV" ]; then
    echo "❌ APNS Environment: $APS_ENV (SHOULD BE 'production')"
else
    echo "⚠️  APNS Environment: Not found (may be missing expo-notifications or not configured)"
    echo "   ℹ️  Note: If you're not using push notifications, this is OK"
fi

# Check Info.plist configurations
echo ""
echo "📋 Checking Info.plist..."
INFO_PLIST="$APP_PATH/Info.plist"

if [ -f "$INFO_PLIST" ]; then
    # Check minimum iOS version
    MIN_VERSION=$(plutil -extract LSMinimumSystemVersion raw "$INFO_PLIST" 2>/dev/null)
    if [ "$MIN_VERSION" = "15.1" ]; then
        echo "✅ Minimum iOS Version: $MIN_VERSION (CORRECT)"
    else
        echo "⚠️  Minimum iOS Version: $MIN_VERSION (Expected: 15.1)"
    fi
    
    # Check build number
    BUILD_NUM=$(plutil -extract CFBundleVersion raw "$INFO_PLIST" 2>/dev/null)
    echo "📱 Build Number: $BUILD_NUM"
    
    # Check version
    VERSION=$(plutil -extract CFBundleShortVersionString raw "$INFO_PLIST" 2>/dev/null)
    echo "📱 Version: $VERSION"
    
    # Check notification permission
    if plutil -extract NSUserNotificationsUsageDescription raw "$INFO_PLIST" > /dev/null 2>&1; then
        echo "✅ Notification Permission Description: Present"
    else
        echo "❌ Notification Permission Description: MISSING"
    fi
    
    # Check encryption key (ITSAppUsesNonExemptEncryption)
    echo ""
    echo "📋 Checking App Encryption Configuration..."
    ENCRYPTION_KEY=$(plutil -extract ITSAppUsesNonExemptEncryption raw "$INFO_PLIST" 2>/dev/null)
    if [ "$ENCRYPTION_KEY" = "0" ] || [ "$ENCRYPTION_KEY" = "false" ]; then
        echo "✅ Encryption Key: ITSAppUsesNonExemptEncryption = false (CORRECT - Standard encryption only)"
    elif [ "$ENCRYPTION_KEY" = "1" ] || [ "$ENCRYPTION_KEY" = "true" ]; then
        echo "⚠️  Encryption Key: ITSAppUsesNonExemptEncryption = true (May require export compliance documentation)"
    elif [ ! -z "$ENCRYPTION_KEY" ]; then
        echo "⚠️  Encryption Key: ITSAppUsesNonExemptEncryption = $ENCRYPTION_KEY (Unexpected value)"
    else
        echo "❌ Encryption Key: ITSAppUsesNonExemptEncryption MISSING"
        echo "   ℹ️  Add 'ITSAppUsesNonExemptEncryption' = false to Info.plist to bypass export compliance"
    fi
fi

# Check API URL in JavaScript bundle
echo ""
echo "📋 Checking API URL Configuration..."
EXPECTED_API_URL="https://infi.live"
API_URL_FOUND=""
API_URLS_FOUND=()

# Search for API URL in JavaScript bundle files
JS_BUNDLE=$(find "$APP_PATH" -name "*.jsbundle" -o -name "main.jsbundle" -o -name "index.bundle" 2>/dev/null | head -n 1)
ASSETS_DIR="$APP_PATH/assets"

# Check in JS bundle if found (handle binary files with -a flag or strings command)
if [ ! -z "$JS_BUNDLE" ] && [ -f "$JS_BUNDLE" ]; then
    # First try grep with -a flag for binary files
    while IFS= read -r url; do
        if [ ! -z "$url" ] && [[ ! " ${API_URLS_FOUND[@]} " =~ " ${url} " ]]; then
            API_URLS_FOUND+=("$url")
        fi
    done < <(grep -aoE "https://[a-zA-Z0-9.-]+\.(live|services)" "$JS_BUNDLE" 2>/dev/null | sort -u)
    
    # If nothing found, try strings command (better for binary files)
    if [ ${#API_URLS_FOUND[@]} -eq 0 ]; then
        while IFS= read -r url; do
            if [ ! -z "$url" ] && echo "$url" | grep -qE "https://[a-zA-Z0-9.-]+\.(live|services)" && [[ ! " ${API_URLS_FOUND[@]} " =~ " ${url} " ]]; then
                API_URLS_FOUND+=("$url")
            fi
        done < <(strings "$JS_BUNDLE" 2>/dev/null | grep -oE "https://[a-zA-Z0-9.-]+\.(live|services)" | sort -u)
    fi
fi

# Also check in assets directory (Expo bundles JS in assets)
if [ ${#API_URLS_FOUND[@]} -eq 0 ] && [ -d "$ASSETS_DIR" ]; then
    for asset_file in "$ASSETS_DIR"/*; do
        if [ -f "$asset_file" ]; then
            while IFS= read -r url; do
                if [ ! -z "$url" ] && [[ ! " ${API_URLS_FOUND[@]} " =~ " ${url} " ]]; then
                    API_URLS_FOUND+=("$url")
                fi
            done < <(grep -aoE "https://[a-zA-Z0-9.-]+\.(live|services)" "$asset_file" 2>/dev/null | sort -u)
        fi
    done
fi

# Check in all text files in the app bundle
if [ ${#API_URLS_FOUND[@]} -eq 0 ]; then
    while IFS= read -r url; do
        if [ ! -z "$url" ] && [[ ! " ${API_URLS_FOUND[@]} " =~ " ${url} " ]]; then
            API_URLS_FOUND+=("$url")
        fi
    done < <(find "$APP_PATH" -type f \( -name "*.js" -o -name "*.json" -o -name "*.txt" \) -exec grep -aoE "https://[a-zA-Z0-9.-]+\.(live|services)" {} \; 2>/dev/null | sort -u)
fi

# Check if API URL matches expected production URL
if [ ${#API_URLS_FOUND[@]} -gt 0 ]; then
    FOUND_PRODUCTION=false
    for url in "${API_URLS_FOUND[@]}"; do
        if echo "$url" | grep -q "$EXPECTED_API_URL"; then
            echo "✅ API URL Found: $url (CORRECT - Production)"
            FOUND_PRODUCTION=true
        else
            echo "⚠️  API URL Found: $url"
        fi
    done
    if [ "$FOUND_PRODUCTION" = false ]; then
        echo "❌ Expected production API URL ($EXPECTED_API_URL) not found!"
        echo "   Found URLs: ${API_URLS_FOUND[*]}"
    fi
else
    echo "⚠️  API URL: Not found in bundle (may be obfuscated, minified, or in native code)"
    echo "   ℹ️  Note: Expected production URL: $EXPECTED_API_URL"
    echo "   ℹ️  This is OK if the URL is obfuscated in the production build"
fi

# Check signing
echo ""
echo "📋 Checking Code Signing..."
SIGNING_INFO=$(codesign -dv --verbose=4 "$APP_PATH" 2>&1)
PROVISIONING_PROFILE="$APP_PATH/embedded.mobileprovision"

# Check provisioning profile for distribution type
DISTRIBUTION_TYPE=""
if [ -f "$PROVISIONING_PROFILE" ]; then
    PROVISIONING_DATA=$(security cms -D -i "$PROVISIONING_PROFILE" 2>/dev/null)
    
    # Check for App Store provisioning profile
    if echo "$PROVISIONING_DATA" | grep -q "ProvisionedDevices"; then
        # Has device list = Development or Ad Hoc
        if echo "$PROVISIONING_DATA" | grep -q "ProvisionedDevices</key>" && echo "$PROVISIONING_DATA" | grep -q "<array>"; then
            DISTRIBUTION_TYPE="Development/Ad Hoc"
        fi
    else
        # No device list = App Store or Enterprise
        if echo "$PROVISIONING_DATA" | grep -q "ProvisionedDevices</key>" && ! echo "$PROVISIONING_DATA" | grep -A 5 "ProvisionedDevices" | grep -q "<array>"; then
            DISTRIBUTION_TYPE="App Store"
        fi
    fi
    
    # Also check for AppStore in the profile name/type
    if echo "$PROVISIONING_DATA" | grep -qi "AppStore\|Distribution"; then
        DISTRIBUTION_TYPE="App Store"
    fi
fi

# Check codesign authority
if echo "$SIGNING_INFO" | grep -q "iPhone Distribution"; then
    DISTRIBUTION_TYPE="App Store"
elif echo "$SIGNING_INFO" | grep -q "iPhone Developer"; then
    DISTRIBUTION_TYPE="Development"
fi

if [ "$DISTRIBUTION_TYPE" = "App Store" ]; then
    echo "✅ Distribution: App Store (CORRECT)"
elif [ "$DISTRIBUTION_TYPE" = "Development" ] || [ "$DISTRIBUTION_TYPE" = "Development/Ad Hoc" ]; then
    echo "❌ Distribution: $DISTRIBUTION_TYPE (SHOULD BE App Store)"
else
    # Try to get more info from codesign
    AUTHORITY=$(echo "$SIGNING_INFO" | grep -i "Authority" | head -1)
    if echo "$AUTHORITY" | grep -q "Distribution"; then
        echo "✅ Distribution: App Store (detected from signing authority)"
    elif echo "$AUTHORITY" | grep -q "Developer"; then
        echo "⚠️  Distribution: Development (check your build profile)"
    else
        echo "ℹ️  Distribution: Could not determine (check manually with: codesign -dv --verbose=4)"
        echo "   Note: If using --profile production with distribution:store, it should be App Store"
    fi
fi

# Cleanup
rm -rf "$TEMP_DIR"

echo ""
echo "✅ Verification complete!"
echo ""
echo "📝 Summary:"
echo "   - If all items show ✅, your build is production-ready"
echo "   - If any items show ❌, fix the configuration and rebuild"
echo "   - For APNS: Must be 'production' for App Store submission"


