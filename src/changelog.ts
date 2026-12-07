// Histórico de actualizaciones de la app. Al publicar una versión nueva, agrega una entrada ARRIBA (la más reciente primero).
export type ChangeEntry = {
  version: string; // etiqueta visible, p. ej. "1.9"
  date: string; // AAAA-MM-DD
  title: string;
  changes: string[];
};

export const CHANGELOG: ChangeEntry[] = [
  {
    version: '1.171',
    date: '2026-12-06',
    title: 'Base de datos gratuita con Supabase, indicador de conexión y tarjeta digital en imagen/PDF',
    changes: [
      'La nube pasa de Firebase a Supabase (plan gratuito, sin tarjeta): cuentas, base de datos PostgreSQL, archivos y cambios en vivo. Guía en el README, sección C, y script `supabase/schema.sql`.',
      'Nueva insignia «Base de datos» en la barra del técnico: dice si la app está conectada, si faltan las tablas o si está en modo local.',
      'Se quitó Fing. Nuevo acceso directo «Abrir NetScan» en Escaneo de red: abre la app NetScan (APK propio, com.tekno.netscan) y, si no está instalada, su descarga en GitHub (NETSCAN_REPO en src/config.ts).',
      'Compartir corregido: el APK ya comparte con el menú de Android (antes fallaba), WhatsApp abre bien y la pantalla «Compartir la aplicación» (dentro de Tarjeta y en el inicio) ofrece el enlace web, el enlace de descarga del APK más reciente y su código QR. Configura WEB_APP_URL y GITHUB_REPO en src/config.ts.',
      'Compatible con iPhone y iPad como app instalable (Safari → Compartir → Añadir a pantalla de inicio): ícono propio, márgenes de la muesca, sin zoom al escribir y guía de instalación dentro de la app.',
      'Tarjeta digital: descargar como imagen (PNG), descargar como PDF e imprimir (en el APK abre el menú de compartir con el PDF).',
      'Notificaciones con la app cerrada funcionando con Supabase: cada ~15 minutos el teléfono revisa solicitudes, mensajes, cotizaciones y avisos nuevos. Vuelve a ejecutar supabase/schema.sql (agrega la tabla alert_devices y la función alerts_since).',
    ],
  },
  {
    version: '1.170',
    date: '2026-11-29',
    title: 'Respaldo de la base de datos en Google Drive y corrección de la compilación del APK',
    changes: [
      'Nuevo módulo «☁️ Respaldo en Drive» (Herramientas): conecta tu cuenta de Google y guarda una copia de la base de datos y de las fotos en la carpeta «Soporte IT - Respaldo» de tu Drive.',
      'Respaldo manual («Respaldar ahora») y automático: unos minutos después de los cambios y al menos una vez al día con la app abierta. Se conservan los últimos 14 respaldos.',
      'Restauración desde Drive: elige un respaldo y se mezcla con los datos actuales sin borrar nada.',
      'La app solo ve la carpeta que ella misma crea en Drive (permiso drive.file), no el resto de tus archivos.',
      'Nuevo botón «Guardar copia en Drive (sin configurar nada)»: abre el menú de compartir del teléfono para guardar el respaldo en Drive sin ninguna configuración de Google.',
      'El diagnóstico de avisos (Versiones) ahora distingue la app de Android: ya no marca como error el service worker, el permiso del navegador ni la clave VAPID, que solo sirven para la web.',
      'Módulo «Escaneo de red»: acceso directo a la app NetScan (reemplaza el de Fing).',
      'Nuevo ícono de la app (hexágono azul con la T): se ve en el celular al instalar el APK y como ícono de la web instalada.',
      'Corregido: el APK ya compila (faltaba copiar AppNotifier y BackgroundAlerts al proyecto Android).',
    ],
  },
  {
    version: '1.169',
    date: '2026-11-28',
    title: 'Envío por correo en PDF: facturas, comprobante auxiliar, cotizaciones y preinspecciones',
    changes: [
      'Nuevo botón «✉️ Enviar PDF por correo» en facturas, cotizaciones y preinspecciones; el comprobante auxiliar ahora también envía el PDF por su botón de correo.',
      'En la app de Android se abre Gmail (u otra app de correo) con el PDF ya adjunto, el correo del cliente y el asunto escritos. Si falta el correo del cliente, la app lo pide.',
      'Nuevos PDF para factura no fiscal y preinspección (con firmas), con el mismo diseño de las cotizaciones.',
      'Corregido: en la app de Android los botones «PDF protegido» y «PDF/WhatsApp» del comprobante auxiliar ahora abren el menú de compartir con el PDF.',
    ],
  },
  {
    version: '1.168',
    date: '2026-11-28',
    title: 'Notificaciones en el celular: solicitudes, cotizaciones y mensajes',
    changes: [
      'Corregido: en la app de Android no salía ninguna notificación del sistema. Ahora aparecen en la barra de notificaciones.',
      'Técnico: aviso de solicitud nueva, mensaje de un cliente y cotización aceptada o rechazada.',
      'Cliente: aviso de mensaje del técnico, cotización nueva y avisos como «firma tu conformidad».',
      'Con la app cerrada, el teléfono revisa cada ~15 minutos y avisa de lo nuevo (necesita internet y haber iniciado sesión una vez).',
    ],
  },
  {
    version: '1.167',
    date: '2026-11-28',
    title: 'Escaneo de red mejorado: equipos conectados a tu red',
    changes: [
      'Ahora detecta más equipos: además de los puertos, hace ping y pregunta el nombre por NetBIOS, mDNS y DNS (teléfonos, TV, PC e impresoras).',
      'Muestra la MAC y el fabricante probable (Hikvision, Dahua, TP-Link, Ubiquiti, MikroTik, Raspberry Pi) cuando el equipo o Android la entregan; las MAC aleatorias se marcan como teléfono.',
      'Lista más clara: resumen por tipo de equipo, búsqueda, orden por IP, nombre o velocidad, y detalle de cada equipo con botón para abrir su página web.',
      'Puedes ponerle tu propio nombre a cada equipo (por ejemplo «Cámara entrada»); se guarda en el teléfono y sale en el historial y al copiar el resultado.',
    ],
  },
  {
    version: '1.166',
    date: '2026-11-28',
    title: 'Aviso de versión nueva en las notificaciones',
    changes: [
      'La app revisa GitHub cada ~15 minutos, incluso cerrada, y muestra una notificación cuando hay una versión nueva; al tocarla se abre la pantalla para instalarla.',
      'Android 13 o superior pide permiso para mostrar notificaciones: acéptalo para recibir el aviso.',
    ],
  },
  {
    version: '1.165',
    date: '2026-11-28',
    title: 'Escaneo de red en el módulo del técnico',
    changes: [
      'Nuevo módulo «Escaneo de red» (Herramientas): muestra tu IP, la puerta de enlace y busca los equipos encendidos en la red Wi‑Fi (por ejemplo 192.168.1.0/24 o 192.168.1.10-50).',
      'Revisa puertos comunes de CCTV y servicios (RTSP 554, Hikvision 8000, Dahua 37777, DVR 34567, HTTP/HTTPS, SMB, escritorio remoto, impresoras) y sugiere qué es cada equipo: cámara/NVR, router, impresora, PC.',
      'Guarda un historial de escaneos y marca los equipos nuevos o que ya no aparecen respecto al escaneo anterior. Se puede copiar el resultado.',
      'Solo funciona en la app de Android (un navegador no puede escanear la red local).',
    ],
  },
  {
    version: '1.164',
    date: '2026-11-28',
    title: 'App de Android (APK) con actualización obligatoria',
    changes: [
      'La app ahora se instala en Android como APK, con datos y cuentas en Firebase para trabajar con varios usuarios y equipos.',
      'Cuando se publica una versión nueva en GitHub, la app instalada lo detecta al abrirla, muestra una pantalla de «Hay una versión nueva» que no se puede cerrar y descarga e instala el APK nuevo.',
      'Cada APK lleva su número de versión y de compilación; este histórico se publica también como notas de cada versión en GitHub.',
    ],
  },
  {
    version: '1.163',
    date: '2026-11-17',
    title: 'Diagnóstico de errores en iPad antiguo',
    changes: ['Si aparece un error rojo al abrir la app, ahora muestra también el nombre del error, dónde ocurrió y los pasos que llevaba la app, para poder corregirlo. No requiere desplegar el backend.'],
  },
  {
    version: '1.162',
    date: '2026-11-16',
    title: 'PIN de 4, 6, 8, 10 o 12 dígitos',
    changes: ['Al crear o cambiar el PIN del módulo del técnico eliges cuántos dígitos tendrá: 4, 6, 8, 10 o 12. Los PIN de 8 dígitos ya creados siguen funcionando. No requiere desplegar el backend.'],
  },
  {
    version: '1.161',
    date: '2026-11-16',
    title: 'El PIN se pide 5 minutos después de iniciar sesión',
    changes: ['El bloqueo del módulo del técnico cuenta desde el inicio de sesión (antes contaba desde la última actividad). Al desbloquear con el PIN vuelven a contar 5 minutos. No requiere desplegar el backend.'],
  },
  {
    version: '1.160',
    date: '2026-11-16',
    title: 'PIN de 8 dígitos en el módulo del técnico',
    changes: [
      '5 minutos después de iniciar sesión (cuenta desde el inicio de sesión, se use o no la app), el módulo del técnico se tapa y pide un PIN de 8 dígitos; al desbloquear vuelven a contar 5 minutos. Los clientes e invitados no lo ven.',
      'La primera vez que el técnico entra crea su PIN (se guarda cifrado en ese dispositivo). Tras 5 intentos fallidos se bloquea por unos minutos.',
      'Mi perfil › PIN de seguridad: "Bloquear ahora" y "Cambiar PIN". Si olvidas el PIN: Cerrar sesión, entrar con tu contraseña y crear uno nuevo. No requiere desplegar el backend.',
    ],
  },
  {
    version: '1.159',
    date: '2026-11-15',
    title: 'El cliente conserva su historial de chat',
    changes: [
      'Cuando el técnico elimina un chat, ya no se borran los mensajes: solo deja de verlos él. El cliente mantiene todo su historial.',
      'Archivar sigue igual. REQUIERE desplegar el backend (el modelo ChatArchive cambió). Los chats que ya se eliminaron con la 1.156 no se pueden recuperar.',
    ],
  },
  {
    version: '1.158',
    date: '2026-11-15',
    title: 'Se quitó el módulo WhatsApp Web',
    changes: ['Se deshizo el módulo "WhatsApp Web" agregado en la 1.157. El resto de la app queda igual (incluido archivar y eliminar chats).'],
  },
  {
    version: '1.157',
    date: '2026-11-15',
    title: 'WhatsApp Web en el módulo del técnico',
    changes: [
      'Nuevo módulo "🟢 WhatsApp Web" (menú Trabajo): abre WhatsApp Web en una pestaña nueva para usar tu WhatsApp desde el iPad o la PC.',
      'Incluye mensaje rápido a cualquier número y la lista de tus clientes con su botón 💬 Escribir. No requiere desplegar el backend.',
    ],
  },
  {
    version: '1.156',
    date: '2026-11-15',
    title: 'Chat del técnico: archivar y eliminar',
    changes: [
      'Cada chat tiene botones 📥 Archivar y 🗑️ Eliminar, en la lista y dentro de la conversación.',
      'Los archivados salen de la lista principal y de los avisos, y se ven en la pestaña "Archivados". Si el cliente escribe otra vez, el chat vuelve solo a la lista principal. El archivo se comparte entre tus dispositivos.',
      'Eliminar borra todos los mensajes (el cliente tampoco los verá) y pide confirmación. REQUIERE desplegar el backend (nuevo modelo ChatArchive).',
    ],
  },
  {
    version: '1.155',
    date: '2026-11-15',
    title: 'Celular, iPhone, iPad y Tablet en Leer equipos e inventario',
    changes: [
      'Leer equipos › Tipo de equipo: se agregaron Celular, iPhone, iPad y Tablet. Al leer un celular o tableta, la app elige sola el tipo según el aparato.',
      'Tipo de equipo: se agregaron Celular, iPhone, iPad y Tablet, con sus marcas (Apple, Samsung, Xiaomi, Motorola, Lenovo…). También se reconocen al leer un QR. No requiere desplegar el backend.',
    ],
  },
  {
    version: '1.154',
    date: '2026-11-15',
    title: 'Compatible con iPad Air de primera generación (iPadOS 12.5)',
    changes: [
      'La app se compila con una sintaxis que entienden los navegadores de iPadOS 12 (antes se quedaba sin abrir).',
      'Se agregaron las funciones que faltan en ese navegador y estilos de respaldo para separaciones y recuadros.',
      'Si algo falla al abrir, la pantalla muestra el error junto con el navegador usado. No requiere desplegar el backend.',
    ],
  },
  {
    version: '1.153',
    date: '2026-11-14',
    title: 'Compatible con Chrome 92 en iPad Air',
    changes: [
      'Funciona en navegadores más viejos como Chrome 92 en iPad (iPadOS 14 y 15): se agregaron las funciones que esos navegadores no traen (identificadores únicos, reducción de fotos, etc.) para que no se quede la pantalla en blanco ni fallen las fotos o el modo sin conexión.',
      'Estilos de respaldo para pantallas y cámara del escáner en iPadOS 14. No requiere desplegar el backend.',
    ],
  },
  {
    version: '1.152',
    date: '2026-11-14',
    title: 'iPad Air y escáner de QR en el inventario',
    changes: [
      'iPad Air: en vertical y en horizontal el técnico usa el menú lateral izquierdo, con botones de al menos 44 px, márgenes de la zona segura y ventanas que caben en pantalla. Se puede girar el iPad en cualquier dirección.',
      'Inventario › "📷 Escanear QR": abre la cámara (la trasera) y lee la etiqueta de un equipo. Muestra sus datos y avisa si ya está en el inventario.',
      'Si no está, "Agregar al inventario" abre el formulario con los datos del QR (tipo, marca, modelo, serie, cliente, ubicación, garantía…) para revisar y guardar. Se puede descartar con "No agregar".',
      'Si la cámara no abre, se puede leer una foto del QR o pegar el texto que muestra la app Cámara del iPad. No requiere desplegar el backend.',
    ],
  },
  {
    version: '1.151',
    date: '2026-11-14',
    title: 'Código QR para cada equipo del inventario',
    changes: [
      'Todos los equipos del inventario (los actuales y los que agregues) tienen su código QR, generado automáticamente con tipo, marca, modelo, serie, cliente, ubicación, garantía y un ID. Se ve en cada tarjeta y en la ficha del equipo.',
      'Se imprime como etiqueta: por equipo, por cliente (botón 🏷️ QR) o todos los que muestra el filtro (🏷️ Etiquetas QR), en tamaño pequeño, mediano o grande. También sirve para guardar como PDF.',
      'El QR se lee con la cámara del celular, sin internet ni sesión. Puedes buscar un equipo por su ID en el buscador del inventario.',
      'No requiere desplegar el backend.',
    ],
  },
  {
    version: '1.150',
    date: '2026-11-10',
    title: 'Barra lateral del técnico rediseñada para iPhone',
    changes: [
      'En celular, los accesos rápidos son ahora un riel flotante a la derecha, con iconos más grandes, el módulo activo resaltado en azul y los avisos en rojo. Respeta la zona segura del iPhone y se puede recorrer en horizontal.',
      'La flecha › de arriba recoge el riel al borde para ver más pantalla; la pestaña ‹ lo vuelve a mostrar (se recuerda en el equipo).',
      '"Más" abre un cajón lateral derecho con los módulos agrupados (Trabajo, Dinero, Herramientas), botones grandes y la cuenta abajo.',
      'En PC, el menú izquierdo marca el módulo activo con una barra lateral y alinea los avisos. No requiere desplegar el backend.',
    ],
  },
  {
    version: '1.149',
    date: '2026-11-09',
    title: 'Se quitó el escaneo de red',
    changes: ['Se quitó la tarjeta "Escaneo de red" de Red y velocidad. El ping, la latencia, el test de velocidad, el rendimiento y la detección del equipo siguen igual.'],
  },
  {
    version: '1.147',
    date: '2026-11-08',
    title: 'Red y velocidad: detecta si es celular, tableta o PC',
    changes: [
      'El módulo detecta solo si lo estás usando desde un celular 📱, una tableta 📲 o una PC / laptop 💻 y lo muestra arriba con el sistema, el navegador, la pantalla, el tipo de conexión (Wi-Fi, datos móviles o cable, cuando el equipo lo informa), núcleos y memoria. Se actualiza solo al girar la pantalla o cambiar de red.',
      'Avisa si estás con datos móviles antes del test, indica en el rendimiento que la medición en celular o tableta puede ser menor que el servicio contratado, y el historial guarda desde qué equipo se hizo cada test. No requiere desplegar el backend.',
    ],
  },
  {
    version: '1.146',
    date: '2026-11-08',
    title: 'Red y velocidad: latencia por destino y rendimiento',
    changes: [
      'Nueva tarjeta "Latencia por destino": mide 10 muestras hacia Google DNS (8.8.8.8), Cloudflare DNS (1.1.1.1), el servidor del test y esta app, con mínimo, máximo, variación y pérdida de cada uno.',
      'El test de velocidad ahora también mide la latencia con la línea llena (mientras descarga) para detectar saturación del router.',
      'Nueva tarjeta "Rendimiento": puntaje de 0 a 100 y qué tan bien aguanta la conexión navegar, videollamadas, streaming HD y 4K, juegos y cuántas cámaras CCTV se pueden ver a distancia según la subida. No requiere desplegar el backend.',
    ],
  },
  {
    version: '1.145',
    date: '2026-11-08',
    title: 'Invitado: servicio de instalación de cámaras',
    changes: [
      'En "Pide tu cotización" (invitado) se agregó el servicio "Instalación de cámaras" 📹. Llega al técnico sin precio para que lo cotice. No requiere desplegar el backend.',
    ],
  },
  {
    version: '1.144',
    date: '2026-11-08',
    title: 'Invitado: servicios sin precio',
    changes: [
      'En "Pide tu cotización" (módulo de invitado) los servicios ya no muestran precio, ni en la lista ni en el resumen al enviar, ni el total estimado. El técnico pone los precios al cotizar.',
    ],
  },
  {
    version: '1.143',
    date: '2026-11-08',
    title: 'Se quitó el envío directo por correo',
    changes: [
      'Se quitó el botón "Enviar por correo" y la casilla de envío automático de la orden de trabajo, junto con la función de Amazon SES. La orden se envía como antes: WhatsApp, Correo (con tu app de correo) o a la app del cliente.',
    ],
  },
  {
    version: '1.141',
    date: '2026-11-08',
    title: 'Nuevo módulo: Red y velocidad',
    changes: [
      'Nuevo módulo del técnico "Red y velocidad" (📡, en Herramientas). Hace ping a 8.8.8.8 solo, una vez por segundo, y muestra la latencia actual, mínimo, promedio, máximo, variación, pérdida y una gráfica de los últimos 60 segundos.',
      'Incluye un test de velocidad (latencia, descarga y subida) con avance en vivo y un historial de los últimos 10 tests en este dispositivo. Usa los servidores de Cloudflare y gasta unos 50–150 MB de datos.',
      'El navegador no permite el ping ICMP clásico: la latencia es el tiempo de ida y vuelta de una petición HTTPS a 8.8.8.8. No requiere desplegar el backend.',
    ],
  },
  {
    version: '1.140',
    date: '2026-11-08',
    title: 'Orden de trabajo: la instalación nueva sin campos de revisión',
    changes: [
      'En una Instalación nueva el formulario ya no pide "Equipo o sistema atendido", "Problema reportado" ni "Diagnóstico / trabajo realizado": eso solo aparece en las Revisiones. Tampoco salen en la vista ni en el PDF de esa orden.',
      'No requiere desplegar el backend.',
    ],
  },
  {
    version: '1.139',
    date: '2026-11-08',
    title: 'Orden de trabajo: instalación nueva o revisión',
    changes: [
      'Al crear una orden de trabajo, el paso 2 pregunta primero si es una Instalación nueva o una Revisión. Según lo elegido se ofrecen los formularios que corresponden (por ejemplo, instalación de cámaras CCTV o mantenimiento / reparación de CCTV) y se abre el formulario con sus tareas y datos.',
      'La app sugiere la opción según lo cotizado. No requiere desplegar el backend.',
    ],
  },
  {
    version: '1.138',
    date: '2026-11-08',
    title: 'Comprobante auxiliar: solo Forma de pago',
    changes: [
      'Se quitó la sección "Servicios y pago". Ahora solo hay "Forma de pago", con las mismas formas que ya usa la app: Efectivo, ACH y Kuara. Lo elegido sale en la vista y en el PDF (si es ACH solo dice "ACH").',
    ],
  },
  {
    version: '1.137',
    date: '2026-11-08',
    title: 'Comprobante auxiliar: facturar productos o servicios',
    changes: [
      'Al agregar a la factura ahora se elige si es un Producto o un Servicio. En Servicios aparecen todos los de la app (los fijos y los que agregaste) con su precio, y se pueden combinar con productos en la misma factura.',
      'La tasa de ITBMS de un servicio es 7 % (o la de un producto con el mismo nombre) y se puede cambiar en cada línea.',
      'El bloque "Servicios y pago" no cambia. No requiere desplegar el backend.',
    ],
  },
  {
    version: '1.136',
    date: '2026-11-08',
    title: 'Comprobante auxiliar: PDF, servicios y pago',
    changes: [
      'El módulo "Factura electrónica" ahora se llama "Comprobante auxiliar" (menú, pestañas, historial, PDF y mensajes).',
      'Los botones WhatsApp y Correo envían el comprobante en PDF: en el celular abren el menú de compartir con el PDF adjunto; en computadora descargan el PDF y abren WhatsApp o el correo para adjuntarlo.',
      'Nueva sección "Servicios y pago": al crear el comprobante se escriben los servicios (opcional) y se elige la forma de pago (Efectivo, ACH o Kuara). Sale en la vista y en el PDF; si es ACH solo dice "ACH". Requiere desplegar el backend (campos nuevos en FeFactura).',
      'Se quitó la etiqueta "Simulada" y el CUFE de la lista, la vista y el PDF.',
      'El historial se ve más compacto en iPhone: número y total arriba, fecha y estado debajo, y botón Ver.',
      'La barra de despliegue de Amplify muestra el porcentaje de avance (0–100 %) junto al tiempo.',
    ],
  },
  {
    version: '1.135',
    date: '2026-11-07',
    title: 'Barra de estado del despliegue en Amplify (técnico)',
    changes: [
      'Nueva barra en el módulo del técnico que muestra en tiempo real si Amplify está desplegando una actualización: en cola, compilando, publicando y verificando, con tiempo transcurrido y barra de avance.',
      'Al terminar avisa "Despliegue terminado"; si falla, la barra se pone roja e indica el paso que falló. Sin despliegues en curso muestra cuándo fue la última publicación.',
      'Requiere desplegar el backend (nueva función deploy-status y consulta deployStatus). Hasta entonces la barra indica que el estado no está disponible.',
    ],
  },
  {
    version: '1.134',
    date: '2026-11-07',
    title: 'Factura electrónica: ver, enviar y eliminar (y mejor en iPhone)',
    changes: [
      'En Factura electrónica › Historial, cada factura tiene un botón "Ver" que abre el documento completo (cliente, productos, ITBMS, total y CUFE).',
      'Desde ahí se puede imprimir, descargar o compartir en PDF, enviar por WhatsApp o por correo (si el cliente no tiene número o correo guardado, la app lo pide) y eliminar la factura.',
      'Al eliminar una factura autorizada por la DGI, la app avisa que borrarla no la anula fiscalmente (para eso se usa una nota de crédito).',
      'Historial, Nueva factura y el detalle se adaptan al iPhone: cada fila pasa a ser una tarjeta, los botones son grandes y los campos no hacen zoom al tocarlos.',
      'No requiere desplegar cambios en el backend.',
    ],
  },
  {
    version: '1.133',
    date: '2026-11-07',
    title: 'Factura electrónica: usa tus clientes y productos de la app',
    changes: [
      'Los productos del módulo Productos ya aparecen en la factura electrónica con su precio. Si agregas o cambias uno allá, se ve aquí solo, sin copiarlo.',
      'Los clientes de la app también aparecen solos: los de las solicitudes (con cuenta y directos), los del inventario y las cuentas registradas. Hay buscador por nombre, correo, teléfono o RUC.',
      'Al elegir un cliente se piden sus datos fiscales (tipo de receptor, RUC y DV). Se guardan al emitir la factura y la próxima vez ya vienen completos; también se pueden editar en la pestaña Clientes.',
      'La tasa de ITBMS de cada producto se fija en la pestaña Productos (por defecto 7 %) y se puede cambiar en cada línea de la factura.',
      'Los formularios \"Agregar solo para facturar\" quedan para clientes o productos que no estén registrados en la app.',
      'No requiere desplegar cambios en el backend (usa las tablas de la v1.132).',
    ],
  },
  {
    version: '1.132',
    date: '2026-11-07',
    title: 'Nuevo módulo: Factura electrónica (DGI Panamá)',
    changes: [
      'Nuevo módulo \"Factura electrónica\" en el menú del técnico (grupo Dinero, junto a Facturación). Tiene cinco pestañas: Nueva, Historial, Clientes, Productos y Mi empresa.',
      'Mi empresa guarda el RUC, DV y razón social del emisor. Clientes (contribuyente, consumidor final o extranjero) y Productos (con ITBMS exento, 7 %, 10 % o 15 %) son propios de este módulo y no se mezclan con los recibos de Facturación.',
      'Nueva factura calcula descuentos, ITBMS y total por línea, guarda la factura y la envía al PAC. El historial muestra el número, estado (autorizada o rechazada), total y CUFE.',
      'Mientras no haya un PAC contratado, las facturas se generan SIMULADAS: llevan la etiqueta \"Simulada\", no tienen validez fiscal y no se envían a la DGI.',
      'La numeración toma el mayor número emitido más 1, y la factura solo se emite con conexión a internet.',
      'Requiere desplegar el backend de Amplify: agrega 5 tablas, una función y la carpeta de comprobantes en Storage. Solo los técnicos tienen acceso.',
    ],
  },
  {
    version: '1.131',
    date: '2026-10-30',
    title: 'Nuevo dashboard del técnico',
    changes: [
      'Inicio del técnico rediseñado. Arriba, \"Atención de hoy\": solicitudes urgentes o de prioridad alta, nuevas sin atender (con la antigüedad de la más vieja), cotizaciones sin respuesta del cliente (con el monto y cuántas llevan 13 días o más) y cotizaciones aceptadas que faltan por facturar.',
      'Nueva tarjeta de ingresos del mes: total (facturas más pagos diarios), comparación con el mes anterior y gráfico de los últimos 6 meses.',
      'Nueva gráfica de solicitudes recibidas en los últimos 14 días, con las abiertas y las resueltas en 30 días.',
      'Los contadores por estado se conservan y siguen filtrando la lista de solicitudes al tocarlos.',
      'Panel lateral: Por atender, Esperando respuesta, Por facturar y Sin movimiento (abiertas sin cambios hace 3 días o más). Tocar una fila abre la solicitud. Se mantiene Abiertas por tipo.',
      'No requiere desplegar cambios en el backend.',
    ],
  },
  {
    version: '1.130',
    date: '2026-10-29',
    title: 'Pantalla ajustada para la app instalada en iPhone',
    changes: [
      'La app instalada en la pantalla de inicio del iPhone ahora ocupa toda la pantalla: el encabezado azul llega hasta arriba, detrás de la hora y la batería, y ya no queda una franja blanca.',
      'El contenido respeta la isla dinámica o muesca y la barra de inicio de abajo: el encabezado, la barra de accesos del técnico, los mensajes, las ventanas y las pantallas de inicio y de ingreso ya no quedan tapados. También funciona con el teléfono en horizontal.',
      'Al tocar un campo para escribir, el iPhone ya no amplía la pantalla. El color de fondo al estirar la pantalla y al abrir la app es el azul del encabezado, no blanco.',
      'Para ver el ajuste en un iPhone que ya tiene la app instalada, ciérrala por completo y vuelve a abrirla (si el encabezado sigue igual, quítala de la pantalla de inicio y vuelve a agregarla). No requiere desplegar el backend de Amplify.',
    ],
  },
  {
    version: '1.129',
    date: '2026-10-28',
    title: 'El técnico puede editar las cotizaciones antes de que se acepten',
    changes: [
      'En cada cotización que el cliente aún no ha aceptado ni rechazado aparece el botón \"Editar\" (solo para el técnico). Permite cambiar conceptos, cantidades, precios, ITBMS, fecha de validez, notas, comentario y cuenta ACH; el total se recalcula.',
      'Al guardar los cambios, el cliente recibe un aviso de que la cotización fue actualizada. El número de la cotización se conserva.',
      'Si el cliente acepta o rechaza mientras se está editando, al guardar la app lo detecta y no permite el cambio. Una cotización ya aceptada o rechazada no se puede modificar.',
      'No requiere desplegar cambios en el backend.',
    ],
  },
  {
    version: '1.128',
    date: '2026-10-25',
    title: 'Mi perfil: ahora también se puede cambiar el nombre del negocio',
    changes: [
      'En Mi perfil hay un campo nuevo, \"Nombre del negocio\", donde puedes escribir cualquier nombre en lugar de TEKNO SOLUCIONES (de 2 a 60 caracteres).',
      'El nombre nuevo se usa en cotizaciones, facturas, órdenes de trabajo, preinspecciones, PDF, mensajes para compartir, la tarjeta digital y el inventario. Se guarda junto con tu nombre y WhatsApp, y a tus clientes les llega en menos de un minuto.',
      'El logotipo es una imagen y no cambia con el nombre. Si no escribes ningún nombre, se sigue usando TEKNO SOLUCIONES.',
      'Requiere desplegar el backend de Amplify (se agrega el campo del nombre del negocio al perfil).',
    ],
  },
  {
    version: '1.127',
    date: '2026-10-25',
    title: 'Solo el módulo del técnico puede editar usuarios y técnicos',
    changes: [
      'La lista y la edición de usuarios (clientes y técnicos) quedó reservada al módulo del técnico: la pantalla Clientes solo se abre con una cuenta de técnico y la función del backend vuelve a comprobar que quien la usa pertenece al grupo de técnicos.',
      'Las cuentas de clientes ya no pueden modificar sus propios datos (por ejemplo su nombre) desde la aplicación ni llamando directamente a Cognito; solo el técnico lo hace desde Clientes. El correo sigue pudiéndose escribir al registrarse.',
      'Requiere desplegar el backend de Amplify (cambia la configuración de acceso de la aplicación y la función de Clientes).',
    ],
  },
  {
    version: '1.126',
    date: '2026-10-25',
    title: 'El técnico también puede editar las cuentas de otros técnicos',
    changes: [
      'En Clientes ahora aparecen todos los usuarios registrados: los clientes y también los técnicos (con la etiqueta \"Técnico\"). Con \"Editar\" se puede poner o corregir el nombre y apellido de cualquiera de ellos, igual que con los clientes.',
      'Nuevo filtro \"Técnicos\" y \"Clientes\" junto a \"Todos\" y \"Sin nombre\". El nombre de una cuenta de técnico no cambia el nombre ni el WhatsApp que ven los clientes: eso sigue en Mi perfil.',
      'Requiere desplegar el backend de Amplify (se actualiza la función de Clientes).',
    ],
  },
  {
    version: '1.125',
    date: '2026-10-25',
    title: 'El nombre del técnico junto a la fecha y la hora',
    changes: [
      'En el encabezado del módulo del técnico, encima de la fecha y la hora, ahora aparece el nombre del técnico (\"👤 Nombre ✏️\"). Tócalo para modificarlo ahí mismo: Guardar, Cancelar, Enter o Esc.',
      'Es el mismo nombre de \"Mi perfil\": al cambiarlo se actualiza el saludo \"Hola, …\", la app de tus clientes y las cotizaciones, preinspecciones y órdenes de trabajo nuevas.',
    ],
  },
  {
    version: '1.124',
    date: '2026-10-25',
    title: 'Nuevo módulo \"Mi perfil\": el técnico cambia su nombre y su WhatsApp',
    changes: [
      'El técnico ya puede cambiar su nombre y su número de WhatsApp en Herramientas → \"Mi perfil\" (también en el menú \"Más\" del celular). Se guarda en la base de datos y se aplica de inmediato en su pantalla.',
      'Los clientes lo ven en su app (botones \"WhatsApp con …\", mosaico de WhatsApp) y también quienes aún no han iniciado sesión o entran como invitados; se actualiza solo en menos de un minuto.',
      'El nombre y el WhatsApp salen en el encabezado de las cotizaciones, las preinspecciones y las órdenes de trabajo (en pantalla, al imprimir y en los PDF), en los mensajes que se comparten y en la tarjeta digital.',
      'Las preinspecciones y órdenes de trabajo nuevas arrancan con el nombre de tu perfil en el campo \"Técnico\". Los documentos ya guardados conservan el nombre que tenían en ese campo.',
    ],
  },
  {
    version: '1.123',
    date: '2026-10-25',
    title: 'Pantalla de acceso más compacta y adaptada a celular, tableta y PC',
    changes: [
      'Acceso del técnico y Acceso de clientes ahora son más compactos: logo, título, rol y fecha ocupan menos alto, y el formulario tiene campos y botones más ajustados, para que todo quepa sin desplazarse en un celular normal.',
      'En celulares de poca altura se oculta la frase explicativa (y la fecha en los más bajos) para que el formulario siempre se vea completo.',
      'En tableta horizontal, PC y celular horizontal la pantalla se divide en dos columnas: la marca (logo, título y fecha) a la izquierda y el formulario a la derecha. En tableta vertical y celular sigue una sola tarjeta centrada.',
    ],
  },
  {
    version: '1.122',
    date: '2026-10-25',
    title: 'Pantalla de acceso: título y frase con letra más marcada',
    changes: [
      'El título (\"Acceso del técnico\" / \"Acceso de clientes\") y la frase de abajo ahora tienen letra más grande (26 y 16 px), color azul muy oscuro sobre fondo blanco y una pequeña línea de color que separa el título de la frase.',
      'El color, el tamaño y el peso de esas letras ahora van fijos en el propio componente, para que ningún otro estilo de la pantalla de acceso de Amplify los pueda aclarar o cambiar.',
    ],
  },
  {
    version: '1.121',
    date: '2026-10-25',
    title: 'Pantalla de acceso: título y frase ahora se leen bien',
    changes: [
      'El título (\"Acceso de clientes\" / \"Acceso del técnico\") y la frase debajo estaban cayendo sobre el fondo azul oscuro y casi no se veían. Ahora el logo, el título, la frase, el rol y la hora están dentro de la misma tarjeta blanca que el formulario, con letra oscura y más grande.',
    ],
  },
  {
    version: '1.120',
    date: '2026-10-25',
    title: 'Pantalla de acceso: letras más claras',
    changes: [
      'La frase de bienvenida (\"Inicia sesión con tu cuenta de técnico.\") ahora tiene letra más grande y de color más oscuro, y se ve bien aunque el celular tenga el modo oscuro automático.',
      'La fecha y la hora se muestran en dos líneas dentro de un recuadro: la fecha arriba y la hora grande abajo, sin parpadeos ni saltos en los segundos, y con los textos bien separados.',
    ],
  },
  {
    version: '1.119',
    date: '2026-10-25',
    title: 'Corrección: el módulo Clientes decía \"Acción no válida\"',
    changes: [
      'Se corrigió la función del módulo Clientes del técnico, que no reconocía la acción pedida y mostraba \"Acción no válida\" en lugar de la lista de clientes.',
      'Ahora también acepta el formato alterno de Amplify y, si no llega el nombre de la acción, lo deduce de los datos enviados.',
    ],
  },
  {
    version: '1.118',
    date: '2026-10-25',
    title: 'Nueva pantalla de Iniciar sesión y Crear cuenta',
    changes: [
      'La pantalla de acceso se rediseñó con el mismo estilo de la pantalla de inicio: fondo azul oscuro, tarjeta blanca centrada, logo de Tekno y un título según entres como técnico o como cliente.',
      'Iniciar sesión y Crear cuenta ahora son un control de dos pestañas, con campos más grandes y fáciles de tocar en el celular, botón principal destacado y mejor aspecto en los mensajes de error.',
      'Al crear la cuenta, el cliente ve una nota que explica que solo necesita su correo y una contraseña, y que su nombre lo agrega el técnico después.',
      'Siguen igual: el botón Cambiar para volver al inicio, la fecha y hora, la versión, el código de confirmación por correo y la recuperación de contraseña. No cambió ninguna configuración de acceso.',
    ],
  },
  {
    version: '1.117',
    date: '2026-10-25',
    title: 'El técnico puede poner el nombre y apellido de los clientes nuevos',
    changes: [
      'Nuevo módulo \"Clientes\" en el menú del técnico: lista todos los clientes registrados (los más nuevos primero), con búsqueda por nombre o correo y un filtro para ver solo los que no tienen nombre.',
      'Con el botón \"Editar\" el técnico escribe el nombre y el apellido del cliente. Ese nombre queda guardado en la cuenta del cliente y aparece en su módulo, junto al saludo y la hora.',
      'El cliente ve su nombre nuevo al abrir de nuevo la app o al tocar Actualizar. Las solicitudes que ya tenía también pasan a mostrar el nombre corregido.',
      'Las cuentas de técnicos no se pueden editar desde aquí. Requiere internet y que se despliegue el backend (se agrega una función nueva en Amplify).',
    ],
  },
  {
    version: '1.116',
    date: '2026-10-25',
    title: 'Nuevo icono de la app instalada con el logo de Tekno',
    changes: [
      'El icono que aparece al instalar la aplicación (pantalla de inicio del celular, escritorio y avisos) ahora es el logo actual de Tekno Soluciones: el hexágono azul con la T, en lugar de la cámara anterior.',
      'Se agregó una versión del icono ajustada para Android (adaptable a círculo o cuadrado redondeado), para que el logo no se recorte.',
      'La insignia pequeña de las notificaciones también usa el hexágono de Tekno.',
      'Si ya tienes la app instalada y ves el icono anterior, ciérrala y ábrela otra vez; si sigue igual, desinstálala y vuelve a instalarla (en iPhone siempre hace falta reinstalar).',
    ],
  },
  {
    version: '1.115',
    date: '2026-10-24',
    title: 'Rediseño profesional de toda la aplicación',
    changes: [
      'Nueva apariencia más sobria y ordenada en los tres módulos: fondo liso, tarjetas blancas con borde fino, botones de color sólido, campos de formulario más claros y tablas con encabezado definido.',
      'Las etiquetas de estado y prioridad (Nuevo, En proceso, Cotizado, Resuelto, Urgente, etc.) ahora llevan un punto de color y colores más suaves y fáciles de distinguir.',
      'Los accesos y mosaicos del panel son planos, con el ícono sobre un recuadro suave; se quitaron la inclinación, los brillos y los saltos al pasar el cursor.',
      'El banner de bienvenida, el encabezado y el menú lateral del técnico usan un azul sólido y una marca lateral para indicar dónde estás, en lugar de rellenos de color.',
      'Ventanas emergentes, avisos y mensajes con bordes y sombras más discretos. Se respeta la opción de movimiento reducido del dispositivo.',
      'Solo cambió la apariencia: no se modificó ninguna función, configuración, dato ni el backend de Amplify.',
    ],
  },
  {
    version: '1.114',
    date: '2026-10-24',
    title: 'Barra de accesos del técnico a la mano derecha',
    changes: [
      'En celular, la barra inferior del módulo técnico ahora es vertical y queda pegada al borde derecho de la pantalla, con los mismos accesos (Inicio, Chat, Invitado, Facturas y Más).',
      'El menú \"Más\" se abre a la izquierda de la barra, y el contenido deja espacio para que la barra no tape nada.',
    ],
  },
  {
    version: '1.113',
    date: '2026-10-24',
    title: 'Corrección: imágenes de productos demasiado grandes',
    changes: [
      'Se corrigió un estilo que estiraba la imagen del producto al ancho de la tarjeta en la lista de Productos; ahora siempre se ve como miniatura de 44 px, sin importar el tamaño original de la foto.',
    ],
  },
  {
    version: '1.112',
    date: '2026-10-24',
    title: 'Imágenes de productos más pequeñas y más acertadas',
    changes: [
      'Las imágenes ahora se ven en miniaturas compactas (en el formulario, en la lista de Productos y en el botón \"📦 Productos\") y se guardan más livianas (máx. 160 px); se muestran completas, sin recortar.',
      'La búsqueda revisa el título, la descripción y las categorías de cada foto, y la compara con las palabras clave del producto (en español e inglés, y el modelo o código si lo escribes).',
      'Si ninguna foto coincide bien, ya no pone una cualquiera: te lo avisa para que elijas entre las opciones aproximadas o subas tu foto. Al guardar sin elegir, solo se agrega imagen si la coincidencia es clara.',
    ],
  },
  {
    version: '1.111',
    date: '2026-10-24',
    title: 'Búsqueda de imágenes de productos más profunda',
    changes: [
      'La búsqueda ahora prueba varias formas del nombre (con el código o modelo, en inglés y una versión corta) en lugar de una sola.',
      'Consulta varias fuentes a la vez (Wikimedia Commons, Wikipedia en español e inglés y, si hacen falta más, Openverse) y ordena las imágenes por cuánto coinciden con el producto; descarta logos, mapas y fotos muy pequeñas.',
      'Muestra hasta 12 opciones para elegir, y al guardar usa una búsqueda rápida para no hacerte esperar.',
    ],
  },
  {
    version: '1.110',
    date: '2026-10-24',
    title: 'Productos con imagen automática',
    changes: [
      'Al agregar un producto, la app busca sola una imagen que corresponda a su nombre (fuentes abiertas: Openverse y Wikimedia Commons) y la guarda con el producto. Si no encuentra, se guarda sin imagen.',
      'Botón \"Buscar imagen\": muestra varias opciones para elegir; \"Subir foto\" para usar la tuya y \"Quitar imagen\" si no quieres ninguna.',
      'La imagen se ve en la lista de Productos y en el botón \"📦 Productos\" al cotizar y facturar.',
      'Los productos que ya tenías se conservan; si a uno viejo le agregas imagen, se actualiza sin duplicarse.',
    ],
  },
  {
    version: '1.109',
    date: '2026-10-24',
    title: 'Productos: tus productos ya guardados se conservan',
    changes: [
      'El módulo Productos lee todos los productos que ya tengas guardados, estén donde estén, y los muestra juntos; ninguna actualización los borra ni los duplica.',
      'Editar o quitar un producto se hace en el mismo lugar donde está guardado.',
      'El backend vuelve a incluir la tabla de productos y queda protegida con una nota para que no se quite por error.',
    ],
  },
  {
    version: '1.108',
    date: '2026-10-24',
    title: 'Productos funciona sin cambios en el backend',
    changes: [
      'El catálogo de Productos ahora se guarda en la tabla de servicios que ya existe, así que funciona de inmediato sin publicar nada nuevo en Amplify.',
      'Los productos no aparecen mezclados con los servicios de Facturación; se ven en el módulo Productos y en el botón \"📦 Productos\" al cotizar y facturar.',
    ],
  },
  {
    version: '1.107',
    date: '2026-10-24',
    title: 'Corrección: error al abrir Cotizar / Facturar / Productos',
    changes: [
      'Se corrigió el error \"Cannot read properties of undefined (reading observeQuery)\": ahora, si el backend aún no tiene el catálogo de productos, la app no se cae; el módulo Productos explica qué falta y el botón de productos se oculta en cotizaciones y facturas.',
    ],
  },
  {
    version: '1.106',
    date: '2026-10-24',
    title: 'Nuevo módulo: Productos',
    changes: [
      'Módulo Productos (técnico): agrega productos con nombre, precio, código y unidad; edítalos o quítalos cuando quieras.',
      'En Cotizar y en Facturar aparece el botón \"📦 Productos\" con buscador: tocas un producto y se agrega como renglón con su precio (si ya está, suma una unidad).',
      'Requiere publicar el backend de Amplify (nuevo modelo Product); los datos de facturas y cotizaciones anteriores no cambian.',
    ],
  },
  {
    version: '1.105',
    date: '2026-10-24',
    title: 'Técnico: sin botón de tres líneas arriba',
    changes: [
      'Se quitó el botón de tres líneas (☰) de la barra superior del técnico.',
      'En celular, \"Más\" en la barra inferior abre el menú completo (módulos, actualizar, cambiar tipo y salir) como una hoja sobre la barra.',
    ],
  },
  {
    version: '1.104',
    date: '2026-10-24',
    title: 'Módulo del técnico rediseñado',
    changes: [
      'Computadora: menú lateral fijo con los módulos agrupados en Trabajo, Dinero y Herramientas, con avisos numéricos en Chat y Cotizaciones web.',
      'Celular: barra inferior con Solicitudes, Chat, Cotizaciones web, Facturación y Más (abre el menú completo).',
      'Panel de solicitudes en dos columnas: indicadores y lista a la izquierda; estado del técnico, \"Por atender\" y carga por tipo a la derecha.',
      'Encabezado de cada módulo más sencillo (título y ayuda plegable), ya que el cambio de módulo está en el menú lateral o en la barra inferior.',
    ],
  },
  {
    version: '1.103',
    date: '2026-10-24',
    title: 'Nuevo diseño de toda la aplicación',
    changes: [
      'Rediseño visual completo: colores, tipografía, tarjetas, botones, formularios y listas renovados. Todas las funciones siguen igual.',
      'Encabezado fijo arriba para tener siempre a mano el menú y la versión.',
      'Campos y botones más grandes y con un resalte claro al enfocarlos; mejor lectura en celular.',
      'Banner de bienvenida más calmado y compacto, sin fondo en movimiento.',
    ],
  },
  {
    version: '1.102',
    date: '2026-10-24',
    title: 'Módulos del técnico más compactos y accesibles',
    changes: [
      'Nueva barra de módulos en una sola fila que se desliza de lado (antes eran 15 iconos grandes que ocupaban media pantalla). Aparece arriba en Solicitudes y en cada módulo.',
      'Los avisos de Chat y Cotizaciones web ahora son un numerito rojo sobre la pestaña.',
      'La explicación de cada módulo quedó en un botón \"Ayuda\" que se abre solo cuando lo necesitas.',
      'Cotizaciones web: buscador por cliente, teléfono o servicio y filtros por estado en una fila compacta.',
      'Preinspección: botones más compactos y con nombre claro para lectores de pantalla.',
      'Accesibilidad: las filas de solicitudes y cotizaciones se pueden abrir con teclado (Tab y Enter), la barra de módulos se recorre con las flechas, y se quitó la animación continua del icono.',
    ],
  },
  {
    version: '1.101',
    date: '2026-10-24',
    title: 'Revisión general: totales exactos y protección contra errores al publicar',
    changes: [
      'Cotizaciones, facturas y cotizaciones de invitados ahora calculan subtotal, ITBMS y total con el mismo cálculo, redondeado a centavos (se evitan diferencias de 1 centavo).',
      'Cantidades o precios negativos ya no restan del total.',
      'La publicación ahora se detiene si el código tiene un error de \"X is not defined\" (como el que hubo en la v1.98), para que no llegue a los celulares.',
    ],
  },
  {
    version: '1.100',
    date: '2026-10-23',
    title: 'Facturar cliente directo: ITBMS 7% aplica / no aplica',
    changes: [
      'Facturar · cliente directo: ahora se ve claramente la opción ITBMS 7% con los botones \"Aplica\" y \"No aplica\" (antes era una casilla pequeña que casi no se notaba).',
      'El total de abajo indica el ITBMS calculado o \"no aplica\" según lo elegido.',
    ],
  },
  {
    version: '1.99',
    date: '2026-10-23',
    title: 'Corrección: error al abrir Cotizar / Facturar cliente directo',
    changes: [
      'Se corrigió el error \"setCatTouched is not defined\" que aparecía al elegir el tipo de problema o la subcategoría en Cotizar y Facturar cliente directo.',
    ],
  },
  {
    version: '1.98',
    date: '2026-10-23',
    title: 'Estado del técnico más compacto y se quita Programas',
    changes: [
      'Técnico: se quitó el módulo \"Programas\" del menú y de los accesos de cada módulo.',
      'Mi estado: Disponible, Ocupado y No disponible ahora son botones pequeños en forma de píldora con un punto de color (antes eran tarjetas grandes con emoji). La descripción del estado elegido se muestra debajo. En celular caben los tres en una sola fila.',
      'Sin internet: la copia de datos para trabajar sin conexión ahora siempre se descarga al entrar, incluso si la sesión se identifica antes de que termine de abrirse el almacenamiento del dispositivo.',
    ],
  },
  {
    version: '1.97',
    date: '2026-10-23',
    title: 'Avisos de actualización más claros y diagnóstico',
    changes: [
      'Al abrir la app ya actualizada ahora sale un aviso "App actualizada" que se queda hasta tocar "Entendido" (antes era una franja de pocos segundos que se podía pasar por alto).',
      'Cada despliegue marca el service worker (sw.js): el celular lo detecta como versión nueva y revisa de inmediato si debe mostrar la actualización obligatoria. Al volver a la app también se le pide revisar.',
      'Versiones → "¿Por qué no me avisa de las versiones nuevas?": revisa en este dispositivo la conexión, la versión publicada, el service worker, el permiso de notificaciones y la suscripción push, dice qué arreglar y permite activar los avisos y copiar el informe.',
      'El aviso push de versión nueva deja registros en CloudWatch (función update-notifier): cuándo la dispara Amplify, a cuántos dispositivos lo envía y cuántos fallan.',
    ],
  },
  {
    version: '1.96',
    date: '2026-10-23',
    title: 'Pantalla de inicio más compacta',
    changes: [
      'Pantalla de inicio (donde eliges Cliente, Técnico o Invitado) más pequeña y compacta en el celular: logo, saludo, reloj, carrusel de servicios y tarjetas de los tres módulos reducidos para verlo todo casi sin desplazarte.',
    ],
  },
  {
    version: '1.95',
    date: '2026-10-23',
    title: 'Soporte remoto con permiso del cliente',
    changes: [
      'Soporte remoto (técnico): ahora el técnico pide permiso al cliente que compartió su ID de AnyDesk y solo puede conectarse cuando el cliente lo autoriza.',
      'Cliente: recibe la solicitud dentro de su solicitud abierta y elige "Autorizar permiso total" o solo algunos permisos (ver pantalla, teclado y mouse, archivos, reinicio, instalar programas). Puede rechazar o retirar el permiso cuando quiera.',
      'El permiso vence solo a las 4 horas. Cada paso (solicitud, autorización, rechazo, fin) queda en los comentarios de la solicitud y avisa al otro por notificación.',
    ],
  },
  {
    version: '1.94',
    date: '2026-10-22',
    title: 'Todo el módulo de técnico funciona sin internet',
    changes: [
      'Al entrar con internet, la app deja guardada una copia de tus datos (solicitudes, comentarios, cotizaciones, facturas, órdenes, inventario, historial, chat, etc.). Así todas las opciones se pueden abrir sin conexión, incluso las que nunca habías visitado y el detalle de cada solicitud.',
      'Lo que haces sin internet (crear solicitudes, cotizar, facturar, órdenes, notas, inventario, chat) se guarda en el equipo y se sube solo, en orden, cuando vuelve la conexión.',
      'Las fotos que ya viste quedan guardadas en el equipo para verlas sin internet.',
      'Invitados: la solicitud de cotización enviada sin internet ahora se entrega correctamente al volver la conexión.',
      'Los PDF con el icono de Kuara también se generan sin internet.',
      'Necesitan internet por su naturaleza: Programas, Clima, Sismos, buscar actualizaciones, conectarse por AnyDesk, eliminar una solicitud completa y enviar por WhatsApp o correo.',
    ],
  },
  {
    version: '1.93',
    date: '2026-10-22',
    title: 'Pantalla principal más profesional',
    changes: [
      'Pantalla de inicio rediseñada: fondo sobrio, tarjeta con franja de color, títulos más claros y una barra única para el clima y la hora. Los dos estados verdes siguen a la izquierda del logo.',
      'Los tres módulos (cliente, técnico e invitado) con colores más profundos para que el texto se lea bien, y sin brillos ni movimientos permanentes: ahora solo reaccionan al tocarlos.',
      'El carrusel de servicios sigue cambiando solo, con un diseño más limpio. El botón de música ya no se queda flotando sobre el contenido ni tapa el logo en celular.',
    ],
  },
  {
    version: '1.92',
    date: '2026-10-21',
    title: 'Nuevo aspecto: pantalla principal, cliente y técnico',
    changes: [
      'Pantalla principal: logo sobre una placa limpia, estados y fecha ordenados y sin salirse de la tarjeta. En computadora los tres módulos (cliente, técnico e invitado) quedan al lado de los servicios, todos a la vista sin desplazarte.',
      'Encabezado más compacto en celular, fijo al desplazarte; Actualizar, Cambiar tipo y Salir pasaron al menú ☰ (también para el cliente). El menú se desplaza si no cabe en pantalla.',
      'Panel de solicitudes: las fichas ya no cortan las palabras por la mitad y en celular las etiquetas de cada solicitud pasan debajo del título. Los accesos de cada módulo muestran completos sus nombres.',
      'Mi estado (técnico) ocupa menos espacio en celular. Campos, botones y tarjetas con un estilo más claro y con foco visible para teclado.',
    ],
  },
  {
    version: '1.91',
    date: '2026-10-21',
    title: 'Órdenes de trabajo desde una cotización aprobada',
    changes: [
      'Técnico: la orden de trabajo ahora se crea a partir de una cotización aprobada por el cliente. Paso 1: eliges la cotización; paso 2: el tipo de servicio (la app sugiere el que corresponde a lo cotizado).',
      'La orden trae los datos del cliente y los servicios aprobados como trabajos por marcar, además de las tareas propias del tipo de servicio. Muestra el número de la cotización de origen.',
      'La orden es un documento independiente: tiene su propio número y su propia copia de lo aprobado, así que no cambia si se modifica la cotización y no se borra al eliminar la solicitud.',
    ],
  },
  {
    version: '1.90',
    date: '2026-10-20',
    title: 'Órdenes de trabajo',
    changes: [
      'Técnico: nueva opción \"Órdenes de trabajo\" en el menú. La orden es la constancia para el cliente del trabajo realizado.',
      'Se crea según el tipo de servicio (instalación de cámaras, mantenimiento de CCTV, red y Wi-Fi, reparación de PC, actualización de componentes, Office, sistema operativo y virus, soporte remoto u otro): cada tipo trae su lista de trabajos y sus propios datos.',
      'Incluye cliente, horario, equipo, problema, trabajos realizados, materiales, resultado, recomendaciones, garantía y firmas del técnico y del cliente.',
      'Se imprime o se descarga en PDF protegido contra modificaciones, y se envía por WhatsApp o correo. Si la solicitud es de un cliente con cuenta, también la ve dentro de su solicitud y recibe un aviso.',
    ],
  },
  {
    version: '1.89',
    date: '2026-10-20',
    title: 'Acceso remoto al equipo del cliente',
    changes: [
      'Cliente: en cada solicitud abierta puede compartir su ID de AnyDesk con el técnico (y cambiarlo o dejar de compartirlo). También lo puede enviar al pedir soporte remoto.',
      'Técnico: nuevo botón "Acceso remoto" en el menú con los IDs compartidos y un botón "Conectar con AnyDesk" (abre AnyDesk con ese ID) o copiar el ID. El mismo botón aparece dentro de la solicitud del cliente.',
      'Cuando el cliente comparte su ID, el técnico recibe una notificación. La conexión siempre la acepta el cliente en su equipo; no se guardan contraseñas.',
    ],
  },
  {
    version: '1.88',
    date: '2026-10-20',
    title: 'Iconos más compactos',
    changes: [
      'Panel de solicitudes (técnico) y accesos rápidos del módulo de cliente: los iconos ahora son más pequeños, en una sola fila cada uno (icono, nombre y contador), para ver más opciones sin desplazarte.',
    ],
  },
  {
    version: '1.87',
    date: '2026-10-20',
    title: 'Factura sin solicitud y pestañas compactas',
    changes: [
      'La factura (impresa y en pantalla) ya no muestra la línea "Servicio" con la solicitud; solo cliente, conceptos y totales.',
      'Facturación: las tres opciones (Nueva, Servicios y Facturas) ahora son un selector compacto de una sola fila, más limpio y fácil de tocar en el celular.',
    ],
  },
  {
    version: '1.86',
    date: '2026-10-20',
    title: 'Facturación más compacta y profesional',
    changes: [
      'Nueva factura: se quitaron "Tipo de servicio" y "Subcategoría"; ya no se piden al facturar.',
      'Pantalla inicial rediseñada: cliente, servicios y pago en pasos cortos, líneas en forma de tabla con su importe, nota opcional y barra inferior con el total y el botón "Crear factura".',
      'Pestañas del módulo más sobrias: Nueva, Servicios y Facturas.',
    ],
  },
  {
    version: '1.85',
    date: '2026-10-19',
    title: 'Nuevo módulo de Facturación',
    changes: [
      'Nueva opción "Facturación" en el menú del técnico, con tres pestañas: Nueva factura, Servicios y precios, y Facturas.',
      'Nueva factura: elige o registra al cliente y toca los servicios con precio para agregarlos. También puedes facturar servicios que no están en la lista (descripción y precio libres) y guardarlos con 💾 para tenerlos la próxima vez. Incluye la opción de facturar desde una cotización aprobada.',
      'Servicios y precios: agrega servicios nuevos con su precio, edítalos o quítalos. Los nuevos aparecen también como botones al crear cotizaciones y facturas.',
      'Facturas: lista de lo facturado con el total del mes y buscador; toca una para abrirla.',
    ],
  },
  {
    version: '1.84',
    date: '2026-10-19',
    title: 'Chat en línea con el técnico, en tiempo real',
    changes: [
      'Módulo del cliente: nueva tarjeta "Chat en línea" en la pantalla principal. El cliente escribe y el técnico recibe el mensaje al instante, sin recargar; las respuestas del técnico también llegan en vivo. Enter envía y Shift+Enter hace un salto de línea.',
      'Módulo técnico: nueva sección "Chat" en el menú con la lista de conversaciones (la más reciente primero, con contador de mensajes sin leer) y el hilo para responder a cada cliente.',
      'Avisos: cada mensaje nuevo llega como notificación push (al técnico cuando escribe un cliente y al cliente cuando responde el técnico) y marca el contador en la tarjeta, el menú y el icono de la app. Al tocar el aviso se abre el chat.',
      'Si no hay internet, el mensaje queda en cola ("enviando…") y se envía solo al volver la conexión.',
    ],
  },
  {
    version: '1.83',
    date: '2026-10-18',
    title: 'Facturar · cliente directo: servicios con precio y cotizaciones aprobadas',
    changes: [
      'En "Facturar · cliente directo" ahora aparecen los servicios con sus precios ya establecidos (se agregan con un toque), y se pueden agregar más conceptos o servicios existentes, con cantidad y precio editables.',
      'La factura se crea ahí mismo: se guarda el cliente, la forma de pago, el ITBMS y las notas, y se abre lista para ver, imprimir o enviar.',
      'Nueva opción "Desde cotización aprobada": elige una cotización que el cliente aceptó, se cargan sus conceptos, el ITBMS y la forma de pago elegida, y se factura sobre la misma solicitud. Avisa si la solicitud ya tiene una factura.',
    ],
  },
  {
    version: '1.82',
    date: '2026-10-18',
    title: 'Logo corregido: "SOLUCIONES" completo',
    changes: [
      'Se corrigió el logo de Tekno Soluciones: la última letra "S" de "SOLUCIONES" se cortaba y se leía "SOLUCIONE". Ahora la palabra sale completa en todas las pantallas y dispositivos.',
      'La corrección también se aplica a las cotizaciones y facturas en PDF, la tarjeta digital, la pantalla de inicio y la barra superior, porque todos usan el mismo logo.',
    ],
  },
  {
    version: '1.81',
    date: '2026-10-18',
    title: 'Actualización obligatoria más confiable en el celular',
    changes: [
      'La app revisa si hay una versión nueva cada vez que vuelve a primer plano en el celular (no solo al abrirla) y reintenta si la red tarda en responder.',
      'Evita avisos falsos: solo pide actualizar si la versión publicada es más reciente que la abierta.',
      'Nuevo botón "Buscar actualización ahora" en Versiones para comprobarlo a mano.',
      'La página principal ya no se guarda en el navegador del celular, para que siempre cargue la versión nueva.',
    ],
  },
  {
    version: '1.80',
    date: '2026-10-18',
    title: 'Mismos precios para técnico e invitado',
    changes: [
      'El módulo "Soy invitado" usa ahora los mismos servicios y precios que el técnico: Activación de Office $15.00, Activación remota de Office $10.00, Instalación de Office completa $25.00 y Revisión de PC $15.00.',
      'Las solicitudes de invitados que ya estaban guardadas con los nombres anteriores mantienen su precio.',
    ],
  },
  {
    version: '1.79',
    date: '2026-10-18',
    title: 'Precios actualizados de los servicios rápidos',
    changes: [
      'Cotización y factura del técnico: Activación de Office $15.00, Activación remota de Office $10.00, Instalación de Office completa $25.00 y Revisión de PC $15.00.',
    ],
  },
  {
    version: '1.78',
    date: '2026-10-18',
    title: 'Servicios con precio también en la factura',
    changes: [
      'Al crear una factura en el módulo técnico están los mismos botones de la cotización: Activación de Office $10.00, Activación remota de Office $15.00, Instalación de Office completa $25.00 y Revisión de PC $15.00.',
    ],
  },
  {
    version: '1.77',
    date: '2026-10-18',
    title: 'Servicios con precio en la cotización',
    changes: [
      'Al crear una cotización en el módulo técnico hay botones para agregar con un toque: Activación de Office $10.00, Activación remota de Office $15.00, Instalación de Office completa $25.00 y Revisión de PC $15.00.',
      'Si tocas el mismo servicio otra vez, suma una unidad a la misma línea. El precio se puede editar después.',
    ],
  },
  {
    version: '1.76',
    date: '2026-10-18',
    title: 'La factura se imprime en una sola hoja',
    changes: [
      'Al imprimir una factura ya no salen 3 copias: se imprime una sola hoja (recibo de 58 mm) con la factura, tanto para el técnico como para el cliente.',
    ],
  },
  {
    version: '1.75',
    date: '2026-10-18',
    title: 'El carrusel de servicios cambia solo',
    changes: [
      'Los servicios de la pantalla de inicio cambian automáticamente cada 5 segundos, sin depender de las animaciones del teléfono y sin detenerse después de tocar una flecha o un punto.',
      'Solo se detiene mientras mantienes presionado el carrusel.',
      'Se quitó el botón "Cotizar este servicio".',
    ],
  },
  {
    version: '1.74',
    date: '2026-10-18',
    title: 'Carrusel interactivo de servicios en la pantalla de inicio',
    changes: [
      'El servicio que iba rotando ahora está en el centro de la pantalla como un carrusel grande, con icono, descripción y barra de progreso.',
      'Se maneja con las flechas, los puntos, deslizando el dedo o con el teclado; se pausa al tocarlo o pasar el puntero; el icono reacciona al tocarlo.',
      'Botón "Cotizar este servicio" que lleva directo a pedir una cotización sin registrarte.',
    ],
  },
  {
    version: '1.73',
    date: '2026-10-18',
    title: 'Pantalla de inicio: estados junto al logo y módulos más llamativos',
    changes: [
      'Los estados verdes ("Técnico disponible" y "En línea") ahora están a la izquierda del logo de Tekno Soluciones.',
      'Las tarjetas "Soy cliente", "Soy técnico" y "Soy invitado" son ahora bloques de color con degradado, icono grande, brillo que las cruza y un botón "Entrar" visible.',
    ],
  },
  {
    version: '1.72',
    date: '2026-10-15',
    title: 'Pantalla de inicio renovada con el logo de Tekno Soluciones',
    changes: [
      'El logo de Tekno Soluciones ahora se ve grande y centrado al abrir la app, con una entrada animada y un halo de luz suave.',
      'Encabezado más limpio: saludo, título "Soporte técnico" y una línea con los servicios (cámaras, redes y computadoras).',
      'Las tarjetas "Soy cliente", "Soy técnico" y "Soy invitado" tienen cada una su color de acento y un icono con fondo, para distinguirlas de un vistazo.',
    ],
  },
  {
    version: '1.71',
    date: '2026-10-14',
    title: 'Ingresos diarios del técnico',
    changes: [
      'Nueva opción "Ingresos" en el menú del técnico: registra tus pagos diarios por otros trabajos con fecha, monto, concepto y si fue en efectivo o por Kuara.',
      'Muestra el conteo de lo que ingresa: hoy, esta semana, este mes y total acumulado, cada uno separado en efectivo y Kuara, y el detalle por día de cada mes.',
      'Cada pago se puede modificar o eliminar. Solo los técnicos ven este módulo.',
    ],
  },
  {
    version: '1.70',
    date: '2026-10-13',
    title: 'Soporte remoto para clientes',
    changes: [
      'Nuevo icono "Soporte remoto" en la pantalla principal del cliente: botones para descargar AnyDesk para Windows o Mac (resalta el de tu equipo) y un formulario para enviar tus datos de contacto.',
      'La solicitud llega al técnico como una solicitud nueva (con aviso) e incluye tu teléfono, equipo, horario que te conviene y tu ID de AnyDesk si ya lo tienes.',
    ],
  },
  {
    version: '1.69',
    date: '2026-10-12',
    title: 'Programas comprimidos para el técnico',
    changes: [
      'Nueva opción "Programas" en el menú del técnico: sube archivos comprimidos (ZIP, RAR, 7Z…) o instaladores a la nube, con barra de progreso y porcentaje, y descárgalos desde cualquier dispositivo.',
      'Cada programa se puede descargar, copiar su enlace temporal (1 hora) o eliminar. Solo los técnicos pueden verlos.',
    ],
  },
  {
    version: '1.68',
    date: '2026-10-11',
    title: 'Cotizar a clientes registrados y precios de Office',
    changes: [
      'Al cotizar o facturar "directo", el técnico ahora puede elegir entre todos los clientes ya registrados: los que tienen cuenta en la app, los clientes directos y los del inventario. Se busca por nombre, teléfono o correo, y "Ver todos" muestra la lista completa.',
      'Módulo de invitados: Instalación de Office $25.00, Activación de Office $10.00 y Revisión de PC / Laptop $15.00. El invitado ve el precio en cada servicio y el total de los que tienen precio; los demás los cotiza el técnico.',
      'Cuando el técnico abre una cotización de invitado, los servicios con precio ya vienen con su valor y puede ajustarlo.',
    ],
  },
  {
    version: '1.67',
    date: '2026-10-11',
    title: 'Kuara en las cotizaciones',
    changes: [
      'Cuando la forma de pago es Kuara, la cotización (pantalla, PDF y mensaje de WhatsApp) muestra el icono de Kuara y el número 63516480.',
      'Al aceptar una cotización con Kuara, el cliente ve el número y puede copiarlo.',
    ],
  },
  {
    version: '1.66',
    date: '2026-10-11',
    title: 'Leer equipos: elegir cliente del inventario',
    changes: [
      'Después de leer un equipo se muestran los clientes que ya están en el inventario (con su contacto y cuántos equipos tienen) para elegir a quién guardarlo.',
      'Si el cliente no está en el inventario, se agrega como cliente nuevo (nombre, teléfono, correo y dirección) al guardar el equipo.',
    ],
  },
  {
    version: '1.65',
    date: '2026-10-11',
    title: 'Leer equipos (técnico)',
    changes: [
      'Nuevo módulo "Leer equipos" en el área del técnico: muestra las características del dispositivo donde abres la app (PC o celular, instalada o en el navegador).',
      'Lector completo para Windows (Leer-equipo.bat): crea un reporte con procesador, RAM por módulo, discos, tarjeta de video, placa madre, BIOS, número de serie y red. Se importa en el módulo.',
      'Cualquier lectura se puede guardar en el inventario del cliente con todas las características en las notas.',
    ],
  },
  {
    version: '1.64',
    date: '2026-10-11',
    title: 'Se quitó Yappy',
    changes: ['Se eliminó Yappy de las formas de pago de las facturas. Quedan Efectivo, Kuara, Transferencia y Tarjeta.'],
  },
  {
    version: '1.63',
    date: '2026-10-11',
    title: 'Pago con Kuara',
    changes: [
      'Nueva forma de pago "Kuara" con su icono: al aceptar una cotización, en la cotización web de invitados y al crear una factura.',
      'Kuara aparece también en el PDF de la cotización, en los avisos al técnico y en el historial.',
    ],
  },
  {
    version: '1.62',
    date: '2026-10-11',
    title: 'Se anuló el acceso con Google',
    changes: [
      'Se retiró la preparación del acceso con Google. El inicio de sesión sigue con correo y contraseña, igual que antes.',
    ],
  },
  {
    version: '1.58',
    date: '2026-10-11',
    title: 'Avisos de sismos',
    changes: [
      'Aviso en pantalla cuando hay un sismo de magnitud 4.0 o más en las últimas 24 horas cerca de Panamá (hasta 600 km), con magnitud, lugar, hora, profundidad y distancia. Se muestra en la pantalla principal y en los módulos, y se puede cerrar.',
      'Botón "Sismos recientes" en la pantalla principal con los sismos de la última semana.',
      'Si la app está abierta y diste permiso de notificaciones, avisa también con una notificación cuando ocurre un sismo de magnitud 4.5 o más.',
      'Datos del USGS, solo informativos: la fuente oficial en Panamá es SINAPROC / IGC-UP.',
    ],
  },
  {
    version: '1.57',
    date: '2026-10-10',
    title: 'Manuales para el técnico',
    changes: [
      'Nueva opción "Manuales" en el menú del técnico, junto a Inventario.',
      'Primer manual: cable de red RJ45 con la imagen del armado (T568B y T568A), tabla de colores por pin, cable directo y cruzado, paso a paso y consejos. La imagen se puede compartir, descargar o imprimir, y funciona sin conexión.',
    ],
  },
  {
    version: '1.56',
    date: '2026-10-09',
    title: 'Corrección: la app no abría',
    changes: [
      'Se corrigió el error "Client could not be generated" que impedía abrir la app en la versión 1.55. El modo sin conexión sigue igual.',
    ],
  },
  {
    version: '1.55',
    date: '2026-10-09',
    title: 'Modo sin conexión',
    changes: [
      'La app abre y se puede usar sin internet: se ve lo último que se había cargado y los cambios hechos sin conexión (crear, modificar, eliminar, fotos y cotizaciones de invitado) se guardan en el dispositivo.',
      'Al volver el internet, los cambios pendientes se suben solos y en orden. Si alguno no se puede subir, aparece un aviso con las opciones Reintentar o Descartar.',
      'Nuevo indicador de conexión en los módulos: 🟢 En línea, 🔴 Sin conexión, 🔄 Subiendo cambios y ⚠️ cambios sin subir, con un aviso grande cuando se trabaja sin conexión.',
      'Eliminar una solicitud completa y obtener datos nuevos siguen necesitando internet.',
    ],
  },
  {
    version: '1.54',
    date: '2026-10-09',
    title: 'PDF protegidos contra modificaciones',
    changes: [
      'Los PDF de cotización que la app genera y envía a los clientes ahora salen protegidos: se pueden abrir, ver, imprimir y copiar, pero los programas de PDF no permiten modificarlos, anotarlos ni reorganizar sus páginas.',
      'Nuevo botón "🔒 PDF protegido" en la cotización (módulo del técnico) para enviar o descargar el PDF protegido de cualquier cotización, incluidas las de clientes directos.',
      'Nota: "Imprimir / Guardar PDF" usa el PDF del navegador y no se puede proteger; para enviar al cliente conviene usar "PDF protegido".',
    ],
  },
  {
    version: '1.53',
    date: '2026-10-09',
    title: 'Hora más compacta',
    changes: [
      'En los módulos de cliente y técnico, el reloj ahora es mucho más pequeño: hora en una línea y fecha corta (por ejemplo, "vie 9 oct").',
      'En el celular el reloj es una franja delgada en vez de un bloque grande, y el banner ocupa menos espacio. Se sigue pudiendo tocar para cambiar entre 12 y 24 horas.',
    ],
  },
  {
    version: '1.52',
    date: '2026-10-09',
    title: 'Música un poco más alta',
    changes: ['La música de la pantalla principal suena más fuerte que antes.'],
  },
  {
    version: '1.51',
    date: '2026-10-08',
    title: 'Elegir cliente directo ya registrado',
    changes: [
      'Al cotizar o facturar a un cliente directo, ahora hay una lista con los clientes ya registrados (con buscador por nombre o teléfono).',
      'Al elegir uno se llenan sus datos (nombre, teléfono, correo y dirección) y se crea un registro nuevo para el servicio; si es cliente nuevo, se llena el formulario como antes.',
    ],
  },
  {
    version: '1.50',
    date: '2026-10-08',
    title: 'Cotizar y Facturar por separado',
    changes: [
      'Módulo del técnico: el botón "Cliente directo" ahora son dos botones aparte, "Cotizar" y "Facturar".',
      'Cada uno registra al cliente directo y abre de inmediato la nueva cotización o la nueva factura.',
    ],
  },
  {
    version: '1.49',
    date: '2026-10-08',
    title: 'Sonido y música',
    changes: [
      'Al entrar a cualquier módulo (cliente, técnico o invitado) suena un breve tono de encendido.',
      'La pantalla principal tiene música de fondo de tecnología, que empieza con el primer toque, se pausa al entrar a un módulo o al salir de la app, y se puede silenciar con el botón 🔊 de la esquina (se recuerda la elección).',
    ],
  },
  {
    version: '1.48',
    date: '2026-10-08',
    title: 'Contador de avisos en el icono de la app',
    changes: [
      'Con la app instalada (PC, celular o tableta), el icono muestra un número con los avisos pendientes: solicitudes nuevas, mensajes, cotizaciones y avisos sin leer.',
      'También se actualiza con la app cerrada cuando llega una notificación, y se limpia al leer los avisos o al cerrar sesión.',
    ],
  },
  {
    version: '1.47',
    date: '2026-10-08',
    title: 'Estado del técnico y clima',
    changes: [
      'Módulo del técnico: nueva tarjeta "Mi estado" para marcarse como disponible 🟢, ocupado 🟠 o no disponible 🔴, con un aviso corto opcional (por ejemplo, "Regreso a las 2:00 p. m.").',
      'Los clientes ven ese estado en la barra superior y en un aviso al inicio de su módulo; también se muestra en la pantalla principal antes de iniciar sesión.',
      'La pantalla principal muestra el clima actual (temperatura y estado del tiempo).',
    ],
  },
  {
    version: '1.46',
    date: '2026-10-08',
    title: 'Barra de progreso al actualizar',
    changes: [
      'Al tocar "Actualizar ahora" se muestra una barra de progreso con el porcentaje real: busca la versión nueva, limpia lo anterior, descarga los archivos y reinicia la app.',
    ],
  },
  {
    version: '1.45',
    date: '2026-10-08',
    title: 'Tarjeta digital con logo en el módulo técnico',
    changes: [
      'Nueva sección "Tarjeta digital" en el menú del técnico: la tarjeta de presentación de Tekno Soluciones ahora lleva el logo actual y un código QR real.',
      'Se puede compartir (WhatsApp u otras apps), descargar como imagen, imprimir o guardar en PDF, y copiar el texto de contacto.',
      'El QR se ajusta: a qué lleva (WhatsApp directo, enlace de la app, correo o texto propio), tamaño, color y el texto de debajo.',
    ],
  },
  {
    version: '1.44',
    date: '2026-10-08',
    title: 'Cámara WiFi en el inventario: tipo, memoria SD y grabación',
    changes: [
      'Al elegir "Cámara WiFi" aparecen tres opciones nuevas: tipo de cámara (PTZ WiFi, bullet WiFi o domo WiFi), memoria SD (sin tarjeta, 8, 16, 32, 64, 128, 256 o 512 GB) y tipo de grabación (continua o por movimiento).',
      'Estos datos se ven en la tarjeta del equipo y en su ficha de información, y se pueden buscar.',
    ],
  },
  {
    version: '1.43',
    date: '2026-10-08',
    title: 'Información de cada equipo en el inventario',
    changes: [
      'Cada equipo del inventario tiene el botón "Ver información": abre una ficha con todos sus datos (serie, ubicación, instalación, garantía, estado, observaciones), los datos del cliente, las fotos en grande y las últimas solicitudes del cliente.',
      'Las tarjetas del inventario se ven más resumidas; desde la ficha se puede modificar el equipo.',
    ],
  },
  {
    version: '1.42',
    date: '2026-10-08',
    title: 'Pantalla principal más compacta',
    changes: [
      'La pantalla de inicio se ve más compacta en celular, tableta y PC: encabezado en una fila y tarjetas más bajas (3 columnas en tableta y PC).',
      'El bloque de QR para instalar o compartir la app ahora se despliega con un botón, y WhatsApp y la versión van juntos en una sola fila.',
    ],
  },
  {
    version: '1.41',
    date: '2026-10-08',
    title: 'QR y enlace para instalar o compartir la app',
    changes: [
      'La pantalla de inicio muestra un código QR y el enlace de la app para compartirla (copiar, compartir o enviar por WhatsApp).',
      'Botón para instalar la app en PC, celular o tableta, con instrucciones para iPhone, Android y PC.',
    ],
  },
  {
    version: '1.40',
    date: '2026-10-08',
    title: 'Logo en la cotización del invitado',
    changes: ['El PDF de la cotización web (la del invitado) lleva el logo de TEKNO SOLUCIONES en el encabezado, igual que la factura.'],
  },
  {
    version: '1.39',
    date: '2026-10-08',
    title: 'Forma de pago en cotizaciones web',
    changes: [
      'El invitado indica al pedir la cotización si pagará en efectivo o por ACH.',
      'En "Cotizaciones web" el técnico ve lo que pidió el cliente y elige la cuenta ACH que se adjunta a la cotización, o marca pago en efectivo.',
      'La forma de pago y la cuenta ACH salen en el PDF y en el mensaje de WhatsApp o correo.',
    ],
  },
  {
    version: '1.38',
    date: '2026-10-08',
    title: 'Corrección: "Soy invitado" (Unauthorized)',
    changes: [
      'Corregido el error "Unauthorized" al enviar una solicitud como invitado: si el acceso de invitado de Cognito es rechazado, el envío se reintenta automáticamente con una clave de API de solo creación.',
    ],
  },
  {
    version: '1.37',
    date: '2026-10-07',
    title: 'Módulo de invitado: cotización sin registro',
    changes: [
      'Nueva tarjeta "Soy invitado" en la pantalla de inicio: el cliente cotiza instalación de Office, activación de Office, revisión de PC/Laptop, mantenimiento o actualización de componentes sin crear cuenta.',
      'El técnico recibe la solicitud (aviso push y contador en el menú ☰) en la nueva sección "Cotizaciones web", donde pone el precio de cada servicio.',
      'El invitado puede enviar la solicitud aunque el navegador tenga una sesión iniciada.',
      'Si falla el envío, el formulario muestra el detalle técnico del error.',
      'La cotización se genera en PDF y se envía por WhatsApp o correo (en celular se comparte el archivo adjunto; en PC se descarga y se abre el mensaje).',
    ],
  },
  {
    version: '1.36',
    date: '2026-10-07',
    title: 'Logo en la barra superior',
    changes: ['El logo de TEKNO SOLUCIONES aparece en la barra superior de los módulos de cliente y técnico.'],
  },
  {
    version: '1.35',
    date: '2026-10-07',
    title: 'Foto del comprobante ACH al aceptar',
    changes: ['Corregido: al aceptar una cotización con la cuenta ACH ya incluida, ahora sí aparecen los botones para elegir foto o usar la cámara. El cliente debe adjuntar la foto del comprobante para poder aceptar (el técnico sigue pudiendo registrarla sin foto).'],
  },
  {
    version: '1.34',
    date: '2026-10-07',
    title: 'Aceptar con ACH sin repetir las cuentas',
    changes: ['Si el técnico ya adjuntó una cuenta ACH a la cotización, al aceptarla y elegir ACH ya no se muestra la lista de cuentas: se usa la cuenta incluida. Si la cotización no tiene cuenta, se sigue pudiendo elegir una.'],
  },
  {
    version: '1.33',
    date: '2026-10-07',
    title: 'Cuenta ACH ya incluida en la cotización',
    changes: ['Al crear la cotización, el técnico elige la cuenta ACH en tarjetas (banco, tipo de cuenta, nombre y número). Viene seleccionada la primera para que el cliente la vea incluida al abrir la cotización; se puede cambiar o elegir "Sin cuenta".'],
  },
  {
    version: '1.32',
    date: '2026-10-07',
    title: 'Factura sin datos del negocio en texto',
    changes: ['En la factura no fiscal se quitaron las líneas de texto "TEKNO SOLUCIONES", "Soporte técnico y CCTV · Disponible 24/7" y "WhatsApp" (queda solo el logo). El logo de TEKNO SOLUCIONES aparece en el encabezado de las cotizaciones (la que hace el técnico y la que ve el cliente) y en las facturas no fiscales, también al imprimir o guardar en PDF.'],
  },
  {
    version: '1.30',
    date: '2026-10-07',
    title: 'Módulos del técnico interactivos',
    changes: [
      'Cada módulo del técnico (Historial, Inventario, Preinspección, Cuentas ACH y Versiones) abre con un encabezado animado con iconos para saltar de un módulo a otro sin volver atrás.',
      'Historial: Facturas, Cotizaciones y Pagos ACH son iconos con contadores animados; tocar una fila abre la factura, la cotización o la solicitud.',
      'Cuentas ACH: tocar una cuenta la abre para modificarla. Versiones: tocar una versión muestra u oculta sus cambios.',
      'Las tarjetas entran con animación, se levantan al pasar el puntero y reaccionan al tocarlas.',
    ],
  },
  {
    version: '1.29',
    date: '2026-10-07',
    title: 'Barra superior más limpia',
    changes: ['Se quitó la fecha y la hora de la barra superior (junto a los botones de actualizar) en los módulos de cliente y técnico. La hora y la fecha siguen en el banner de bienvenida.'],
  },
  {
    version: '1.28',
    date: '2026-10-07',
    title: 'Módulos de cliente y técnico llamativos e interactivos',
    changes: [
      'Nuevo banner de bienvenida en ambos módulos: saludo con nombre y texto que brilla, frases que se escriben solas y reloj grande con fecha (toca el reloj para cambiar entre 12 y 24 horas).',
      'La fecha y la hora de la barra superior ahora destacan: los dos puntos parpadean, los segundos saltan al cambiar y el reloj reacciona al pasar el puntero. El título también brilla.',
      'El panel del técnico usa los mismos iconos interactivos del cliente (con contadores animados que filtran la lista); las solicitudes de ambos módulos llevan el icono de su tipo, y el menú ☰ y los títulos tienen animaciones.',
    ],
  },
  {
    version: '1.27',
    date: '2026-10-07',
    title: 'Módulo del cliente más interactivo',
    changes: [
      'Nuevos accesos rápidos con iconos grandes (Nueva solicitud, Todas, En proceso, Cotizadas, Resueltas y WhatsApp): se inclinan con el puntero, brillan, rebotan y muestran contadores animados que además filtran la lista.',
      'Al crear una solicitud, el tipo de problema y la prioridad se eligen con iconos (📹 📶 🖥️ 💿 🧩 y 🟢 🟡 🟠 🔴) con animación al seleccionarlos.',
      'Cada solicitud muestra el icono de su tipo y entra con animación; la campana se sacude cuando hay avisos nuevos y el botón de WhatsApp pulsa.',
    ],
  },
  {
    version: '1.25',
    date: '2026-10-06',
    title: 'Pantalla de inicio animada e interactiva',
    changes: [
      'Nueva pantalla de inicio con fondo animado, íconos flotantes que reaccionan al movimiento del puntero, saludo según la hora y servicios que cambian solos.',
      'Las tarjetas "Soy cliente" y "Soy técnico" se inclinan con el puntero, tienen brillo y efecto de onda al tocarlas, y la pantalla se desvanece al entrar.',
      'Botón de WhatsApp para urgencias. Las animaciones se desactivan solas si el dispositivo tiene activada la opción de reducir movimiento.',
    ],
  },
  {
    version: '1.24',
    date: '2026-10-06',
    title: 'Inventario: fotos de los equipos',
    changes: [
      'Se pueden agregar fotos a cada equipo del inventario, desde la galería o con la cámara, al crearlo, al modificarlo o con el botón "Fotos" de su tarjeta.',
      'Las fotos se ven en la tarjeta del equipo (y salen al imprimir el inventario del cliente) y se pueden eliminar al modificar el equipo; al eliminar un equipo se borran sus fotos.',
    ],
  },
  {
    version: '1.23',
    date: '2026-10-06',
    title: 'Inventario: marcas según el equipo',
    changes: [
      'En el inventario, la marca ahora es una lista con las marcas que existen para el tipo de equipo elegido (cámaras, NVR/DVR, router, switch, UPS, computadoras, impresoras, discos, etc.).',
      'Si la marca no aparece se elige "Otra marca" y se escribe a mano.',
    ],
  },
  {
    version: '1.22',
    date: '2026-10-06',
    title: 'Inventario de equipos por cliente',
    changes: [
      'Nuevo módulo "Inventario" en el menú del técnico para saber qué equipos tiene cada cliente (cámaras, NVR/DVR, router, switch, computadoras, impresoras, etc.).',
      'Se agrega, modifica y elimina cada equipo con marca, modelo, serie, ubicación, fecha de instalación, garantía y estado; se busca por cliente o equipo y se imprime el inventario del cliente.',
    ],
  },
  {
    version: '1.21',
    date: '2026-10-06',
    title: 'Preinspección: opciones fijas para el NVR',
    changes: ['Al elegir NVR, los canales se seleccionan de una lista (2, 4, 8, 16 o 32) y el disco duro también (1, 2, 4, 8, 10 o 18 TB).'],
  },
  {
    version: '1.20',
    date: '2026-10-06',
    title: 'Preinspección: cámaras WiFi y almacenamiento NVR o MicroSD',
    changes: [
      'Nuevos tipos de cámara en la preinspección: PTZ WiFi, bullet WiFi y domo WiFi.',
      'El apartado NVR ahora es "Almacenamiento": se elige NVR o MicroSD y se despliegan sus características (NVR: canales, disco y ubicación; MicroSD: capacidad, cantidad, clase y modo de grabación).',
    ],
  },
  {
    version: '1.19',
    date: '2026-10-06',
    title: 'Encabezado más compacto',
    changes: [
      'El botón de menú ☰ del técnico ahora está a la derecha del encabezado y el menú se abre hacia la izquierda.',
      'Título, rol y versión van en una sola línea; el negocio, la fecha y la hora quedan juntos en una línea corta, y los botones son más pequeños.',
    ],
  },
  {
    version: '1.18',
    date: '2026-10-06',
    title: 'Menú desplegable del técnico',
    changes: [
      'Las secciones del técnico (Solicitudes, Historial, Preinspección, Cuentas ACH y Versiones) ahora se abren desde un botón de menú ☰ en el encabezado.',
    ],
  },
  {
    version: '1.17',
    date: '2026-10-06',
    title: 'Versión visible en la app',
    changes: [
      'La versión instalada se muestra en la pantalla principal, en la de inicio de sesión y en el encabezado de los módulos de cliente y técnico.',
      'Se actualiza sola con cada actualización de la app; al terminar de actualizar, el mensaje indica la versión nueva.',
    ],
  },
  {
    version: '1.16',
    date: '2026-10-06',
    title: 'Menú del técnico ordenado',
    changes: [
      'Las secciones del técnico (Solicitudes, Historial, Preinspección, Cuentas ACH y Versiones) ahora están en una barra de pestañas con la sección activa resaltada.',
      'El encabezado queda solo con avisos, instalar, actualizar, cambiar tipo y salir.',
    ],
  },
  {
    version: '1.15',
    date: '2026-10-06',
    title: 'Administrar cuentas ACH',
    changes: [
      'Nueva opción "Cuentas ACH" en el módulo técnico para agregar, modificar o quitar las cuentas bancarias.',
      'Los cambios se reflejan al instante para el técnico (al cotizar) y para el cliente (al pagar por ACH).',
    ],
  },
  {
    version: '1.14',
    date: '2026-10-06',
    title: 'Cuenta ACH desde el módulo técnico',
    changes: [
      'Al crear una cotización el técnico puede elegir la cuenta bancaria y se adjunta automáticamente (pantalla, PDF, WhatsApp y correo).',
      'El técnico puede registrar el pago por ACH sin foto del comprobante (opcional).',
    ],
  },
  {
    version: '1.13',
    date: '2026-10-06',
    title: 'Elegir la cuenta ACH',
    changes: [
      'Al pagar por ACH el cliente elige una de las cuentas bancarias.',
      'La cuenta elegida se adjunta a la cotización (pantalla, PDF y mensaje de WhatsApp o correo).',
    ],
  },
  {
    version: '1.12',
    date: '2026-10-06',
    title: 'Cuentas bancarias para pagos ACH',
    changes: ['Al elegir pago por ACH se muestran las cuentas de Global Bank, Credicorp Bank y Caja de Ahorros, con botón para copiar el número.'],
  },
  {
    version: '1.11',
    date: '2026-10-06',
    title: 'Impresión completa de la preinspección',
    changes: ['Al imprimir o guardar en PDF, la preinspección sale completa (todas las secciones, observaciones y firmas), en varias páginas si hace falta.'],
  },
  {
    version: '1.10',
    date: '2026-10-06',
    title: 'Preinspección de cámaras',
    changes: [
      'Nuevo formulario de preinspección para instalación de cámaras en el módulo técnico: cámaras, NVR, red y energía, materiales, condiciones del sitio y firmas.',
      'Se guarda en la base de datos, se puede editar, eliminar e imprimir / guardar en PDF, y vincular con una solicitud.',
    ],
  },
  {
    version: '1.9',
    date: '2026-10-05',
    title: 'Histórico de actualizaciones',
    changes: ['Nueva opción "Versiones" en el módulo técnico para ver el histórico de actualizaciones de la app.'],
  },
  {
    version: '1.8',
    date: '2026-10-05',
    title: 'Actualización obligatoria',
    changes: [
      'Aviso push cuando hay una nueva versión de la app.',
      'La actualización es obligatoria: la pantalla se bloquea hasta instalarla.',
    ],
  },
  {
    version: '1.7',
    date: '2026-10-05',
    title: 'Cotizaciones y facturas propias del técnico',
    changes: [
      'El técnico puede cotizar y facturar por su cuenta (cliente directo).',
      'El campo "Servicio" ofrece los tipos de problema con su subcategoría.',
    ],
  },
  {
    version: '1.6',
    date: '2026-10-05',
    title: 'Notificaciones push y recordatorios',
    changes: [
      'Notificaciones push en segundo plano al instalar la app en celular o PC.',
      'Recordatorio cuando una cotización lleva más de 13 días sin aprobarse.',
    ],
  },
  {
    version: '1.5',
    date: '2026-10-05',
    title: 'Historial del técnico y pago de cotizaciones',
    changes: [
      'Historial de facturas, cotizaciones aceptadas/rechazadas y pagos ACH con foto del comprobante.',
      'El cliente elige efectivo o ACH al aceptar la cotización (ACH exige foto del comprobante).',
    ],
  },
  {
    version: '1.4',
    date: '2026-10-05',
    title: 'Actualizar y mensaje de progreso',
    changes: [
      'Botón Actualizar para refrescar la información y notificaciones centradas.',
      'Mensaje visible mientras se actualiza la información.',
    ],
  },
  {
    version: '1.3',
    date: '2026-10-05',
    title: 'Factura no fiscal y fotos',
    changes: [
      'Factura no fiscal para imprimir (papel 58 mm) o enviar al cliente.',
      'Fotos del cliente al reportar y fotos de antes/después del técnico.',
    ],
  },
  {
    version: '1.2',
    date: '2026-10-05',
    title: 'Firma y notificaciones de cotización',
    changes: [
      'Firma del cliente al terminar la atención.',
      'Aviso al cliente cuando el técnico crea una cotización.',
    ],
  },
  {
    version: '1.1',
    date: '2026-10-05',
    title: 'Subcategorías y eliminar solicitudes',
    changes: [
      'Subcategoría según el tipo de problema elegido.',
      'El técnico puede eliminar solicitudes de clientes.',
    ],
  },
];

// Versión que muestra la app. Sale de la entrada más reciente del histórico, por eso cambia sola con cada actualización.
export const APP_VERSION = CHANGELOG[0]?.version ?? '';
