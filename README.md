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

Al subir el código, GitHub compila el APK solo (`.github/workflows/android-apk.yml`, 5-10 minutos) y lo publica como una
**versión (Release)** del repositorio:

1. En el repositorio entra a **Releases** (columna derecha) y abre la más reciente (`build-N`).
2. Descarga `Soporte-IT-vX.XXX-bN.apk` desde el celular (o pásalo desde la PC) y ábrelo. Android pedirá permitir instalar apps
   de ese origen.
3. También queda como archivo en **Actions → ejecución → Artifacts**.

> **Primera vez:** si ya tenías instalado un APK anterior, desinstálalo antes. Los APK nuevos van firmados con una llave fija
> (`signing/soporte-it.keystore`) distinta a la de los de prueba anteriores, y Android no deja actualizar sobre una llave distinta.

### Actualización obligatoria

Cada `git push` genera una versión nueva (`build-N`, con N creciente). La app instalada consulta la última versión de
GitHub al abrirla, al volver a ella y cada 10 minutos. Si hay una más nueva muestra una pantalla **que no se puede cerrar**:
«Hay una versión nueva» → **Descargar e instalar** → Android abre el instalador → **Instalar**. Android no permite instalar sin
que el usuario toque «Instalar»; la primera vez también pide permitir «instalar apps desconocidas» para Soporte IT.

- El repositorio debe ser **público** (la app lo consulta sin contraseña). Con un repositorio privado no hay aviso de
  actualización; el APK se sigue pudiendo descargar a mano desde Releases.
- La llave de firma está en el repositorio: solo sirve para que las actualizaciones encajen. Si el repositorio es público,
  cualquiera podría firmar un APK con ella; para un uso más estricto, firma con tu propia llave guardada en *Secrets*.

### Versiones e historial de cambios

- El nombre de la versión (p. ej. `1.165`) sale de la primera entrada de `src/changelog.ts`; el número de compilación es el
  número de ejecución de GitHub. Esa entrada se muestra en la app (Versiones) y como **notas de cada Release**.
- Para sacar una versión nueva: agrega arriba de `CHANGELOG` en `src/changelog.ts` una entrada (versión, fecha, título, cambios)
  y haz `git push`.

También puedes generarlo en tu PC con Android Studio: `npm install`, `npm run android:add` (una vez), `npm run android:sync`,
`npm run android:open` y Build → Build APK.

## E. Respaldo en Google Drive (módulo «☁️ Respaldo en Drive»)

Guarda la base de datos (un archivo `datos-AAAA-MM-DD.json` por día, se conservan 14) y las fotos en la carpeta
**«Soporte IT - Respaldo»** de tu Drive. La app solo ve esa carpeta (permiso `drive.file`). Configuración, una sola vez:

1. https://console.cloud.google.com → crea o elige un proyecto.
2. **APIs y servicios → Biblioteca** → activa **Google Drive API**.
3. **Pantalla de consentimiento OAuth** → tipo *Externo* → pon nombre y correo; en **Usuarios de prueba** agrega tu cuenta de Gmail
   (mientras la app esté en «Pruebas» solo esas cuentas pueden conectarse). En *Permisos* agrega `.../auth/drive.file`.
4. **Credenciales → Crear credenciales → ID de cliente de OAuth** → tipo **Android**:
   - Nombre del paquete: `com.soporteit.cctv`
   - Huella SHA-1: `66:07:F5:F4:C5:28:8A:47:E8:D5:DC:39:99:F6:86:A2:AB:CB:33:5F` (la de `signing/soporte-it.keystore`)
   No hay que copiar ningún ID dentro del código: Google reconoce la app por paquete + SHA-1.
5. Compila el APK, abre **Herramientas → Respaldo en Drive** → **Conectar Google Drive** → **Respaldar ahora**.

En el navegador (no en el APK) hace falta además un ID de cliente de tipo **Aplicación web** en la variable `VITE_GOOGLE_CLIENT_ID`
(con el dominio de la web en «Orígenes autorizados de JavaScript»).

**Fotos y archivos:** se leen desde Firebase Storage por URL. Si el respaldo dice «archivos con error», hay que permitir CORS en el
bucket una vez (en Google Cloud Shell: `gsutil cors set cors.json gs://TU_BUCKET`, con `[{"origin":["*"],"method":["GET"],"maxAgeSeconds":3600}]`).
Los datos (registros) no necesitan esto. La carpeta `programas/` no se respalda.

## Escaneo de red (módulo del técnico)

Herramientas → **Escaneo de red** (en el teléfono: ☰ Más). Lee tu IP y puerta de enlace, busca equipos en un rango
(`192.168.1.0/24` o `192.168.1.10-50`), revisa puertos de CCTV (RTSP 554, Hikvision 8000, Dahua 37777, DVR 34567…) y sugiere
qué es cada equipo. Guarda un historial y marca equipos nuevos o que ya no aparecen. Funciona solo en la app de Android: un
navegador no puede abrir conexiones a la red local. Detecta equipos por conexión TCP (no ping ni MAC: Android no lo permite).
Escanea solo redes propias o con permiso del cliente.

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
