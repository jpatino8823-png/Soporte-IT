# Soporte técnico y CCTV

App web (React + Vite) con **Firebase** (cuentas, base de datos y fotos en la nube) que también se compila como
**APK de Android** con Capacitor. Si no se configura Firebase, funciona en modo local (datos solo en el dispositivo).

## A. Subir a GitHub

1. En https://github.com/new crea un repositorio (**privado** recomendado), vacío, sin README.
2. Desde esta carpeta:
   ```bash
   git init && git add . && git commit -m "Primera versión"
   git branch -M main
   git remote add origin https://github.com/TU_USUARIO/TU_REPO.git
   git push -u origin main
   ```
   (Sin consola: **GitHub Desktop** → Add local repository → Publish. La subida por navegador limita a 100 archivos por vez.)

## B. Obtener el APK (sin instalar Android Studio)

Al subir el código, GitHub compila el APK solo (`.github/workflows/android-apk.yml`), en unos 5-10 minutos:

1. En el repositorio abre la pestaña **Actions** → **Compilar APK de Android** (si no corrió, botón **Run workflow**).
2. Cuando termine en verde, entra a esa ejecución y descarga **soporte-it-cctv-apk** (es un .zip con `app-debug.apk`).
3. Pasa el `app-debug.apk` al celular y ábrelo. Android pedirá permitir "instalar apps de origen desconocido" para ese
   navegador o administrador de archivos.
4. Cada vez que cambies el código y hagas `git push`, se genera un APK nuevo.

También puedes generarlo en tu PC con Android Studio: `npm install`, `npm run android:add` (una vez), `npm run android:sync`,
`npm run android:open` y Build → Build APK.

El APK es de depuración (firmado con la llave de pruebas de Android): sirve para instalar en tus equipos. Para publicarlo en
Google Play hay que firmar una versión *release* con tu propia llave.

## C. Configurar Firebase

### 1. Crear el proyecto de Firebase (una sola vez, gratis)

1. Entra a https://console.firebase.google.com → **Agregar proyecto**.
2. **Authentication** → Comenzar → pestaña *Sign-in method* → activa **Correo electrónico/contraseña**.
3. **Firestore Database** → Crear base de datos (modo producción). Pestaña **Reglas** → pega el contenido de
   `firebase/firestore.rules` → **Publicar**.
4. **Storage** → Comenzar (pide plan Blaze en proyectos nuevos; el uso pequeño no cobra) → pestaña **Reglas** → pega
   `firebase/storage.rules` → Publicar.
5. **Configuración del proyecto** (engranaje) → *Tus apps* → **</> Web** → registra la app → copia el `firebaseConfig`.
6. Pega esos valores en `src/firebaseConfig.ts` (apiKey, authDomain, projectId, storageBucket, messagingSenderId, appId).
   No son secretos: la seguridad la dan las reglas del paso 3 y 4.
7. En **Authentication → Settings → Dominios autorizados** agrega el dominio donde corre la web (AI Studio u otro). La app de
   Android usa `localhost`, que ya viene autorizado.

## D. Google AI Studio (opcional)

AI Studio (modo Build) importa desde GitHub: sube el **contenido** de esta carpeta a un repositorio
(`package.json`, `index.html`, `vite.config.ts`, `metadata.json`, `src/`, `firebase/` en la raíz) y en AI Studio usa
**+ (Add files) → Import from GitHub**. Para probar fuera de AI Studio: `npm install` y `npm run dev` (puerto 3000).

## Cómo se reconoce al técnico

Quien entra o se registra por **"Soy técnico"** se agrega solo al grupo `Tecnicos` (documento `users/{uid}` en Firestore,
campo `groups`). Quien entra por "Soy cliente" no. Los clientes solo ven sus propias solicitudes, chats, cotizaciones y facturas.

> **Ojo:** como cualquiera puede elegir "Soy técnico", cualquiera que conozca la dirección de la app podría hacerse técnico
> y ver todo. Para cerrarlo: en Firestore quita `request.auth.uid == uid ||` de la regla `allow create, update` de
> `/users/{uid}` y asigna `groups: ["Tecnicos"]` a mano desde la consola solo a los técnicos reales.

## No incluido

Notificaciones push, estado de despliegue de Amplify y emisión real ante la DGI (el comprobante auxiliar queda en modo
de prueba, sin validez fiscal). Cada documento de Firestore admite hasta 1 MB: las fotos y archivos van a Storage.

## Estructura

`src/local/` capa que reemplaza a AWS Amplify: `cloud.ts` (conexión Firebase y sincronización), `data.ts` (modelos),
`auth.ts` y `ui.tsx` (cuentas y pantalla de acceso), `storage.ts` (archivos), `db.ts` (modo local). El resto de `src/` es la
app original.
