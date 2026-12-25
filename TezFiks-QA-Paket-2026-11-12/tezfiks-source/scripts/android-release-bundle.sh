#!/usr/bin/env bash
# Builds the Google Play bundle (AAB) of one app, signed with the release (upload) key, and checks it before upload.
#
#   scripts/android-release-bundle.sh customer          # TezFiks       (az.tezfiks.app)
#   scripts/android-release-bundle.sh pro               # TezFiks Usta  (az.tezfiks.usta)
#   scripts/android-release-bundle.sh pro --apk         # also a universal APK of the same build, to test on a phone first
#
# Needs (docs/android-release-signing.md, docs/play-store/README.md):
#   TEZFIKS_RELEASE_STORE_FILE / _STORE_PASSWORD / _KEY_ALIAS / _KEY_PASSWORD   the release (upload) key
#   EXPO_PUBLIC_MAPBOX_TOKEN    Mapbox public token (pk.*) for the fallback map tiles (the vector map needs no key)
#   apps/<app>/google-services.json (or GOOGLE_SERVICES_JSON)   Firebase config for push; ALLOW_NO_PUSH=1 builds without it
# Optional:
#   EXPO_PUBLIC_API_URL         default https://evosmart.az/tezfix/api. Anything else is labelled NOT-FOR-PLAY.
#   TEZFIKS_RELEASE_SHA256      expected SHA-256 of the upload certificate; the build fails on any other signer
#   TEZFIKS_PLAY_OUT            output folder (default dist/play)
#
# Output: <out>/<package>-<version>-<versionCode>.aab (+ .apk) and a report: signer, package, version, API URL, permissions.
# The script stops on: a debug-signed bundle, a signer other than TEZFIKS_RELEASE_SHA256, permissions Play would question
# (background location, overlay, microphone, biometrics, advertising ID; location foreground service in the customer app).
set -euo pipefail

APP="${1:-}"
WANT_APK=0
[[ "${2:-}" == "--apk" ]] && WANT_APK=1
case "$APP" in
  customer) PACKAGE=az.tezfiks.app ;;
  pro) PACKAGE=az.tezfiks.usta ;;
  *) echo "usage: $0 customer|pro [--apk]" >&2; exit 2 ;;
esac

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
APP_DIR="$ROOT/apps/$APP"
OUT="${TEZFIKS_PLAY_OUT:-$ROOT/dist/play}"
DEBUG_SHA1='5E:8F:16:06:2E:A3:CD:2C:4A:0D:54:78:76:BA:A6:F3:8C:AB:F6:25'
PROD_API='https://evosmart.az/tezfix/api'

export EXPO_PUBLIC_API_URL="${EXPO_PUBLIC_API_URL:-$PROD_API}"
export EXPO_PUBLIC_PRIVACY_URL="${EXPO_PUBLIC_PRIVACY_URL:-https://evosmart.az/tezfix/privacy}"
export EXPO_PUBLIC_TERMS_URL="${EXPO_PUBLIC_TERMS_URL:-https://evosmart.az/tezfix/terms}"

fail() { echo "ERROR: $*" >&2; exit 1; }

for v in TEZFIKS_RELEASE_STORE_FILE TEZFIKS_RELEASE_STORE_PASSWORD TEZFIKS_RELEASE_KEY_ALIAS TEZFIKS_RELEASE_KEY_PASSWORD; do
  [[ -n "${!v:-}" ]] || fail "$v is not set (docs/android-release-signing.md)"
done
[[ -f "$TEZFIKS_RELEASE_STORE_FILE" ]] || fail "keystore not found: $TEZFIKS_RELEASE_STORE_FILE"
[[ "${EXPO_PUBLIC_MAPBOX_TOKEN:-}" == pk.* ]] || fail "EXPO_PUBLIC_MAPBOX_TOKEN must be a Mapbox public token (pk.*)"
if [[ -z "${GOOGLE_SERVICES_JSON:-}" && ! -f "$APP_DIR/google-services.json" ]]; then
  [[ "${ALLOW_NO_PUSH:-}" == 1 ]] || fail "apps/$APP/google-services.json is missing (Firebase, push). Set ALLOW_NO_PUSH=1 to build without push."
  echo "WARNING: building WITHOUT google-services.json: this build cannot receive push notifications." >&2
