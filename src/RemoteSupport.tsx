import { useState } from 'react';
import { ANYDESK, BUSINESS, REMOTE_SUBCATEGORY } from './config';
import { client, type Me } from './data';
import { normalizeAnydeskId } from './remote';

type Os = 'windows' | 'mac' | 'other';

// Sistema del equipo donde se abre la app, para resaltar la descarga que le corresponde.
const detectOs = (): Os => {
  const ua = navigator.userAgent;
  if (/iPhone|iPad|Android/i.test(ua)) return 'other';
  if (/Mac/i.test(ua)) return 'mac';
  if (/Win/i.test(ua)) return 'windows';
  return 'other';
};

const WHEN = ['Lo antes posible', 'Hoy en la tarde', 'Mañana en la mañana', 'Mañana en la tarde'];

// Módulo del cliente: pide soporte remoto (envía sus datos de contacto) y descarga AnyDesk para Windows o Mac.
// La solicitud se guarda como una solicitud normal, así el técnico la ve en su panel y recibe el aviso.
export default function RemoteSupport({
  me,
  onDone,
  onSent,
}: {
  me: Me;
  onDone: () => void;
  onSent: () => void;
}) {
  const os = detectOs();
  const [form, setForm] = useState({
    clientName: me.name,
    clientPhone: '',
    anydeskId: '',
    pcType: os === 'mac' ? 'Mac' : 'Windows',
    when: WHEN[0],
    description: '',
  });
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const set = (k: keyof typeof form, v: string) => setForm((f) => ({ ...f, [k]: v }));

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setError('');
    try {
      const raw = form.anydeskId.trim();
      const id = raw ? normalizeAnydeskId(raw) : null;
      if (raw && !id) {
        setError('El ID de AnyDesk no es válido: son 9 o 10 números (o usuario@ad). También puedes dejarlo vacío.');
        setSaving(false);
        return;
      }
      const description = [
        form.description.trim(),
        '',
        `Equipo: ${form.pcType}`,
        `Disponible: ${form.when}`,
        id ? `ID de AnyDesk: ${id}` : 'ID de AnyDesk: aún no lo envía (el cliente lo dará al contactarlo)',
      ].join('\n');
      const { data: created, errors } = await client.models.Ticket.create({
        clientName: form.clientName.trim(),
        clientEmail: me.email,
        clientPhone: form.clientPhone.trim(),
        category: 'SOFTWARE',
        subcategory: REMOTE_SUBCATEGORY,
        priority: 'MEDIA',
        status: 'NUEVO',
        title: `Soporte remoto · ${form.clientName.trim()}`,
        description,
      });
      if (errors?.length) throw new Error(errors[0].message);
      if (id && created?.owner) {
        // El ID queda como dato propio: el técnico lo ve en la solicitud y en "Acceso remoto" con botón para conectarse.
        await client.models.RemoteAccess.create({
          ticketId: created.id,
          ticketOwner: created.owner,
          clientName: form.clientName.trim(),
          clientPhone: form.clientPhone.trim() || undefined,
          remoteId: id,
          state: 'COMPARTIDO',
        }).catch((e: unknown) => console.warn('No se pudo guardar el ID remoto', e));
      }
      onSent();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo enviar la solicitud.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <>
      <div className="card">
        <h2 style={{ marginTop: 0 }}>🖥️ Soporte remoto</h2>
        <p className="muted" style={{ marginTop: 0 }}>
          Nuestro técnico se conecta a tu computadora a distancia para resolver el problema sin que tengas que
          trasladarte. Sigue estos pasos:
        </p>
        <ol className="rs-steps">
          <li>Descarga AnyDesk para tu computadora (abajo).</li>
          <li>Ábrelo: no necesita instalación. Verás un número de 9 dígitos (tu ID de AnyDesk).</li>
          <li>Llena el formulario con tus datos y, si quieres, tu ID. Te contactaremos para conectarnos.</li>
        </ol>
        <div className="rs-dl">
          <a className={os === 'windows' ? 'rec' : ''} href={ANYDESK.windows} target="_blank" rel="noopener noreferrer">
            <span style={{ fontSize: 26 }} aria-hidden="true">🪟</span>
            <span>
              Descargar para Windows
              <small>AnyDesk.exe{os === 'windows' ? ' · recomendado para tu equipo' : ''}</small>
            </span>
          </a>
          <a className={os === 'mac' ? 'rec' : ''} href={ANYDESK.mac} target="_blank" rel="noopener noreferrer">
            <span style={{ fontSize: 26 }} aria-hidden="true">🍎</span>
            <span>
              Descargar para Mac
              <small>AnyDesk.dmg{os === 'mac' ? ' · recomendado para tu equipo' : ''}</small>
            </span>
          </a>
        </div>
        <p className="muted" style={{ margin: '8px 0 0' }}>
          ¿Otro sistema (Linux, celular)? <a href={ANYDESK.site} target="_blank" rel="noopener noreferrer">Ver todas las descargas</a>.
          Descarga siempre desde el enlace oficial y nunca des tu ID a personas que no sean de {BUSINESS.name}.
        </p>
      </div>

      <form className="card" onSubmit={submit}>
        <h2 style={{ marginTop: 0 }}>Solicitar soporte remoto</h2>
        <div className="grid">
          <div>
            <label>Nombre</label>
            <input required value={form.clientName} onChange={(e) => set('clientName', e.target.value)} />
          </div>
          <div>
            <label>Teléfono / WhatsApp</label>
            <input
              required
              type="tel"
              inputMode="tel"
              placeholder="Para contactarte"
              value={form.clientPhone}
              onChange={(e) => set('clientPhone', e.target.value)}
            />
          </div>
          <div>
            <label>Correo</label>
            <input value={me.email} readOnly />
          </div>
          <div>
            <label>Tu equipo</label>
            <select value={form.pcType} onChange={(e) => set('pcType', e.target.value)}>
              <option>Windows</option>
              <option>Mac</option>
              <option>Otro</option>
            </select>
          </div>
          <div>
            <label>ID de AnyDesk (opcional)</label>
            <input
              inputMode="numeric"
              placeholder="Ej. 123 456 789"
              value={form.anydeskId}
              onChange={(e) => set('anydeskId', e.target.value)}
            />
          </div>
          <div>
            <label>¿Cuándo te conviene?</label>
            <select value={form.when} onChange={(e) => set('when', e.target.value)}>
              {WHEN.map((w) => (
                <option key={w}>{w}</option>
              ))}
            </select>
          </div>
        </div>
        <div style={{ marginTop: 10 }}>
          <label>¿Con qué necesitas ayuda?</label>
          <textarea
            required
            placeholder="Cuéntanos brevemente el problema de tu computadora"
            value={form.description}
            onChange={(e) => set('description', e.target.value)}
          />
        </div>
        {error && <p style={{ color: 'var(--bad)' }}>{error}</p>}
        <div className="row" style={{ marginTop: 12 }}>
          <button disabled={saving}>{saving ? 'Enviando…' : 'Enviar solicitud'}</button>
          <button type="button" className="ghost" onClick={onDone}>
            Cancelar
          </button>
        </div>
      </form>
    </>
  );
}
