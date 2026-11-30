import TechProfileEditor from './TechProfileEditor';
import { markFreshLogin } from './PinLock';
import { useTechProfile } from './techProfile';
import { useEffect, useMemo, useRef, useState } from 'react';
import { fetchAuthSession, fetchUserAttributes } from './local/auth';
import { useAuthenticator } from './local/ui';
import NewTicketForm from './NewTicketForm';
import RemoteSupport from './RemoteSupport';
import NoticeBell from './NoticeBell';
import TicketDetail from './TicketDetail';
import TechHome from './TechDashboard';
import ElectronicInvoicing from './efact/ElectronicInvoicing';
import { TechSidebar, TechBottomBar, groupTabs } from './TechShell';
import Products from './Products';
import Clients from './Clients';
import ModuleHeader from './ModuleHeader';
import { pressable } from './a11y';
import History from './History';
import UpdateHistory from './UpdateHistory';
import DriveBackup from './DriveBackup';
import { startAutoBackup } from './driveBackup';
import { startAutoSync } from './sync/sync';
import Sync from './Sync';
import BankAccountsManager from './BankAccountsManager';
import PreinspectionModule from './Preinspection';
import Inventory from './Inventory';
import PcSpecs from './PcSpecs';
import BusinessCard from './BusinessCard';
import Manuals from './Manuals';
import NetTest from './NetTest';
import NetScan from './NetScan';
import Billing from './Billing';
import RemoteSessions from './RemoteSessions';
import WorkOrders from './WorkOrders';
import Income from './Income';
import ClientChat from './ClientChat';
import TechChat from './TechChat';
import { useChat } from './chat';
import { QuakeBanner } from './Quakes';
import { TechStatusBadge, TechStatusControl, useTechStatus } from './techStatus';
import { ConnectionBadge, OfflineBanner } from './ConnectionBadge';
import DeployBar from './DeployBar';
import { loadMeCache, saveMeCache, setOfflineOwner } from './offline';
import GuestQuotes, { useGuestQuoteCount } from './GuestQuotes';
import ClientHome from './ClientHome';
import ModuleBanner from './ModuleBanner';
import PushPrompt from './PushPrompt';
import NewDirectForm from './NewDirectForm';
import { forgetPush } from './push';
import InstallButton from './InstallButton';
import VersionTag from './VersionTag';
import { TechBell, useTechAlerts } from './techAlerts';
import { setAppBadge } from './badge';
import { BUSINESS, CATEGORY_ICON, CATEGORY_LABEL, PRIORITY_LABEL, STATUS_LABEL, fmtDate, waLink } from './config';
import { client, type Me, type Ticket } from './data';

