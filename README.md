# Soporte técnico y CCTV

App web (React + Vite) con **Supabase** (cuentas, base de datos PostgreSQL y fotos en la nube, plan gratuito) que también se
compila como **APK de Android** con Capacitor. Si no se configura Supabase, funciona en modo local (datos solo en el dispositivo).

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

## NetScan (escáner de red)

NetScan es **otro APK** (`com.tekno.netscan`, proyecto aparte con su propio `build.yml`). Debe vivir en **su propio repositorio público**
de GitHub: si se mezcla con este, las dos apps se pisan las Releases (ambas usan `build-N`). Escribe ese repositorio en `NETSCAN_REPO`
de `src/config.ts`. En **Escaneo de red → NetScan**: «Abrir NetScan» la abre si está instalada o lleva a su descarga; «Compartir descarga» envía el enlace.
Tras cambiar `scripts/android-setup.sh`, el APK debe recompilarse (declara a NetScan para poder detectarla).

## Compartir la aplicación

Módulo **Tarjeta → Compartir la aplicación** (y pantalla de inicio): enlace, código QR, WhatsApp y menú de compartir del teléfono.
- **APK Android:** el APK lo compila GitHub (sección B) y queda en **Releases**; la app comparte el enlace de descarga del último.
  Escribe tu repositorio en `GITHUB_REPO` de `src/config.ts` (`'usuario/repositorio'`) si compartes desde la versión web.
  El repositorio debe ser **público** para que cualquiera pueda descargar sin cuenta de GitHub.
- **Web / iPhone:** dentro del APK la dirección propia es `https://localhost` y no sirve; escribe la dirección pública de tu web en
  `WEB_APP_URL` de `src/config.ts` (por ejemplo `'https://soporte.midominio.com/'`).
- No se puede adjuntar el archivo .apk dentro de WhatsApp desde la app (Android no lo permite desde el WebView); se comparte el
  enlace, y quien lo abre descarga e instala (debe permitir «instalar apps desconocidas»).

## iPhone y iPad

No hay APK para iPhone (una app nativa exige una Mac y la cuenta de Apple Developer, ~99 USD/año). Se usa como **app web instalada**:
1. Publica la web (Amplify, Netlify, Vercel o GitHub Pages: debe ser **https**).
2. En el iPhone abre la dirección en **Safari** → **Compartir** → **Añadir a pantalla de inicio**.

Funciona: cuentas, base de datos en vivo, fotos, cámara y lector de QR, tarjeta digital (imagen/PDF por el menú de compartir), PDF, firma.
No funciona en iPhone: **Escaneo de red** (solo Android), **avisos con la app cerrada** (necesitan notificaciones push de Apple con un servidor propio) y la
actualización automática del APK. Respaldo en Drive solo con `VITE_GOOGLE_CLIENT_ID` (versión web).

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

**Fotos y archivos:** se leen desde Supabase Storage por URL firmada (Supabase ya permite CORS, no hace falta configurar nada). La carpeta `programas/` no se respalda.

## Escaneo de red (módulo del técnico)

Herramientas → **Escaneo de red** (en el teléfono: ☰ Más). Lee tu IP y puerta de enlace, busca equipos en un rango
(`192.168.1.0/24` o `192.168.1.10-50`), revisa puertos de CCTV (RTSP 554, Hikvision 8000, Dahua 37777, DVR 34567…) y sugiere
qué es cada equipo. Guarda un historial y marca equipos nuevos o que ya no aparecen. Funciona solo en la app de Android: un
navegador no puede abrir conexiones a la red local. Detecta equipos por conexión TCP (no ping ni MAC: Android no lo permite).
Escanea solo redes propias o con permiso del cliente.

## C. Configurar Supabase (base de datos gratuita)

Plan gratuito (sin tarjeta): 500 MB de base de datos, 1 GB de archivos, 50 000 usuarios activos al mes, cambios en vivo.
Límites a conocer: un archivo no puede pasar de 50 MB (instaladores grandes de la carpeta `programas/` pueden no caber) y
**el proyecto se pausa tras 1 semana sin uso** (se reactiva con un clic desde el panel; los datos no se pierden).

