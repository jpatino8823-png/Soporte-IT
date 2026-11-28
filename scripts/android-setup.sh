#!/usr/bin/env bash
# Ajusta el proyecto Android generado por Capacitor: permisos (cámara, ubicación) e ícono de la app.
# Se ejecuta después de `npx cap add android` (lo hace el workflow de GitHub y `npm run android:add`).
set -e
MANIFEST=android/app/src/main/AndroidManifest.xml
RES=android/app/src/main/res

if ! grep -q "android.permission.CAMERA" "$MANIFEST"; then
  sed -i 's#<application#<uses-permission android:name="android.permission.CAMERA" />\n    <uses-permission android:name="android.permission.ACCESS_FINE_LOCATION" />\n    <uses-permission android:name="android.permission.ACCESS_COARSE_LOCATION" />\n    <uses-feature android:name="android.hardware.camera" android:required="false" />\n    <application#' "$MANIFEST"
fi

# Ícono: se genera desde public/icon-512.png (si ImageMagick está disponible). Si falla, queda el ícono por defecto.
if command -v convert >/dev/null 2>&1 && [ -f public/icon-512.png ]; then
  declare -A SIZE=( [mdpi]=48 [hdpi]=72 [xhdpi]=96 [xxhdpi]=144 [xxxhdpi]=192 )
  for d in "${!SIZE[@]}"; do
    s=${SIZE[$d]}; f=$((s*108/48)); inner=$((f*60/100))
    out="$RES/mipmap-$d"
    [ -d "$out" ] || continue
    convert public/icon-512.png -resize ${s}x${s} "$out/ic_launcher.png" || true
    convert public/icon-512.png -resize ${s}x${s} "$out/ic_launcher_round.png" || true
    convert public/icon-512.png -resize ${inner}x${inner} -background none -gravity center -extent ${f}x${f} "$out/ic_launcher_foreground.png" || true
  done
  # Fondo del ícono adaptable: blanco
  BG="$RES/values/ic_launcher_background.xml"
  [ -f "$BG" ] && sed -i 's#<color name="ic_launcher_background">[^<]*</color>#<color name="ic_launcher_background">\#FFFFFF</color>#' "$BG" || true
fi
echo "Proyecto Android listo."
