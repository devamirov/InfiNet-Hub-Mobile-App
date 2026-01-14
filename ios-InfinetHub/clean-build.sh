#!/bin/bash

# Clean Build Script for iOS InfiNetHub
# This script performs a complete clean build

set -e

echo "🧹 Starting clean build process..."

# Navigate to project root
cd "$(dirname "$0")"

# Step 1: Clean Xcode build artifacts
echo "📦 Cleaning Xcode build artifacts..."
rm -rf ios/build
rm -rf ios/DerivedData
rm -rf ~/Library/Developer/Xcode/DerivedData/*

# Step 2: Clean CocoaPods
echo "🍫 Cleaning CocoaPods..."
cd ios
rm -rf Pods
rm -rf Podfile.lock
rm -rf .xcode.env.local

# Step 3: Clean node modules (optional, uncomment if needed)
# echo "📚 Cleaning node modules..."
# cd ..
# rm -rf node_modules

# Step 4: Reinstall CocoaPods
echo "📥 Reinstalling CocoaPods..."
pod install --repo-update

# Step 5: Clean Metro bundler cache
echo "🚇 Cleaning Metro bundler cache..."
cd ..
npx expo start --clear

echo ""
echo "✅ Clean build preparation complete!"
echo ""
echo "Next steps:"
echo "1. Make sure your iOS device is connected"
echo "2. Run: npx expo run:ios --device"
echo "   OR open ios/InfiNet.xcworkspace in Xcode and build from there"