export default function App({
  mode,
  onChangeMode,
}: {
  mode: 'CLIENTE' | 'TECNICO';
  onChangeMode: (m: 'CLIENTE' | 'TECNICO' | null) => void;
}) {
  const { signOut } = useAuthenticator((c) => [c.user]);
  const [me, setMe] = useState<Me | null>(null);
  const [techAccess, setTechAccess] = useState(false);
  const [tickets, setTickets] = useState<Ticket[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);
  const [creatingRemote, setCreatingRemote] = useState(false);
  const [creatingDirect, setCreatingDirect] = useState<'COTIZAR' | 'FACTURAR' | null>(null);
  // Al crear un cliente directo desde "Cotizar" o "Facturar", el registro se abre ya en esa acción.
  const [startWith, setStartWith] = useState<{ id: string; action: 'quote' | 'invoice' } | null>(null);
  const [showHistory, setShowHistory] = useState(false);
  const [showUpdates, setShowUpdates] = useState(false);
  const [showNet, setShowNet] = useState(false);
  const [showScan, setShowScan] = useState(false);
  const [showDrive, setShowDrive] = useState(false);
  const [showSync, setShowSync] = useState(false);
  const [showClients, setShowClients] = useState(false);
  const [showCard, setShowCard] = useState(false);
  const [showProfile, setShowProfile] = useState(false);
  const tp = useTechProfile(); // nombre y WhatsApp del técnico (los ve el cliente)
  const { status: techStatus, refresh: refreshTechStatus } = useTechStatus();
  const [showPre, setShowPre] = useState(false);
  const [showBanks, setShowBanks] = useState(false);
  const [showProducts, setShowProducts] = useState(false);
  const [showInv, setShowInv] = useState(false);
  const [showManuals, setShowManuals] = useState(false);
  const [showIncome, setShowIncome] = useState(false);
  const [showBilling, setShowBilling] = useState(false);
  const [showEfact, setShowEfact] = useState(false);
  const [showRemote, setShowRemote] = useState(false);
  const [showOrders, setShowOrders] = useState(false);
  const [showChat, setShowChat] = useState(false);
  const [showSpecs, setShowSpecs] = useState(false);
  const [showGuest, setShowGuest] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  // Barra de accesos del técnico en celular: se puede recoger al borde para ver más pantalla (se recuerda en este equipo).
  const [railOpen, setRailOpen] = useState(() => {
    try {
      return localStorage.getItem('soporte_rail') !== '0';
    } catch {
      return true;
    }
  });
  const toggleRail = () =>
    setRailOpen((v) => {
      try {
        localStorage.setItem('soporte_rail', v ? '0' : '1');
      } catch {
        /* sin almacenamiento */
      }
      return !v;
    });
  const [statusFilter, setStatusFilter] = useState('');
  const [search, setSearch] = useState('');
  const [loadError, setLoadError] = useState('');
  const [refreshKey, setRefreshKey] = useState(0);
  const [refreshing, setRefreshing] = useState(false);
  const [toast, setToast] = useState<{ text: string; kind: 'info' | 'ok' | 'bad' } | null>(null);
  const waitingRefresh = useRef(false);
  const toastTimer = useRef<number | undefined>(undefined);

  // Muestra un mensaje; los de éxito/error se ocultan solos.
  const showToast = (text: string, kind: 'info' | 'ok' | 'bad', autoHideMs?: number) => {
    window.clearTimeout(toastTimer.current);
    setToast({ text, kind });
    if (autoHideMs) toastTimer.current = window.setTimeout(() => setToast(null), autoHideMs);
  };
  const { alerts, markRead } = useTechAlerts(!!me?.isTech);
  const guestNew = useGuestQuoteCount(!!me?.isTech);

  // Contador en el icono de la app instalada (técnico: avisos sin leer + cotizaciones de invitados nuevas).
  const chat = useChat(!!me, !!me?.isTech, me?.email ?? '', refreshKey);
  const techUnread = alerts.filter((a) => !a.read).length + (typeof guestNew === 'number' ? guestNew : 0) + chat.unreadTotal;
  useEffect(() => {
    if (me?.isTech) setAppBadge(techUnread);
  }, [me?.isTech, techUnread]);

  // Respaldo automático en Google Drive (solo técnico, solo si lo conectó en «Respaldo en Drive»).
  useEffect(() => {
    if (!me?.isTech) return;
    return startAutoBackup();
  }, [me?.isTech]);

  // Sincronización con la app web de AWS (solo técnico, solo si la conectó en «Sincronizar con AWS»).
  useEffect(() => {
    if (!me?.isTech) return;
    return startAutoSync();
  }, [me?.isTech]);

  useEffect(() => {
    (async () => {
      try {
        let session: Awaited<ReturnType<typeof fetchAuthSession>> | undefined;
        try {
          session = await fetchAuthSession();
        } catch (e) {
          console.warn('No se pudo leer la sesión', e);
        }
        const cached = loadMeCache();
        // Sin internet (o sin poder renovar la sesión) se usa la identidad guardada en este dispositivo.
        if (!session?.tokens && cached) {
          setOfflineOwner(cached.email);
          setTechAccess(cached.hasTech);
          setSelectedId(null);
          setCreating(false);
          setMe({ email: cached.email, name: cached.name, isTech: cached.hasTech && mode === 'TECNICO' });
          return;
        }
        if (!session) throw new Error('No se pudo iniciar la sesión.');
        const groups =
          (session.tokens?.accessToken.payload['cognito:groups'] as string[] | undefined) ?? [];
        // Si no se pueden leer los atributos, se usa el correo del token como respaldo.
        let email = String(session.tokens?.idToken?.payload.email ?? '');
        let name = '';
        try {
          const attrs = await fetchUserAttributes();
          email = attrs.email ?? email;
          name = attrs.name ?? '';
        } catch (e) {
          console.warn('No se pudieron leer los atributos del usuario', e);
          if (cached && cached.email === email) name = cached.name === email.split('@')[0] ? '' : cached.name;
        }
        const hasTech = groups.includes('Tecnicos');
        const finalName = name || email.split('@')[0] || 'Usuario';
        saveMeCache({ email, name: finalName, hasTech });
        setOfflineOwner(email);
        setTechAccess(hasTech);
        setSelectedId(null);
        setCreating(false);
        setMe({
          email,
          name: finalName,
          isTech: hasTech && mode === 'TECNICO',
        });
      } catch (e) {
        console.error(e);
        setLoadError(e instanceof Error ? e.message : 'No se pudo iniciar la sesión.');
      }
    })();
  }, [mode]);

  // Cliente: si el técnico le cambió el nombre, lo recoge al tocar Actualizar o al volver a abrir la app.
  useEffect(() => {
    if (!me || me.isTech) return;
    let alive = true;
    const sync = async () => {
      try {
        const attrs = await fetchUserAttributes();
        const n = (attrs.name ?? '').trim();
        if (!alive || !n) return;
        setMe((m) => (m && !m.isTech && m.name !== n ? { ...m, name: n } : m));
        const c = loadMeCache();
        if (c && c.name !== n) saveMeCache({ ...c, name: n });
      } catch {
        /* sin conexión: se conserva el nombre guardado */
      }
    };
    if (refreshKey > 0) void sync();
    const onVisible = () => document.visibilityState === 'visible' && void sync();
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      alive = false;
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [me?.email, me?.isTech, refreshKey]);

  useEffect(() => {
    if (!me) return;
    const sub = client.models.Ticket.observeQuery().subscribe({
      next: ({ items }) => {
        if (waitingRefresh.current) {
          waitingRefresh.current = false;
          setRefreshing(false);
          showToast('Información actualizada ✓', 'ok', 2500);
        }
        setTickets(
          [...items]
            // Un técnico que entra como cliente solo ve sus propias solicitudes
            .filter((t) => me.isTech || t.clientEmail === me.email)
            .sort((a, b) => (b.createdAt ?? '').localeCompare(a.createdAt ?? '')),
        );
      },
      error: (e: unknown) => {
        console.error(e);
        if (waitingRefresh.current) {
          waitingRefresh.current = false;
          setRefreshing(false);
          showToast('No se pudo actualizar. Intenta de nuevo.', 'bad', 4000);
        }
        const msg = (e as { errors?: { message?: string }[] })?.errors?.[0]?.message;
        setLoadError(msg ?? (e instanceof Error ? e.message : 'No se pudieron cargar las solicitudes.'));
      },
    });
    return () => sub.unsubscribe();
  }, [me, refreshKey]);

  // Al tocar una notificación push se abre la solicitud (app ya abierta: mensaje del service worker; app cerrada: ?ticket=).
  useEffect(() => {
    if (!me) return;
    const reset = () => {
      setShowChat(false);
      setShowHistory(false);
      setShowUpdates(false);
      setShowNet(false);
      setShowScan(false);
      setShowDrive(false);
      setShowSync(false);
      setShowClients(false);
      setShowCard(false);
      setShowPre(false);
      setShowBanks(false);
      setShowProducts(false);
      setShowGuest(false);
      setShowInv(false);
      setShowManuals(false);
      setShowIncome(false);
      setShowBilling(false);
      setShowRemote(false);
      setShowOrders(false);
      setShowSpecs(false);
      setCreating(false);
      setCreatingRemote(false);
      setSelectedId(null);
    };
    const open = (id: string) => {
      reset();
      setSelectedId(id);
    };
    // Mensaje del chat: se abre el chat (cliente) o la sección Chat (técnico).
    const openChat = () => {
      reset();
      setShowChat(true);
    };
    const params = new URLSearchParams(window.location.search);
    const fromUrl = params.get('ticket');
    if (fromUrl) {
      open(fromUrl);
      window.history.replaceState({}, '', window.location.pathname);
    } else if (params.get('chat')) {
      openChat();
      window.history.replaceState({}, '', window.location.pathname);
    }
    const onMsg = (ev: MessageEvent) => {
      if (ev.data?.type === 'open-ticket' && ev.data.ticketId) open(String(ev.data.ticketId));
      else if (ev.data?.type === 'open-chat') openChat();
    };
    navigator.serviceWorker?.addEventListener('message', onMsg);
    return () => navigator.serviceWorker?.removeEventListener('message', onMsg);
  }, [me]);

  // El menú del técnico se cierra con Escape.
  useEffect(() => {
    if (!menuOpen) return;
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setMenuOpen(false);
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [menuOpen]);

  // Cerrar sesión: primero se desvincula este dispositivo de los avisos de la cuenta.
  const logout = async () => {
    setAppBadge(0);
    markFreshLogin(); // el próximo inicio de sesión no pide el PIN enseguida
    try {
      await forgetPush();
    } catch (e) {
      console.warn(e);
    }
    signOut();
  };

  // Vuelve a pedir los datos al servidor: reinicia las suscripciones de solicitudes, avisos y detalle.
  const refresh = () => {
    if (refreshing) return;
    setRefreshing(true);
    setLoadError('');
    waitingRefresh.current = true;
    showToast('Actualizando información…', 'info');
    setRefreshKey((k) => k + 1);
    // Respaldo: si el servidor no responde, no dejar el mensaje colgado.
    window.setTimeout(() => {
      if (waitingRefresh.current) {
        waitingRefresh.current = false;
        setRefreshing(false);
        showToast('La actualización está tardando. Revisa tu conexión.', 'bad', 5000);
      }
    }, 15000);
  };

  const visible = useMemo(
    () =>
      tickets.filter(
        (t) =>
          (!statusFilter || t.status === statusFilter) &&
          (!search ||
            `${t.title} ${t.clientName} ${t.clientEmail}`.toLowerCase().includes(search.toLowerCase())),
      ),
    [tickets, statusFilter, search],
  );

  if (!me) {
    return (
      <main>
        {loadError ? (
          <div className="card">
            <h2 style={{ marginTop: 0 }}>No se pudo cargar la app</h2>
            <pre style={{ whiteSpace: 'pre-wrap' }}>{loadError}</pre>
            <button onClick={signOut}>Salir</button>
          </div>
        ) : (
          <p>Cargando…</p>
        )}
      </main>
    );
  }

  if (mode === 'TECNICO' && !techAccess) {
    return (
      <main>
        <div className="card" style={{ maxWidth: 520, margin: '40px auto' }}>
          <h2 style={{ marginTop: 0 }}>Esta cuenta no es de técnico</h2>
          <p>
            <strong>{me.email}</strong> no tiene permisos de técnico. Pide que la agreguen al grupo de técnicos, o
            entra como cliente.
          </p>
          <div className="row">
            <button onClick={() => onChangeMode('CLIENTE')}>Entrar como cliente</button>
            <button className="ghost" onClick={() => onChangeMode(null)}>
              Volver
            </button>
            <button className="ghost" onClick={signOut}>
              Salir
            </button>
          </div>
        </div>
      </main>
    );
  }

  // Navegación del módulo técnico: una sola sección visible a la vez.
  type Section = 'home' | 'history' | 'inv' | 'specs' | 'manuals' | 'income' | 'billing' | 'efact' | 'remote' | 'orders' | 'chat' | 'pre' | 'banks' | 'products' | 'updates' | 'drive' | 'sync' | 'net' | 'scan' | 'guest' | 'card' | 'clients' | 'profile';
  const goTo = (sec: Section) => {
    setShowHistory(sec === 'history');
    setShowInv(sec === 'inv');
    setShowManuals(sec === 'manuals');
    setShowIncome(sec === 'income');
    setShowBilling(sec === 'billing');
    setShowEfact(sec === 'efact' && !!me?.isTech); // solo el técnico entra a Comprobante auxiliar
    setShowRemote(sec === 'remote');
    setShowOrders(sec === 'orders');
    setShowChat(sec === 'chat');
    setShowSpecs(sec === 'specs');
    setShowGuest(sec === 'guest');
    setShowPre(sec === 'pre');
    setShowBanks(sec === 'banks');
    setShowProducts(sec === 'products');
    setShowUpdates(sec === 'updates');
    setShowNet(sec === 'net' && !!me?.isTech); // solo el técnico
    setShowScan(sec === 'scan' && !!me?.isTech); // solo el técnico
    setShowDrive(sec === 'drive' && !!me?.isTech); // solo el técnico
    setShowSync(sec === 'sync' && !!me?.isTech); // solo el técnico
    setShowClients(sec === 'clients' && !!me?.isTech); // solo el técnico entra a Clientes
    setShowCard(sec === 'card');
    setShowProfile(sec === 'profile');
    setSelectedId(null);
    setCreating(false);
    setCreatingRemote(false);
    setCreatingDirect(null);
    setStartWith(null);
    setMenuOpen(false);
  };
  const activeSection: Section = selectedId
    ? 'home'
    : showChat
    ? 'chat'
    : showProfile
    ? 'profile'
    : showBilling
    ? 'billing'
    : showEfact
    ? 'efact'
    : showRemote
    ? 'remote'
    : showOrders
    ? 'orders'
    : showCard
      ? 'card'
      : showGuest
      ? 'guest'
      : showInv
      ? 'inv'
      : showSpecs
      ? 'specs'
      : showManuals
      ? 'manuals'
      : showIncome
      ? 'income'
      : showPre
      ? 'pre'
      : showProducts
      ? 'products'
      : showBanks
        ? 'banks'
        : showClients
          ? 'clients'
          : showNet
          ? 'net'
          : showScan
          ? 'scan'
          : showDrive
          ? 'drive'
          : showSync
          ? 'sync'
          : showUpdates
          ? 'updates'
          : showHistory
            ? 'history'
            : 'home';
  const techTabs: { id: Section; icon: string; label: string; badge?: number }[] = [
    { id: 'home', icon: '📋', label: 'Solicitudes' },
    { id: 'chat', icon: '💬', label: 'Chat', badge: chat.unreadTotal },
    { id: 'clients', icon: '👥', label: 'Clientes' },
    { id: 'billing', icon: '📄', label: 'Facturación' },
    { id: 'efact', icon: '🏛️', label: 'Comprobante auxiliar' },
    { id: 'products', icon: '📦', label: 'Productos' },
    { id: 'orders', icon: '📝', label: 'Órdenes de trabajo' },
    { id: 'remote', icon: '🖥️', label: 'Soporte remoto' },
    { id: 'guest', icon: '🧾', label: 'Cotizaciones web', badge: guestNew },
    { id: 'history', icon: '📚', label: 'Historial' },
    { id: 'inv', icon: '🖥️', label: 'Inventario' },
    { id: 'specs', icon: '🔍', label: 'Leer equipos' },
    { id: 'manuals', icon: '📘', label: 'Manuales' },
    { id: 'income', icon: '💵', label: 'Ingresos' },
    { id: 'pre', icon: '🎥', label: 'Preinspección' },
    { id: 'banks', icon: '🏦', label: 'Cuentas ACH' },
    { id: 'profile', icon: '👤', label: 'Mi perfil' },
    { id: 'card', icon: '🪪', label: 'Tarjeta digital' },
    { id: 'net', icon: '📡', label: 'Red y velocidad' },
    { id: 'scan', icon: '🛰️', label: 'Escaneo de red' },
    { id: 'drive', icon: '☁️', label: 'Respaldo en Drive' },
    { id: 'sync', icon: '🔄', label: 'Sincronizar con AWS' },
    { id: 'updates', icon: '🆕', label: 'Versiones' },
  ];


  const MODULE_HINT: Record<Section, string> = {
    home: '',
    chat: 'Chat en línea con tus clientes: responde en tiempo real. Los mensajes nuevos también te llegan como aviso.',
    remote: 'Soporte remoto con permiso del cliente: pide autorización a quien compartió su ID de AnyDesk y conéctate cuando la conceda.',
    orders: 'Crea la orden de trabajo según el tipo de servicio: es la constancia que recibe tu cliente del trabajo realizado (con firmas, PDF y envío).',
    billing: 'Crea facturas con tus servicios y precios (o con servicios fuera de lista), administra la lista de servicios y consulta lo facturado.',
    efact: 'Comprobante auxiliar: registra tu empresa, clientes y productos con ITBMS y emite el comprobante para enviarlo en PDF por WhatsApp o correo.',
    guest: 'Solicitudes de cotización de invitados (sin registro): ponles precio y envía el PDF por WhatsApp o correo.',
    history: 'Toca un icono para ver facturas, cotizaciones o pagos ACH; toca una fila para abrirla.',
    inv: 'Equipos por cliente: toca una tarjeta para ver o modificar.',
    specs: 'Lee las características y componentes de una PC o celular y guárdalas en el inventario del cliente.',
    manuals: 'Guías rápidas para el trabajo en sitio: toca un manual para abrirlo.',
    income: 'Registra tus pagos diarios por otros trabajos (efectivo o Kuara) y lleva el conteo de lo que ingresa.',
    pre: 'Preinspecciones de cámaras: crea, edita e imprime.',
    products: 'Agrega tus productos con su precio: aparecen para tocar y agregar al cotizar y al facturar.',
    banks: 'Toca una cuenta para modificarla o agrega una nueva.',
    sync: 'Mantiene esta app y la app web de AWS Amplify con los mismos datos (sincronización en ambos sentidos).',
    drive: 'Copia de seguridad de la base de datos y las fotos en tu Google Drive: respaldo manual o automático y restauración.',
    updates: 'Toca una versión para ver u ocultar sus cambios.',
    scan: 'Escanea la red Wi‑Fi a la que está conectado el teléfono: equipos encendidos, cámaras/NVR, impresoras, puertos abiertos y cambios respecto al escaneo anterior (solo en la app de Android).',
    net: 'Ping automático a 8.8.8.8 mientras este módulo está abierto y test de velocidad de descarga y subida.',
    clients: 'Usuarios registrados en la app (clientes y técnicos): toca Editar para ponerles nombre y apellido; así lo verán en su módulo.',
    profile: 'Tu nombre y tu WhatsApp: los ven tus clientes y salen en cotizaciones, preinspecciones y órdenes de trabajo.',
    card: 'Tarjeta de presentación con el logo: compártela, descárgala o imprímela y ajusta su código QR.',
  };
  const moduleBody =
    activeSection === 'chat' ? (
      <TechChat me={me} chat={chat} />
    ) : activeSection === 'profile' ? (
      <TechProfileEditor onBack={() => goTo('home')} />
    ) : activeSection === 'remote' ? (
      <RemoteSessions me={me} tickets={tickets} onOpenTicket={setSelectedId} />
    ) : activeSection === 'orders' ? (
      <WorkOrders me={me} tickets={tickets} />
    ) : activeSection === 'billing' ? (
      <Billing me={me} tickets={tickets} onOpenTicket={setSelectedId} />
    ) : activeSection === 'efact' && !!me?.isTech ? (
      <ElectronicInvoicing tickets={tickets} />
    ) : activeSection === 'card' ? (
      <BusinessCard onBack={() => goTo('home')} />
    ) : activeSection === 'guest' ? (
      <GuestQuotes onBack={() => goTo('home')} />
    ) : activeSection === 'products' ? (
      <Products />
    ) : activeSection === 'banks' ? (
      <BankAccountsManager onBack={() => goTo('home')} />
    ) : activeSection === 'manuals' ? (
      <Manuals onBack={() => goTo('home')} />
    ) : activeSection === 'income' ? (
      <Income />
    ) : activeSection === 'specs' ? (
      <PcSpecs tickets={tickets} onBack={() => goTo('home')} />
    ) : activeSection === 'inv' ? (
      <Inventory tickets={tickets} onBack={() => goTo('home')} />
    ) : activeSection === 'pre' ? (
      <PreinspectionModule tickets={tickets} techName={tp.name} onBack={() => goTo('home')} />
    ) : activeSection === 'clients' && !!me?.isTech ? (
      <Clients tickets={tickets} />
    ) : activeSection === 'net' && !!me?.isTech ? (
      <NetTest />
    ) : activeSection === 'scan' && !!me?.isTech ? (
      <NetScan />
    ) : activeSection === 'sync' && !!me?.isTech ? (
      <Sync onBack={() => goTo('home')} />
    ) : activeSection === 'drive' && !!me?.isTech ? (
      <DriveBackup onBack={() => goTo('home')} />
    ) : activeSection === 'updates' ? (
      <UpdateHistory onBack={() => goTo('home')} />
    ) : activeSection === 'history' ? (
      <History key={refreshKey} tickets={tickets} onBack={() => goTo('home')} onOpenTicket={setSelectedId} />
    ) : null;

  const selected = tickets.find((t) => t.id === selectedId);

  const requestsBlock = (
    <>
            <div className="card">
              <div className="row" style={{ justifyContent: 'space-between' }}>
                <h2 className="fx-title" style={{ margin: 0 }}>{me.isTech ? 'Solicitudes de clientes' : 'Mis solicitudes'}</h2>
                {!me.isTech && <button onClick={() => setCreating(true)}>+ Nueva solicitud</button>}
                {me.isTech && (
                  <div className="row" style={{ gap: 8, flexWrap: 'wrap' }}>
                    <button onClick={() => setCreatingDirect('COTIZAR')}>+ Cotizar (cliente directo)</button>
                    <button onClick={() => setCreatingDirect('FACTURAR')}>+ Facturar (cliente directo)</button>
                  </div>
                )}
              </div>
              <div className="grid" style={{ marginTop: 12 }}>
                <input placeholder="Buscar…" value={search} onChange={(e) => setSearch(e.target.value)} />
                <select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)}>
                  <option value="">Todos los estados</option>
                  {Object.entries(STATUS_LABEL).map(([k, v]) => (
                    <option key={k} value={k}>
                      {v}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {!visible.length && <p className="muted">No hay solicitudes para mostrar.</p>}
            {visible.map((t, i) => (
              <div
                className="ticket-item fx-item"
                style={{ animationDelay: `${Math.min(i, 8) * 60}ms` }}
                key={t.id}
                {...pressable(() => setSelectedId(t.id))}
              >
                <span className="fx-avatar" aria-hidden="true">
                  {CATEGORY_ICON[t.category ?? 'OTRO']}
                </span>
                <div style={{ flex: 1 }}>
                  <h3>{t.title}</h3>
                  <div className="muted">
                    {t.clientName} · {CATEGORY_LABEL[t.category ?? 'OTRO']}
                    {t.subcategory ? ` › ${t.subcategory}` : ''} · {fmtDate(t.createdAt)}
                  </div>
                </div>
                <div>
                  {t.walkIn && <span className="pill">Directo</span>}
                  <span className={`pill ${t.priority}`}>{PRIORITY_LABEL[t.priority ?? 'MEDIA']}</span>
                  <span className={`pill ${t.status}`}>{STATUS_LABEL[t.status ?? 'NUEVO']}</span>
                </div>
              </div>
            ))}
    </>
  );

  return (
    <>
      <header className={`topbar no-print${me.isTech ? '' : ' client-mode'}`}>
        <div className="topbar-left tl-flex">
          <img className="topbar-logo" src={`${import.meta.env.BASE_URL}logo.svg`} alt={BUSINESS.name} />
          <div className="title-block">
            <h1>
              <span className="fx-shimmer">Soporte técnico</span>
              <span className="role-badge">{me.isTech ? 'Técnico' : 'Cliente'}</span>
              <VersionTag />
            </h1>
            <div className="sub-line">
              <small>{BUSINESS.service}</small>
            </div>
          </div>
        </div>
        <div className="topbar-center">
          {me.isTech ? (
            <TechBell
              alerts={alerts}
              onOpen={(a) => {
                markRead(a.id);
                setCreating(false);
                setSelectedId(a.ticketId);
              }}
            />
          ) : (
            <NoticeBell
              key={refreshKey}
              ticketIds={tickets.map((t) => t.id)}
              onOpen={(id) => {
                setCreating(false);
                setSelectedId(id);
              }}
            />
          )}
        </div>
        <div className="row topbar-right">
          <ConnectionBadge />
          <TechStatusBadge status={techStatus} />
          <InstallButton />
          {!me.isTech && (
            <a
              className="wa-btn"
              href={waLink(tp.whatsapp, `Hola ${tp.name}, soy ${me.name}. Necesito ayuda con soporte técnico.`)}
              target="_blank"
              rel="noopener noreferrer"
            >
              💬 WhatsApp con {tp.name}
            </a>
          )}
          <small className="user-email">{me.email}</small>
          <button className="ghost" onClick={refresh} disabled={refreshing} aria-label="Actualizar">
            <span className={refreshing ? 'spin' : ''} style={{ display: 'inline-block' }}>
              ↻
            </span>{' '}
            Actualizar
          </button>
          <button className="ghost" onClick={() => onChangeMode(null)}>
            Cambiar tipo
          </button>
          <button className="ghost" onClick={logout}>
            Salir
          </button>
        </div>
        <div className={`menu-wrap topbar-menu${me.isTech ? ' tech-menu' : ' client-menu'}`}>
          <button
            className={`menu-btn${menuOpen ? ' open' : ''}`}
            aria-label="Menú"
            aria-haspopup="true"
            aria-expanded={menuOpen}
            onClick={() => setMenuOpen(!menuOpen)}
          >
            ☰
            {me.isTech && (guestNew > 0 || chat.unreadTotal > 0) && <span className="menu-dot" aria-label="Hay avisos nuevos" />}
          </button>
          {menuOpen && (
            <>
              <div className="menu-backdrop" onClick={() => setMenuOpen(false)} />
              <nav className="menu-pop" aria-label={me.isTech ? 'Secciones del técnico' : 'Menú'}>
                {me.isTech && (
                  <div className="mp-head">
                    <strong>Módulos</strong>
                    <button type="button" aria-label="Cerrar menú" onClick={() => setMenuOpen(false)}>
                      ✕
                    </button>
                  </div>
                )}
                {me.isTech &&
                  groupTabs(techTabs).map((g) => (
                    <div className="mp-group" key={g.title}>
                      <p className="mp-title">{g.title}</p>
                      {g.tabs.map((t) => (
                        <button
                          key={t.id}
                          className={activeSection === t.id ? 'active' : ''}
                          aria-current={activeSection === t.id ? 'page' : undefined}
                          onClick={() => goTo(t.id as Section)}
                        >
                          <span className="mp-ico" aria-hidden="true">
                            {t.icon}
                          </span>
                          <span className="mp-txt">{t.label}</span>
                          {!!t.badge && <span className="mn-badge">{t.badge}</span>}
                        </button>
                      ))}
                    </div>
                  ))}
                {/* Cuenta: en celular estas opciones viven aquí para que el encabezado ocupe menos espacio */}
                <div className="menu-account">
                  <div className="menu-who">{me.email}</div>
                  {!me.isTech && (
                    <a
                      className="menu-link"
                      href={waLink(tp.whatsapp, `Hola ${tp.name}, soy ${me.name}. Necesito ayuda con soporte técnico.`)}
                      target="_blank"
                      rel="noopener noreferrer"
                      onClick={() => setMenuOpen(false)}
                    >
                      <span aria-hidden="true">💬</span> WhatsApp con {tp.name}
                    </a>
                  )}
                  <button
                    disabled={refreshing}
                    onClick={() => {
                      setMenuOpen(false);
                      refresh();
                    }}
                  >
                    <span aria-hidden="true">↻</span> Actualizar
                  </button>
                  <button
                    onClick={() => {
                      setMenuOpen(false);
                      onChangeMode(null);
                    }}
                  >
                    <span aria-hidden="true">🔁</span> Cambiar tipo
                  </button>
                  <button
                    onClick={() => {
                      setMenuOpen(false);
                      logout();
                    }}
                  >
                    <span aria-hidden="true">🚪</span> Salir
                  </button>
                </div>
              </nav>
            </>
          )}
        </div>
      </header>

      <OfflineBanner />
      {me.isTech && <DeployBar />}
      <QuakeBanner />

      <PushPrompt />

      {toast && (
        <div className={`toast ${toast.kind} no-print`} role="status" aria-live="polite">
          {toast.kind === 'info' && <span className="spin" style={{ display: 'inline-block' }}>↻</span>} {toast.text}
        </div>
      )}

      <main className={me.isTech ? `ts-main${railOpen ? '' : ' rail-off'}` : undefined}>
        {me.isTech && <TechSidebar tabs={techTabs} active={activeSection} onGo={(id) => goTo(id as Section)} />}
        <div className={me.isTech ? 'ts-body' : undefined}>
        {loadError && (
          <div className="card" style={{ borderColor: 'var(--bad)' }}>
            <strong>No se pudieron cargar los datos.</strong>
            <pre style={{ whiteSpace: 'pre-wrap', margin: '6px 0 0' }}>{loadError}</pre>
          </div>
        )}
        {selected ? (
          <TicketDetail
            key={`${selected.id}-${refreshKey}`}
            ticket={selected}
            me={me}
            startWith={startWith?.id === selected.id ? startWith.action : undefined}
            onBack={() => {
              setStartWith(null);
              setSelectedId(null);
            }}
          />
        ) : me.isTech && activeSection !== 'home' ? (
          <div className="fx-module" key={activeSection}>
            <ModuleHeader
              icon={techTabs.find((t) => t.id === activeSection)?.icon ?? '📋'}
              title={techTabs.find((t) => t.id === activeSection)?.label ?? ''}
              hint={MODULE_HINT[activeSection]}
              tabs={techTabs}
              active={activeSection}
              onGo={(id) => goTo(id as Section)}
            />
            {moduleBody}
          </div>
        ) : me.isTech && creatingDirect ? (
          <NewDirectForm
            me={me}
            tickets={tickets}
            purpose={creatingDirect}
            onCancel={() => setCreatingDirect(null)}
            onCreated={(id) => {
              setStartWith({ id, action: creatingDirect === 'FACTURAR' ? 'invoice' : 'quote' });
              setCreatingDirect(null);
              setSelectedId(id);
            }}
            onInvoiced={(id) => {
              setStartWith(null);
              setCreatingDirect(null);
              setSelectedId(id);
            }}
          />
        ) : creating ? (
          <NewTicketForm me={me} onDone={() => setCreating(false)} />
        ) : creatingRemote ? (
          <RemoteSupport
            me={me}
            onDone={() => setCreatingRemote(false)}
            onSent={() => {
              setCreatingRemote(false);
              showToast('Solicitud de soporte remoto enviada ✓ El técnico te contactará pronto.', 'ok', 5000);
            }}
          />
        ) : !me.isTech && showChat ? (
          <ClientChat me={me} chat={chat} techStatus={techStatus} onBack={() => setShowChat(false)} />
        ) : (
          <>
            <ModuleBanner name={me.isTech ? tp.name : me.name} isTech={me.isTech} />
            {!me.isTech && <TechStatusBadge status={techStatus} variant="banner" />}
            {!me.isTech && (
              <ClientHome
                tickets={tickets}
                active={statusFilter}
                onFilter={setStatusFilter}
                onNew={() => setCreating(true)}
                onRemote={() => setCreatingRemote(true)}
                onChat={() => setShowChat(true)}
                chatUnread={chat.unreadTotal}
                techName={tp.name}
                whatsappHref={waLink(tp.whatsapp, `Hola ${tp.name}, soy ${me.name}. Necesito ayuda con soporte técnico.`)}
              />
            )}
            {me.isTech ? (
              <TechHome
                tickets={tickets}
                active={statusFilter}
                onFilter={setStatusFilter}
                onOpen={setSelectedId}
                status={<TechStatusControl status={techStatus} onChanged={refreshTechStatus} />}
              >
                {requestsBlock}
              </TechHome>
            ) : (
              <>
                {requestsBlock}
              </>
            )}
          </>
        )}
        </div>
      </main>
      {me.isTech && (
        <TechBottomBar tabs={techTabs} active={activeSection} onGo={(id) => goTo(id as Section)} onMore={() => setMenuOpen(true)} collapsed={!railOpen} onToggle={toggleRail} />
      )}
    </>
  );
}
