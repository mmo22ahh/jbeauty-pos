#!/usr/bin/env bash
set -euo pipefail

DIR="$(cd "$(dirname "$0")" && pwd)"
ROOT="$(cd "$DIR/.." && pwd)"
SDK="${ANDROID_HOME:-$HOME/Library/Android/sdk}"
BUILD_TOOLS="$SDK/build-tools/36.0.0"
PLATFORM="$SDK/platforms/android-37.0/android.jar"

if [[ -z "${JAVA_HOME:-}" ]]; then
  echo "ERROR: JAVA_HOME is not set" >&2
  exit 1
fi
export PATH="$JAVA_HOME/bin:$BUILD_TOOLS:$PATH"

mkdir -p "$DIR/build/gen" "$DIR/build/classes" "$DIR/build/dex" "$ROOT/releases"
rm -rf "$DIR/build/res.zip" "$DIR/build/unsigned.apk" "$DIR/build/aligned.apk" "$DIR/build/gen/"* "$DIR/build/classes/"* "$DIR/build/dex/"*

echo "[1/6] Compiling Android resources with aapt2..."
"$BUILD_TOOLS/aapt2" compile --dir "$DIR/res" -o "$DIR/build/res.zip"

echo "[2/6] Linking resources and manifest..."
"$BUILD_TOOLS/aapt2" link \
  -o "$DIR/build/unsigned.apk" \
  -I "$PLATFORM" \
  --manifest "$DIR/AndroidManifest.xml" \
  --java "$DIR/build/gen" \
  "$DIR/build/res.zip" \
  --auto-add-overlay

echo "[3/6] Compiling Java sources..."
"$JAVA_HOME/bin/javac" --release 11 \
  -cp "$PLATFORM" \
  -d "$DIR/build/classes" \
  "$DIR/src/clinic/jbeauty/pos/MainActivity.java" \
  "$DIR/build/gen/clinic/jbeauty/pos/R.java"

echo "[4/6] Converting bytecode to DEX with d8..."
CLASS_FILES=()
while IFS= read -r -d '' f; do
  CLASS_FILES+=("$f")
done < <(find "$DIR/build/classes" -name '*.class' -print0)

"$BUILD_TOOLS/d8" \
  --min-api 24 \
  --lib "$PLATFORM" \
  --output "$DIR/build/dex" \
  "${CLASS_FILES[@]}"

echo "[5/6] Packaging classes.dex and aligning APK..."
(cd "$DIR/build/dex" && zip -q -u "$DIR/build/unsigned.apk" classes.dex)
"$BUILD_TOOLS/zipalign" -f -p 4 "$DIR/build/unsigned.apk" "$DIR/build/aligned.apk"

KEYSTORE="$DIR/jbeauty-release.jks"
if [[ ! -f "$KEYSTORE" ]]; then
  echo "[5.5/6] Creating signing keystore..."
  "$JAVA_HOME/bin/keytool" -genkeypair -v \
    -keystore "$KEYSTORE" \
    -storepass jbeauty2026 \
    -keypass jbeauty2026 \
    -alias jbeauty \
    -keyalg RSA \
    -keysize 2048 \
    -validity 10000 \
    -dname "CN=jBeauty Clinic, OU=POS, O=jBeauty, L=Cairo, C=EG"
fi

echo "[6/6] Signing and verifying jBeauty.apk..."
"$BUILD_TOOLS/apksigner" sign \
  --ks "$KEYSTORE" \
  --ks-pass pass:jbeauty2026 \
  --key-pass pass:jbeauty2026 \
  --ks-key-alias jbeauty \
  --out "$ROOT/releases/jBeauty.apk" \
  "$DIR/build/aligned.apk"

"$BUILD_TOOLS/apksigner" verify --verbose "$ROOT/releases/jBeauty.apk"
ls -lh "$ROOT/releases/jBeauty.apk"
echo "SUCCESS: Built signed Android APK at $ROOT/releases/jBeauty.apk"
