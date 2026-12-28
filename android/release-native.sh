#!/usr/bin/env bash
# Construit, signe et publie l'APK de l'application native (sans WebView).
set -euo pipefail
cd "$(dirname "$0")"

SDK="${ANDROID_SDK_ROOT:-C:/Users/pccua/AppData/Local/Android/Sdk}"
BUILD_TOOLS="$SDK/build-tools/34.0.0"
KEY_DIR="${IZOTRA_KEY_DIR:-$HOME/.qoder/android-keys}"
KEYSTORE="$KEY_DIR/izotra-release.jks"
KEY_INFO="$KEY_DIR/keystore-info.txt"
OUTPUT="../public/downloads/gestion-bus-native.apk"

[ -n "${JAVA_HOME:-}" ] || { echo "Definir JAVA_HOME vers un JDK 17."; exit 1; }
[ -f "$KEYSTORE" ] || { echo "Cle introuvable : $KEYSTORE"; exit 1; }
[ -f "$KEY_INFO" ] || { echo "Fichier $KEY_INFO introuvable."; exit 1; }

PASSWORD=$(sed -n 's/^password=//p' "$KEY_INFO")
WORK="native/build/outputs/apk/release"

./gradlew.bat :native:assembleRelease --console=plain

"$BUILD_TOOLS/zipalign.exe" -p -f 4 "$WORK/native-release-unsigned.apk" "$WORK/aligned.apk"
"$BUILD_TOOLS/apksigner.bat" sign \
  --ks "$KEYSTORE" --ks-key-alias izotra \
  --ks-pass "pass:$PASSWORD" --key-pass "pass:$PASSWORD" \
  --out "$WORK/gestion-bus-native.apk" "$WORK/aligned.apk"
"$BUILD_TOOLS/apksigner.bat" verify --print-certs "$WORK/gestion-bus-native.apk"

cp "$WORK/gestion-bus-native.apk" "$OUTPUT"
echo "APK natif signe : $OUTPUT"
