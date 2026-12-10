#!/usr/bin/env bash
set -euo pipefail

ANDROID_SDK="${ANDROID_HOME:-${ANDROID_SDK_ROOT:-$HOME/Android/Sdk}}"
ADB_BIN="$ANDROID_SDK/platform-tools/adb"
MAESTRO_BIN="${MAESTRO_BIN:-$HOME/.maestro/bin/maestro}"
PORT="${EXPO_PORT:-8081}"

if [ ! -x "$ADB_BIN" ]; then
  echo "Error: No se encontró adb en $ADB_BIN." >&2
  exit 1
fi

if [ ! -x "$MAESTRO_BIN" ]; then
  echo "Error: No se encontró Maestro CLI en $MAESTRO_BIN." >&2
  exit 1
fi

if ! "$ADB_BIN" devices | grep -qE "emulator-[0-9]+\s+device"; then
  echo "Error: No hay ningún emulador Android activo. Inicia uno con 'npm run emulator:start:a16'." >&2
  exit 1
fi

if ! "$ADB_BIN" shell pm list packages | grep -q "host.exp.exponent"; then
  cached_apk=$(ls -t "$HOME"/.expo/android-apk-cache/Expo-Go-*.apk 2>/dev/null | head -n 1 || true)
  if [ -n "$cached_apk" ]; then
    echo "Instalando Expo Go desde caché local: $cached_apk"
    "$ADB_BIN" install -r "$cached_apk" >/dev/null
  else
    echo "Error: Expo Go (host.exp.exponent) no está instalado en el emulador. Ejecuta 'npm run android' una vez para instalarlo." >&2
    exit 1
  fi
fi

"$ADB_BIN" reverse "tcp:${PORT}" "tcp:${PORT}" >/dev/null
MAESTRO_CLI_NO_ANALYTICS=1 "$MAESTRO_BIN" test .maestro/
