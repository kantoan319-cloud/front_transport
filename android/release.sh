#!/usr/bin/env bash
# Construit, signe et vérifie l'APK de production, puis le publie dans public/downloads/.
# Prérequis (Git Bash) :
#   - JDK 17 : export JAVA_HOME='C:\Users\pccua\AppData\Local\Android\jdk17'
#   - Android SDK : ANDROID_SDK_ROOT (par défaut ci-dessous)
#   - clé de signature : ~/.qoder/android-keys/izotra-release.jks + keystore-info.txt
set -euo pipefail
cd "$(dirname "$0")"

SDK="${ANDROID_SDK_ROOT:-C:/Users/pccua/AppData/Local/Android/Sdk}"
BUILD_TOOLS="$SDK/build-tools/34.0.0"
KEY_DIR="${IZOTRA_KEY_DIR:-$HOME/.qoder/android-keys}"
KEYSTORE="$KEY_DIR/izotra-release.jks"
KEY_INFO="$KEY_DIR/keystore-info.txt"
OUTPUT="../public/downloads/gestion-bus.apk"

[ -n "${JAVA_HOME:-}" ] || { echo "Définir JAVA_HOME vers un JDK 17."; exit 1; }
[ -f "$KEYSTORE" ] || { echo "Clé introuvable : $KEYSTORE"; exit 1; }
[ -f "$KEY_INFO" ] || { echo "Fichier $KEY_INFO introuvable."; exit 1; }

PASSWORD=$(sed -n 's/^password=//p' "$KEY_INFO")
WORK="app/build/outputs/apk/release"

./gradlew.bat assembleRelease --console=plain

"$BUILD_TOOLS/zipalign.exe" -p -f 4 "$WORK/app-release-unsigned.apk" "$WORK/aligned.apk"
"$BUILD_TOOLS/apksigner.bat" sign \
  --ks "$KEYSTORE" --ks-key-alias izotra \
  --ks-pass "pass:$PASSWORD" --key-pass "pass:$PASSWORD" \
  --out "$WORK/gestion-bus.apk" "$WORK/aligned.apk"
"$BUILD_TOOLS/apksigner.bat" verify --print-certs "$WORK/gestion-bus.apk"

cp "$WORK/gestion-bus.apk" "$OUTPUT"
echo "APK signé : $OUTPUT"