1. Entra a https://supabase.com → **Start your project** → crea una cuenta → **New project** (nombre, contraseña de base de
   datos —guárdala—, región cercana, plan **Free**). Espera 1-2 minutos.
2. **SQL Editor → New query**: pega TODO el contenido de `supabase/schema.sql` → **Run**. Crea las tablas, las reglas de
   seguridad (RLS), los cambios en vivo y el bucket privado `archivos`.
3. **Authentication → Sign In / Providers → Email**: deja activado el correo y **desactiva «Confirm email»** (si no, cada
   cuenta nueva exige abrir un enlace del correo antes de poder entrar).
4. **Project Settings → API**: copia **Project URL** y la clave **anon public**.
   (Nunca uses ni pegues la clave `service_role`.)
5. Pégalas en `src/supabaseConfig.ts` (`url` y `anonKey`). No son secretos: la seguridad la dan las reglas del paso 2.
   También sirven las variables `VITE_SUPABASE_URL` y `VITE_SUPABASE_ANON_KEY` al compilar.
6. Haz `git push` (GitHub compila el APK nuevo). En la app, módulo del técnico, la insignia de la barra superior debe decir
   **☁️ Base de datos: conectada**. Regístrate con **"Soy técnico"**.
7. Si el celular tenía datos en modo local, no se suben solos: usa **Respaldo en Drive** antes de actualizar y
   **Restaurar** después de conectar.

> **Notificaciones con la app cerrada (APK):** funcionan con el mismo `supabase/schema.sql` (tabla `alert_devices` y función
> `alerts_since`; si ya lo habías ejecutado, vuelve a ejecutarlo: es seguro). Cada ~15 minutos el teléfono revisa lo nuevo y avisa.
> Necesita haber iniciado sesión una vez, internet y el permiso de notificaciones de Android; en algunos celulares (Xiaomi,
> Huawei, Samsung…) hay que quitar el ahorro de batería a la app (Ajustes → Apps → Soporte IT → Batería → Sin restricciones).
> El aviso no es instantáneo (Android no deja revisar más seguido sin notificaciones push de Google).

## D. Google AI Studio (opcional)

AI Studio (modo Build) importa desde GitHub: sube el **contenido** de esta carpeta a un repositorio
(`package.json`, `index.html`, `vite.config.ts`, `metadata.json`, `src/`, `supabase/` en la raíz) y en AI Studio usa
**+ (Add files) → Import from GitHub**. Para probar fuera de AI Studio: `npm install` y `npm run dev` (puerto 3000).

## Cómo se reconoce al técnico

Quien entra o se registra por **"Soy técnico"** se agrega solo al grupo `Tecnicos` (tabla `profiles`, columna `groups`). Quien entra por "Soy cliente" no. Los clientes solo ven sus propias solicitudes, chats, cotizaciones y facturas.

> **Ojo:** como cualquiera puede elegir "Soy técnico", cualquiera que conozca la dirección de la app podría hacerse técnico
> y ver todo. Para cerrarlo: en `supabase/schema.sql` cambia las políticas `profiles_insert` y `profiles_update` para que solo
> `public.is_tech()` pueda escribir `groups` (o quita el permiso de `update` de la columna `groups` a los usuarios) y asigna
> `groups = '{Tecnicos}'` a mano desde **Table Editor → profiles** solo a los técnicos reales.

## No incluido

Notificaciones push, estado de despliegue de Amplify y emisión real ante la DGI (el comprobante auxiliar queda en modo
de prueba, sin validez fiscal). Las fotos y archivos van a Storage (bucket `archivos`), no a la tabla de datos.

## Estructura

`src/local/` capa que reemplaza a AWS Amplify: `cloud.ts` (conexión Supabase y sincronización), `data.ts` (modelos),
`auth.ts` y `ui.tsx` (cuentas y pantalla de acceso), `storage.ts` (archivos), `db.ts` (modo local). El resto de `src/` es la
app original.