fi
LABEL=""
if [[ "$EXPO_PUBLIC_API_URL" != "$PROD_API" ]]; then
  LABEL="-NOT-FOR-PLAY"
  echo "WARNING: EXPO_PUBLIC_API_URL=$EXPO_PUBLIC_API_URL is not production; the output is labelled NOT-FOR-PLAY." >&2
fi

read -r VERSION VERSION_CODE < <(cd "$APP_DIR" && node -e "
  const { getConfig } = require('expo/config');
  const { exp } = getConfig(process.cwd(), { skipSDKVersionRequirement: true });
  if (exp.android.package !== '$PACKAGE') { console.error('unexpected package ' + exp.android.package); process.exit(1); }
  console.log(exp.version + ' ' + exp.android.versionCode);
")
NAME="$PACKAGE-$VERSION-$VERSION_CODE$LABEL"
echo "==> $NAME  (API $EXPO_PUBLIC_API_URL)"

cd "$APP_DIR"
npx expo prebuild --platform android --clean
cd android
TASKS=(bundleRelease)
[[ $WANT_APK == 1 ]] && TASKS+=(assembleRelease)
./gradlew "${TASKS[@]}"

AAB="app/build/outputs/bundle/release/app-release.aab"
[[ -f "$AAB" ]] || fail "no bundle at $AAB"

# --- checks -------------------------------------------------------------------------------------------------------------
CERT="$(keytool -printcert -jarfile "$AAB")"
SHA1="$(sed -n 's/^[[:space:]]*SHA1: //p' <<<"$CERT" | head -1)"
SHA256="$(sed -n 's/^[[:space:]]*SHA256: //p' <<<"$CERT" | head -1)"
[[ -n "$SHA256" ]] || fail "the bundle is not signed"
[[ "$SHA1" != "$DEBUG_SHA1" ]] || fail "the bundle is signed with the public debug key"
if [[ -n "${TEZFIKS_RELEASE_SHA256:-}" && "${SHA256^^}" != "${TEZFIKS_RELEASE_SHA256^^}" ]]; then
  fail "signed by $SHA256, expected TEZFIKS_RELEASE_SHA256=$TEZFIKS_RELEASE_SHA256"
fi

MANIFEST="$(find app/build/intermediates -path '*release*' -name AndroidManifest.xml -path '*merged_manifest*' | head -1)"
[[ -n "$MANIFEST" ]] || fail "merged release manifest not found"
PERMS="$(grep -oE 'uses-permission[^>]*android:name="[^"]+"' "$MANIFEST" | grep -v 'tools:node="remove"' | sed -E 's/.*android:name="([^"]+)".*/\1/' | sort -u)"
FORBIDDEN=(android.permission.ACCESS_BACKGROUND_LOCATION android.permission.SYSTEM_ALERT_WINDOW android.permission.RECORD_AUDIO
  android.permission.USE_BIOMETRIC android.permission.USE_FINGERPRINT com.google.android.gms.permission.AD_ID)
[[ "$APP" == customer ]] && FORBIDDEN+=(android.permission.FOREGROUND_SERVICE_LOCATION)
for p in "${FORBIDDEN[@]}"; do
  grep -qx "$p" <<<"$PERMS" && fail "the manifest declares $p"
done

CONFIG_JSON="$(unzip -p "$AAB" base/assets/app.config 2>/dev/null || true)"
grep -qF "\"apiUrl\":\"$EXPO_PUBLIC_API_URL\"" <<<"$CONFIG_JSON" || fail "the bundle does not carry apiUrl=$EXPO_PUBLIC_API_URL"

mkdir -p "$OUT"
cp "$AAB" "$OUT/$NAME.aab"
[[ $WANT_APK == 1 ]] && cp app/build/outputs/apk/release/app-release.apk "$OUT/$NAME.apk"
./gradlew --stop >/dev/null 2>&1 || true

{
  echo "package:      $PACKAGE"
  echo "version:      $VERSION ($VERSION_CODE)"
  echo "api:          $EXPO_PUBLIC_API_URL"
  echo "push config:  $([[ -n "${GOOGLE_SERVICES_JSON:-}" || -f "$APP_DIR/google-services.json" ]] && echo yes || echo NO)"
  echo "signer SHA1:  $SHA1"
  echo "signer SHA256:$SHA256"
  echo "permissions:"
  sed 's/^/  /' <<<"$PERMS"
} | tee "$OUT/$NAME.txt"
echo "==> $OUT/$NAME.aab"
