import { useEffect, useMemo, useState } from 'react';
import { fmtDate, money } from './config';
import { client, type Invoice, type Me, type Ticket } from './data';
import { listAll } from './approvedQuotes';
import NewDirectForm from './NewDirectForm';
import { addService, removeService, updateService, useServices } from './services';

// Módulo de facturación del técnico: crear facturas (con los servicios y precios, o con servicios fuera de lista),
// administrar la lista de servicios y consultar las facturas emitidas.

type Tab = 'nueva' | 'servicios' | 'facturas';

function ServicesManager() {
  const { services, loaded } = useServices();
  const [icon, setIcon] = useState('');
  const [name, setName] = useState('');
  const [price, setPrice] = useState('');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState('');
  const [editId, setEditId] = useState<string | null>(null);
  const [eIcon, setEIcon] = useState('');
  const [eName, setEName] = useState('');
  const [ePrice, setEPrice] = useState('');

  const flash = (t: string) => {
    setMsg(t);
    window.setTimeout(() => setMsg(''), 4000);
  };

  const add = async () => {
    setBusy(true);
    try {
      await addService(name, Number(price), icon);
      setName('');
      setPrice('');
      setIcon('');
      flash('✓ Servicio agregado a la lista.');
    } catch (e) {
      flash(e instanceof Error ? e.message : 'No se pudo agregar.');
    } finally {
      setBusy(false);
    }
  };
  const save = async (id: string) => {
    setBusy(true);
    try {
      await updateService(id, { name: eName, price: Number(ePrice), icon: eIcon });
      setEditId(null);
      flash('✓ Servicio actualizado.');
    } catch (e) {
      flash(e instanceof Error ? e.message : 'No se pudo guardar.');
    } finally {
      setBusy(false);
    }
  };
  const del = async (id: string, label: string) => {
    if (!window.confirm(`¿Quitar "${label}" de la lista de servicios?\n\nLas facturas y cotizaciones ya hechas no cambian.`)) return;
    try {
      await removeService(id);
    } catch (e) {
      flash(e instanceof Error ? e.message : 'No se pudo quitar.');
    }
  };

  return (
    <div className="card">
      <h2 className="fx-title" style={{ marginTop: 0 }}>Servicios y precios</h2>
      <p className="muted" style={{ marginTop: 0 }}>
        Estos servicios aparecen como botones al facturar y al cotizar. Los del sistema se cambian en el código; los que agregues aquí los puedes editar o quitar.
      </p>

      <ul className="bl-list">
        {services.map((s) =>
          editId === s.id ? (
            <li key={s.id} className="bl-row bl-edit">
              <input className="bl-icon" value={eIcon} maxLength={4} onChange={(e) => setEIcon(e.target.value)} aria-label="Icono" />
              <input style={{ flex: '1 1 160px' }} value={eName} onChange={(e) => setEName(e.target.value)} aria-label="Nombre" />
              <input style={{ width: 100 }} type="number" min={0} step="0.01" value={ePrice} onChange={(e) => setEPrice(e.target.value)} aria-label="Precio" />
              <button disabled={busy} onClick={() => void save(s.id)}>Guardar</button>
              <button className="ghost" onClick={() => setEditId(null)}>Cancelar</button>
            </li>
          ) : (
            <li key={s.id} className="bl-row">
              <span className="bl-ico" aria-hidden="true">{s.icon}</span>
              <span className="bl-name">{s.label}</span>
              <strong>{money(s.price)}</strong>
              {s.builtin ? (
                <span className="muted bl-tag" title="Viene en el código (config.ts)">🔒 del sistema</span>
              ) : (
                <span className="bl-actions">
                  <button
                    className="ghost"
                    aria-label={`Editar ${s.label}`}
                    onClick={() => {
                      setEditId(s.id);
                      setEIcon(s.icon);
                      setEName(s.label);
                      setEPrice(String(s.price));
                    }}
                  >
                    ✏️
                  </button>
                  <button className="ghost" style={{ color: 'var(--bad)' }} aria-label={`Quitar ${s.label}`} onClick={() => void del(s.id, s.label)}>
                    🗑️
                  </button>
                </span>
              )}
            </li>
          ),
        )}
      </ul>
      {!loaded && <p className="muted">Cargando servicios…</p>}

      <h3 className="mn-h">Agregar un servicio nuevo</h3>
      <div className="row" style={{ gap: 8, flexWrap: 'wrap', alignItems: 'flex-end' }}>
        <div style={{ width: 70 }}>
          <label>Icono</label>
          <input className="bl-icon" value={icon} maxLength={4} placeholder="🛠️" onChange={(e) => setIcon(e.target.value)} />
        </div>
        <div style={{ flex: '1 1 200px' }}>
          <label>Nombre del servicio</label>
          <input value={name} placeholder="Ej.: Formateo e instalación de Windows" onChange={(e) => setName(e.target.value)} />
        </div>
        <div style={{ width: 120 }}>
          <label>Precio</label>
          <input type="number" min={0} step="0.01" value={price} placeholder="0.00" onChange={(e) => setPrice(e.target.value)} />
        </div>
        <button disabled={busy || !name.trim() || price === ''} onClick={() => void add()}>
          + Agregar
        </button>
      </div>
      {msg && <p role="status" className="muted" style={{ margin: '8px 0 0' }}>{msg}</p>}
    </div>
  );
}

