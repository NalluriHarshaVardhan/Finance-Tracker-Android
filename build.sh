#!/usr/bin/env bash
# Builds a signed release APK without Gradle / Android Studio.
# Needs: JDK 17 (JAVA_HOME) and Android SDK build-tools 34 + platform 34 (ANDROID_HOME).
# Signing key: $KEYSTORE (default ~/workspace/tools/finance-release.keystore),
# password from $KEYSTORE_PASSWORD (default: finance-tracker). The keystore is
# NEVER committed to git — keep it safe, updates must be signed with the same key.
set -euo pipefail
cd "$(dirname "$0")"

JAVA_HOME="${JAVA_HOME:-$HOME/workspace/tools/jdk}"
ANDROID_HOME="${ANDROID_HOME:-$HOME/workspace/tools/android-sdk}"
KEYSTORE="${KEYSTORE:-$HOME/workspace/tools/finance-release.keystore}"
KEYSTORE_PASSWORD="${KEYSTORE_PASSWORD:-finance-tracker}"
export JAVA_HOME ANDROID_HOME
export PATH="$JAVA_HOME/bin:$PATH"

BT="$ANDROID_HOME/build-tools/34.0.0"
PLATFORM="$ANDROID_HOME/platforms/android-34/android.jar"
OUT="build"
rm -rf "$OUT"
mkdir -p "$OUT/classes" "$OUT/dex"

echo "==> Compiling resources"
"$BT/aapt2" compile --dir app/src/main/res -o "$OUT/res.zip"
"$BT/aapt2" link -o "$OUT/unsigned.apk" -I "$PLATFORM" \
  --manifest app/src/main/AndroidManifest.xml \
  -A app/src/main/assets \
  "$OUT/res.zip"

echo "==> Compiling Java"
javac -encoding UTF-8 -source 17 -target 17 -cp "$PLATFORM" -d "$OUT/classes" \
  app/src/main/java/com/harsha/financetracker/MainActivity.java

echo "==> Dexing"
"$BT/d8" --lib "$PLATFORM" --min-api 26 --output "$OUT/dex" \
  $(find "$OUT/classes" -name '*.class')

echo "==> Packaging"
cd "$OUT"
zip -q unsigned.apk -j dex/classes.dex
cd ..
"$BT/zipalign" -f 4 "$OUT/unsigned.apk" "$OUT/aligned.apk"

if [ ! -f "$KEYSTORE" ]; then
  echo "==> Creating signing keystore at $KEYSTORE"
  mkdir -p "$(dirname "$KEYSTORE")"
  keytool -genkeypair -keystore "$KEYSTORE" -alias finance \
    -keyalg RSA -keysize 2048 -validity 10000 \
    -storepass "$KEYSTORE_PASSWORD" -keypass "$KEYSTORE_PASSWORD" \
    -dname "CN=Harsha Vardhan, O=Finance Tracker, C=IN"
fi

echo "==> Signing"
"$BT/apksigner" sign --ks "$KEYSTORE" \
  --ks-pass "pass:$KEYSTORE_PASSWORD" --key-pass "pass:$KEYSTORE_PASSWORD" \
  --out "$OUT/FinanceTracker.apk" "$OUT/aligned.apk"
"$BT/apksigner" verify --verbose "$OUT/FinanceTracker.apk"
ls -lh "$OUT/FinanceTracker.apk"
echo "BUILD_OK $OUT/FinanceTracker.apk"
