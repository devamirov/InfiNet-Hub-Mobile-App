#!/bin/bash

# Quick script to run bundletool with the correct Java path
# Usage: ./run-bundletool.sh build-1766695539882.aab

cd /Users/amirov/Desktop/Working/google-InfiNetHub

JAVA_BIN="/usr/local/opt/openjdk/bin/java"
BUNDLETOOL_JAR="./bundletool.jar"

if [ ! -f "$JAVA_BIN" ]; then
    echo "Error: Java not found at $JAVA_BIN"
    echo "Please install Java: brew install openjdk"
    exit 1
fi

if [ ! -f "$BUNDLETOOL_JAR" ]; then
    echo "Error: bundletool.jar not found"
    echo "Downloading..."
    curl -L "https://github.com/google/bundletool/releases/download/1.15.6/bundletool-all-1.15.6.jar" -o bundletool.jar
fi

AAB_FILE="${1:-build-1766695539882.aab}"
OUTPUT_FILE="${AAB_FILE%.aab}.apks"

echo "Converting $AAB_FILE to $OUTPUT_FILE..."
"$JAVA_BIN" -jar "$BUNDLETOOL_JAR" build-apks \
  --bundle="$AAB_FILE" \
  --output="$OUTPUT_FILE" \
  --mode=universal

if [ $? -eq 0 ]; then
    echo ""
    echo "✓ Success! APKS file created: $OUTPUT_FILE"
    echo ""
    echo "To extract the APK:"
    echo "  unzip $OUTPUT_FILE -d build-extracted"
    echo "  ls -lh build-extracted/universal.apk"
else
    echo "✗ Conversion failed"
    exit 1
fi