function InvoiceList({ tickets, onOpenTicket }: { tickets: Ticket[]; onOpenTicket: (id: string) => void }) {
  const [rows, setRows] = useState<Invoice[]>([]);
  const [loading, setLoading] = useState(true);
  const [q, setQ] = useState('');
  const [limit, setLimit] = useState(30);

  useEffect(() => {
    let alive = true;
    (async () => {
      try {
        const all = await listAll<Invoice>((t) => client.models.Invoice.list({ limit: 1000, nextToken: t }));
        if (alive) setRows(all.sort((a, b) => (b.createdAt ?? '').localeCompare(a.createdAt ?? '')));
      } catch {
        /* sin conexión: se muestra lo guardado */
      } finally {
        if (alive) setLoading(false);
      }
    })();
    return () => {
      alive = false;
    };
  }, []);

  const names = useMemo(() => new Map(tickets.map((t) => [t.id, t.clientName])), [tickets]);
  const month = new Date().toISOString().slice(0, 7);
  const monthRows = rows.filter((r) => (r.createdAt ?? '').startsWith(month));
  const monthTotal = monthRows.reduce((s, r) => s + (Number(r.total) || 0), 0);
  const qq = q.trim().toLowerCase();
  const shown = qq ? rows.filter((r) => `${r.number} ${names.get(r.ticketId) ?? ''}`.toLowerCase().includes(qq)) : rows;

  return (
    <div className="card">
      <h2 className="fx-title" style={{ marginTop: 0 }}>Facturas emitidas</h2>
      <div className="bl-sum">
        <div><span className="muted">Este mes</span><strong>{money(monthTotal)}</strong><small className="muted">{monthRows.length} factura{monthRows.length === 1 ? '' : 's'}</small></div>
        <div><span className="muted">Total</span><strong>{rows.length}</strong><small className="muted">facturas</small></div>
      </div>
      {rows.length > 5 && <input style={{ marginTop: 8 }} placeholder="Buscar por cliente o número…" value={q} onChange={(e) => setQ(e.target.value)} />}
      {loading && <p className="muted">Cargando facturas…</p>}
      {!loading && !rows.length && <p className="muted">Todavía no hay facturas. Crea la primera en la pestaña "Nueva factura".</p>}
      <ul className="bl-list">
        {shown.slice(0, limit).map((r) => (
          <li key={r.id}>
            <button className="ghost bl-row bl-inv" onClick={() => onOpenTicket(r.ticketId)}>
              <span className="bl-name">
                <strong>{r.number}</strong> · {names.get(r.ticketId) ?? 'Cliente'}
                <small className="muted" style={{ display: 'block' }}>
                  {fmtDate(r.createdAt ?? '')}{r.paymentMethod ? ` · ${r.paymentMethod}` : ''}
                </small>
              </span>
              <strong>{money(Number(r.total) || 0)}</strong>
            </button>
          </li>
        ))}
      </ul>
      {shown.length > limit && (
        <button className="ghost" onClick={() => setLimit((l) => l + 30)}>Ver más ({shown.length - limit})</button>
      )}
    </div>
  );
}

export default function Billing({ me, tickets, onOpenTicket }: { me: Me; tickets: Ticket[]; onOpenTicket: (ticketId: string) => void }) {
  const [tab, setTab] = useState<Tab>('nueva');
  const [formKey, setFormKey] = useState(0);
  const tabs: { id: Tab; icon: string; label: string }[] = [
    { id: 'nueva', icon: '🧾', label: 'Nueva' },
    { id: 'servicios', icon: '🛠️', label: 'Servicios' },
    { id: 'facturas', icon: '📄', label: 'Facturas' },
  ];
  return (
    <div className="bl-wrap">
      <div className="bl-tabs" role="tablist" aria-label="Facturación">
        {tabs.map((t) => (
          <button key={t.id} role="tab" aria-selected={tab === t.id} className={`bl-tab${tab === t.id ? ' on' : ''}`} onClick={() => setTab(t.id)}>
            <span aria-hidden="true">{t.icon}</span>
            {t.label}
          </button>
        ))}
      </div>
      {tab === 'nueva' && (
        <NewDirectForm
          key={formKey}
          me={me}
          tickets={tickets}
          purpose="FACTURAR"
          onCancel={() => setFormKey((k) => k + 1)}
          onCreated={onOpenTicket}
          onInvoiced={onOpenTicket}
        />
      )}
      {tab === 'servicios' && <ServicesManager />}
      {tab === 'facturas' && <InvoiceList tickets={tickets} onOpenTicket={onOpenTicket} />}
    </div>
  );
}
