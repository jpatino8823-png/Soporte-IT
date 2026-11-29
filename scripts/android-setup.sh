#!/usr/bin/env bash
# Ajusta el proyecto Android generado por Capacitor: permisos (cámara, ubicación) e ícono de la app.
# Se ejecuta después de `npx cap add android` (lo hace el workflow de GitHub y `npm run android:add`).
set -e
MANIFEST=android/app/src/main/AndroidManifest.xml
RES=android/app/src/main/res

addperm() {
  grep -q "android.permission.$1\"" "$MANIFEST" || sed -i "s#<application#<uses-permission android:name=\"android.permission.$1\" />\n    <application#" "$MANIFEST"
}
addperm CAMERA
addperm ACCESS_FINE_LOCATION
addperm ACCESS_COARSE_LOCATION
addperm ACCESS_NETWORK_STATE        # escaneo de red: leer IP y puerta de enlace
addperm POST_NOTIFICATIONS         # aviso de versión nueva
addperm RECEIVE_BOOT_COMPLETED      # reprogramar la revisión al reiniciar
addperm REQUEST_INSTALL_PACKAGES    # actualización obligatoria: abrir el instalador del APK
grep -q "android.hardware.camera" "$MANIFEST" || sed -i 's#<application#<uses-feature android:name="android.hardware.camera" android:required="false" />\n    <application#' "$MANIFEST"

# Componentes nativos: escaneo de red y actualización (copiados desde native/android)
JAVA_DIR=android/app/src/main/java/com/soporteit/cctv
mkdir -p "$JAVA_DIR" "$RES/xml"
# Se copian TODOS los .java de native/android (antes faltaban AppNotifier y BackgroundAlerts y la compilación fallaba con "cannot find symbol").
cp native/android/*.java "$JAVA_DIR/"
cp native/android/update_paths.xml "$RES/xml/update_paths.xml"
# Proveedor de archivos para que el instalador pueda leer el APK descargado
if ! grep -q "update_paths" "$MANIFEST"; then
  sed -i 's#</application>#    <provider android:name="com.soporteit.cctv.UpdateFileProvider" android:authorities="${applicationId}.updates" android:exported="false" android:grantUriPermissions="true"><meta-data android:name="android.support.FILE_PROVIDER_PATHS" android:resource="@xml/update_paths" /></provider>\n    </application>#' "$MANIFEST"
fi

# Revisión en segundo plano de versiones nuevas (servicio + receptor de arranque)
if ! grep -q "UpdateCheckService" "$MANIFEST"; then
  sed -i 's#</application>#    <service android:name="com.soporteit.cctv.UpdateCheckService" android:permission="android.permission.BIND_JOB_SERVICE" android:exported="false" />\n    <receiver android:name="com.soporteit.cctv.UpdateBootReceiver" android:exported="true"><intent-filter><action android:name="android.intent.action.BOOT_COMPLETED" /></intent-filter></receiver>\n    </application>#' "$MANIFEST"
fi

# Permite saber si Fing está instalado (Android 11+ exige declarar el paquete)
grep -q "com.overlook.android.fing" "$MANIFEST" || sed -i 's#<application#<queries><package android:name="com.overlook.android.fing" /></queries>\n    <application#' "$MANIFEST"

# Google Play Services (autorización de Google Drive para los respaldos)
GRADLE_APP=android/app/build.gradle
if ! grep -q "play-services-auth" "$GRADLE_APP"; then
  sed -i '0,/^dependencies {/s//dependencies {\n    implementation "com.google.android.gms:play-services-auth:21.2.0"/' "$GRADLE_APP"
fi

# Versión del APK: nombre desde el histórico (src/changelog.ts) y número de compilación (GitHub Actions: BUILD_NUMBER)
VERSION_NAME=$(node scripts/release-notes.mjs 2>/dev/null || true); rm -f RELEASE_NOTES.md
VERSION_NAME=${VERSION_NAME:-1.0}
VERSION_CODE=${BUILD_NUMBER:-1}
GRADLE=android/app/build.gradle
sed -i -E "s/versionCode [0-9]+/versionCode $VERSION_CODE/; s/versionName \"[^\"]*\"/versionName \"$VERSION_NAME\"/" "$GRADLE"
# Si falta la llave de firma, se crea una (la compilación no falla; para actualizar hay que conservar la misma llave).
if [ ! -f signing/soporte-it.keystore ] && command -v keytool >/dev/null 2>&1; then
  mkdir -p signing
  keytool -genkeypair -keystore signing/soporte-it.keystore -alias soporteit -storepass soporteit -keypass soporteit -keyalg RSA -keysize 2048 -validity 11000 -dname "CN=Soporte IT CCTV, O=Soporte IT, C=PA"
fi
# Firma fija: Android solo deja actualizar una app si el APK nuevo está firmado con la MISMA llave que el instalado.
# Sin esto, cada compilación de GitHub usaría una llave de pruebas distinta y las actualizaciones fallarían.
if ! grep -q "soporte-it.keystore" "$GRADLE"; then
  sed -i '0,/^android {/s//android {\n    signingConfigs {\n        debug {\n            storeFile file("..\/..\/signing\/soporte-it.keystore")\n            storePassword "soporteit"\n            keyAlias "soporteit"\n            keyPassword "soporteit"\n        }\n    }/' "$GRADLE"
fi
echo "APK versión $VERSION_NAME (compilación $VERSION_CODE)"

# Ícono: se genera desde public/icon-512.png (si ImageMagick está disponible). Si falla, queda el ícono por defecto.
if command -v convert >/dev/null 2>&1 && [ -f public/icon-512.png ]; then
  declare -A SIZE=( [mdpi]=48 [hdpi]=72 [xhdpi]=96 [xxhdpi]=144 [xxxhdpi]=192 )
  for d in "${!SIZE[@]}"; do
    s=${SIZE[$d]}; f=$((s*108/48)); inner=$((f*60/100))
    out="$RES/mipmap-$d"
    [ -d "$out" ] || continue
    convert public/icon-512.png -resize ${s}x${s} "$out/ic_launcher.png" || true
    convert public/icon-512.png -resize ${s}x${s} "$out/ic_launcher_round.png" || true
    FG=public/icon-512.png; [ -f public/icon-foreground.png ] && FG=public/icon-foreground.png && inner=$((f*64/100))
    convert "$FG" -resize ${inner}x${inner} -background none -gravity center -extent ${f}x${f} "$out/ic_launcher_foreground.png" || true
  done
  # Fondo del ícono adaptable: blanco
  BG="$RES/values/ic_launcher_background.xml"
  [ -f "$BG" ] && sed -i 's#<color name="ic_launcher_background">[^<]*</color>#<color name="ic_launcher_background">\#FFFFFF</color>#' "$BG" || true
fi
echo "Proyecto Android listo."
