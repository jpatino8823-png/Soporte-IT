import { useTechProfile } from './techProfile';
import { useEffect, useMemo, useState } from 'react';
import SignatureField from './SignatureField';
import WorkOrderView from './WorkOrderView';
import { buildApproved, listAll, type ApprovedQuote } from './approvedQuotes';
import { fmtDate, money } from './config';
import { client, parseItems, type Me, type Quote, type QuoteResponse, type Ticket, type WorkOrder } from './data';
import {
  RESULT_LABEL,
  STATE_LABEL,
  WORK_ORDER_TYPES,
  KIND_INFO,
  type WoKind,
  fmtDay,
  nextOrderNumber,
  orderState,
  parseDetails,
  parseMaterials,
  parseQuoted,
  parseTasks,
  suggestType,
  typeById,
  type WoMaterial,
  type WoTask,
  type WoType,
} from './workOrderTypes';

const pad = (n: number) => String(n).padStart(2, '0');
const today = () => {
  const d = new Date();
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
};
const nowTime = () => {
  const d = new Date();
  return `${pad(d.getHours())}:${pad(d.getMinutes())}`;
};
const numOrNull = (s: string) => (s.trim() === '' || Number.isNaN(Number(s)) ? null : Math.round(Number(s)));

// Lo que no se edita en el formulario: de qué cotización aprobada sale la orden y a qué solicitud pertenece.
type Base = {
  quoteId: string;
  quoteNumber: string;
  quotedItems: WoMaterial[]; // servicios aprobados (copia, sin precios)
  ticketId: string;
  ticketOwner: string; // vacío = cliente directo (sin cuenta): se entrega por PDF / WhatsApp / correo
};

type Form = {
  clientName: string;
  clientPhone: string;
  clientEmail: string;
  address: string;
  serviceDate: string;
  arrivalTime: string;
  departureTime: string;
  technicianName: string;
  equipment: string;
  problem: string;
  diagnosis: string;
  tasks: WoTask[];
  details: Record<string, string>;
  materials: WoMaterial[];
  result: '' | 'COMPLETADO' | 'PARCIAL' | 'PENDIENTE';
  recommendations: string;
  warrantyDays: string;
  techSignature: string;
  clientSignature: string;
  clientSigner: string;
};

// Datos de partida al crear la orden desde una cotización aprobada.
type Seed = { clientName: string; clientPhone: string; clientEmail: string; address: string; problem: string };

const baseFromQuote = (a: ApprovedQuote): { base: Base; seed: Seed } => {
  const t = a.ticket as Ticket;
  return {
    base: {
      quoteId: a.quote.id,
      quoteNumber: a.quote.number,
      quotedItems: parseItems(a.quote.items)
        .filter((i) => (i.description ?? '').trim())
        .map((i) => ({ description: i.description.trim(), qty: String(i.qty ?? '') })),
      ticketId: a.quote.ticketId,
      // Un cliente directo no tiene cuenta en la app: su orden se entrega por PDF / WhatsApp / correo.
      ticketOwner: t.walkIn ? '' : (a.quote.ticketOwner ?? t.owner ?? ''),
    },
    seed: {
      clientName: t.clientName ?? '',
      clientPhone: t.clientPhone ?? '',
      clientEmail: t.clientEmail ?? '',
      address: t.address ?? '',
      problem: t.description ?? '',
    },
  };
};

const baseFromOrder = (o: WorkOrder): Base => ({
  quoteId: o.quoteId ?? '',
  quoteNumber: o.quoteNumber ?? '',
  quotedItems: parseQuoted(o.quotedItems),
  ticketId: o.ticketId ?? '',
  ticketOwner: o.ticketOwner ?? '',
});

const quotedLabel = (m: WoMaterial) => (m.qty && m.qty !== '1' ? `${m.description} (x${m.qty})` : m.description);

const toForm = (type: WoType, o: WorkOrder | null, techName: string, base: Base, seed: Seed | null): Form => {
  if (!o) {
    // Los servicios aprobados en la cotización van primero como trabajos por marcar; después, las tareas propias del tipo.
    const quoted: WoTask[] = base.quotedItems.map((m) => ({ label: quotedLabel(m), done: false, quoted: true }));
    const own: WoTask[] = type.tasks
      .filter((label) => !quoted.some((q) => q.label.toLowerCase() === label.toLowerCase()))
      .map((label) => ({ label, done: false }));
    return {
      clientName: seed?.clientName ?? '',
      clientPhone: seed?.clientPhone ?? '',
      clientEmail: seed?.clientEmail ?? '',
      address: seed?.address ?? '',
      serviceDate: today(),
      arrivalTime: '',
      departureTime: '',
      technicianName: techName,
      equipment: '',
      problem: seed?.problem ?? '',
      diagnosis: '',
      tasks: [...quoted, ...own],
      details: {},
      materials: [],
      result: '',
      recommendations: '',
      warrantyDays: type.warrantyDays ? String(type.warrantyDays) : '',
      techSignature: '',
      clientSignature: '',
      clientSigner: '',
    };
  }
  const saved = parseTasks(o.tasks);
  // Tareas del catálogo (por si se agregaron nuevas) + las que ya tenía la orden, conservando lo marcado.
  const known = new Set(saved.map((t) => t.label));
  return {
    clientName: o.clientName,
    clientPhone: o.clientPhone ?? '',
    clientEmail: o.clientEmail ?? '',
    address: o.address ?? '',
    serviceDate: o.serviceDate ?? today(),
    arrivalTime: o.arrivalTime ?? '',
    departureTime: o.departureTime ?? '',
    technicianName: o.technicianName ?? techName,
    equipment: o.equipment ?? '',
    problem: o.problem ?? '',
    diagnosis: o.diagnosis ?? '',
    tasks: [...saved, ...type.tasks.filter((l) => !known.has(l)).map((label) => ({ label, done: false }))],
    details: parseDetails(o.details),
    materials: parseMaterials(o.materials),
    result: (o.result ?? '') as Form['result'],
    recommendations: o.recommendations ?? '',
    warrantyDays: o.warrantyDays ? String(o.warrantyDays) : '',
    techSignature: o.techSignature ?? '',
    clientSignature: o.clientSignature ?? '',
    clientSigner: o.clientSigner ?? '',
  };
};

// Paso 1: elegir la cotización aprobada de la que sale la orden.
function QuotePicker({
  tickets,
  orders,
  onPick,
  onCancel,
}: {
  tickets: Ticket[];
  orders: WorkOrder[];
  onPick: (a: ApprovedQuote) => void;
  onCancel: () => void;
}) {
  const [approved, setApproved] = useState<ApprovedQuote[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [find, setFind] = useState('');

  useEffect(() => {
    let alive = true;
    (async () => {
      try {
        const [quotes, responses] = await Promise.all([
          listAll<Quote>((t) => client.models.Quote.list({ limit: 1000, nextToken: t })),
          listAll<QuoteResponse>((t) => client.models.QuoteResponse.list({ limit: 1000, nextToken: t })),
        ]);
        if (alive) setApproved(buildApproved(quotes, responses, [], tickets).filter((a) => a.ticket));
      } catch (e) {
        console.error(e);
        if (alive) setError('No se pudieron cargar las cotizaciones aprobadas. Revisa tu conexión e inténtalo de nuevo.');
      } finally {
        if (alive) setLoading(false);
      }
    })();
    return () => {
      alive = false;
    };
  }, [tickets]);

  const counts = useMemo(() => {
    const m = new Map<string, number>();
    for (const o of orders) if (o.quoteId) m.set(o.quoteId, (m.get(o.quoteId) ?? 0) + 1);
    return m;
  }, [orders]);

  const q = find.trim().toLowerCase();
  const shown = q
    ? approved.filter((a) => `${a.quote.number} ${a.ticket?.clientName ?? ''} ${a.ticket?.clientPhone ?? ''}`.toLowerCase().includes(q))
    : approved;

  return (
    <div>
      <button className="ghost" onClick={onCancel} style={{ marginBottom: 12 }}>
        ← Volver
      </button>
      <div className="card">
        <h2 style={{ marginTop: 0 }}>Nueva orden de trabajo</h2>
        <p className="muted" style={{ marginTop: 0 }}>
          Paso 1 de 2 · Elige la <strong>cotización aprobada</strong> por el cliente. De ahí salen sus datos y los servicios por realizar.
        </p>
        {approved.length > 5 && (
          <input placeholder="Buscar por cliente, teléfono o número de cotización…" value={find} onChange={(e) => setFind(e.target.value)} />
        )}
        {loading && <p className="muted">Cargando cotizaciones aprobadas…</p>}
        {error && <p style={{ color: 'var(--bad)' }}>{error}</p>}
        {!loading && !error && !approved.length && (
          <p className="muted">Todavía no hay cotizaciones aprobadas. Cuando un cliente acepte una cotización, aparecerá aquí.</p>
        )}
        {!loading && !!approved.length && !shown.length && <p className="muted">Ninguna cotización coincide con la búsqueda.</p>}
        <div className="wo-quotes">
          {shown.map((a) => {
            const its = parseItems(a.quote.items);
            const n = counts.get(a.quote.id) ?? 0;
            return (
              <button type="button" key={a.quote.id} className="wo-quote-row" onClick={() => onPick(a)}>
                <span>
                  <strong>{a.quote.number}</strong> · {a.ticket?.clientName}
                  <small className="muted">
                    {its
                      .slice(0, 2)
                      .map((i) => i.description)
                      .join(', ')}
                    {its.length > 2 ? ` +${its.length - 2} más` : ''}
                  </small>
                  <small className="muted">
                    {fmtDate(a.quote.createdAt)} · {money(Number(a.quote.total) || 0)}
                  </small>
                </span>
                {n > 0 && <span className="pill RESUELTO">{n === 1 ? '1 orden' : `${n} órdenes`}</span>}
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}

// Paso 2: elegir si es una instalación nueva o una revisión, y luego el formulario que corresponde.
// De eso depende la lista de tareas y los datos que se piden.
function TypePicker({
  quote,
  suggested,
  onPick,
  onBack,
}: {
  quote: ApprovedQuote;
  suggested: string;
  onPick: (id: string, kind: WoKind) => void;
  onBack: () => void;
}) {
  const [kind, setKind] = useState<WoKind | null>(null);
  const suggestedKind = typeById(suggested)?.kinds[0];
  const types = kind
    ? WORK_ORDER_TYPES.filter((t) => t.kinds.includes(kind)).sort((a, b) => (a.id === suggested ? -1 : b.id === suggested ? 1 : 0))
    : [];
  return (
    <div>
      <button className="ghost" onClick={kind ? () => setKind(null) : onBack} style={{ marginBottom: 12 }}>
        {kind ? '← Cambiar instalación / revisión' : '← Cambiar cotización'}
      </button>
      <div className="card">
        <h2 style={{ marginTop: 0 }}>Nueva orden de trabajo</h2>
        <p className="muted" style={{ marginTop: 0 }}>
          Paso 2 de 2 · Cotización <strong>{quote.quote.number}</strong> de {quote.ticket?.clientName}.{' '}
          {kind ? 'Elige el formulario del trabajo: trae las tareas y los datos que corresponden.' : '¿Qué trabajo se va a hacer?'}
        </p>
        {!kind ? (
          <div className="wo-types">
            {(Object.keys(KIND_INFO) as WoKind[]).map((k) => (
              <button type="button" key={k} className="wo-type" onClick={() => setKind(k)}>
                <span className="wo-type-icon" aria-hidden="true">
                  {KIND_INFO[k].icon}
                </span>
                <span>
                  <strong>{KIND_INFO[k].label}</strong>
                  <small>{KIND_INFO[k].hint}</small>
                  {k === suggestedKind && <small className="wo-suggested">✓ Sugerido según lo cotizado</small>}
                </span>
              </button>
            ))}
          </div>
        ) : (
          <>
            <p style={{ margin: '0 0 8px' }}>
              <strong>
                {KIND_INFO[kind].icon} {KIND_INFO[kind].label}
              </strong>
            </p>
            <div className="wo-types">
              {types.map((t) => (
                <button type="button" key={t.id} className="wo-type" onClick={() => onPick(t.id, kind)}>
                  <span className="wo-type-icon" aria-hidden="true">
                    {t.icon}
                  </span>
                  <span>
                    <strong>{t.label}</strong>
                    <small>{t.hint}</small>
                    {t.id === suggested && <small className="wo-suggested">✓ Sugerido según lo cotizado</small>}
                  </span>
                </button>
              ))}
            </div>
          </>
        )}
      </div>
    </div>
  );
}

function WoForm({
  type,
  kind: kindProp,
  initial,
  base,
  seed,
  techName,
  onCancel,
  onSaved,
}: {
  type: WoType;
  kind?: WoKind | null; // instalación nueva o revisión (al crear); al editar se toma de la orden
  initial: WorkOrder | null;
  base: Base;
  seed: Seed | null;
  techName: string;
  onCancel: () => void;
  onSaved: (order: WorkOrder, isNew: boolean) => void;
}) {
  const [f, setF] = useState<Form>(() => toForm(type, initial, techName, base, seed));
  // Instalación nueva: no lleva "Equipo atendido", "Problema reportado" ni "Diagnóstico" (eso es solo de las revisiones).
  // Las órdenes guardadas antes de esta opción: si tienen alguno de esos datos son revisión; si no, la del tipo (o revisión si sirve para las dos).
  const kind: WoKind =
    (initial ? (parseDetails(initial.details)._kind as WoKind | undefined) : kindProp) ??
    (initial && (initial.equipment || initial.problem || initial.diagnosis) ? 'REVISION' : type.kinds.length === 1 ? type.kinds[0] : initial ? 'REVISION' : 'INSTALACION');
  const isInstall = kind === 'INSTALACION';
  const [newTask, setNewTask] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const set = <K extends keyof Form>(k: K, v: Form[K]) => setF((prev) => ({ ...prev, [k]: v }));

  const setTask = (i: number, done: boolean) =>
    setF((prev) => ({ ...prev, tasks: prev.tasks.map((t, j) => (j === i ? { ...t, done } : t)) }));
  const allDone = f.tasks.length > 0 && f.tasks.every((t) => t.done);
  const addTask = () => {
    const label = newTask.trim();
    if (!label) return;
    setF((prev) => ({ ...prev, tasks: [...prev.tasks, { label, done: true }] }));
    setNewTask('');
  };
  const setMaterial = (i: number, patch: Partial<WoMaterial>) =>
    setF((prev) => ({ ...prev, materials: prev.materials.map((m, j) => (j === i ? { ...m, ...patch } : m)) }));
  const setDetail = (key: string, value: string) => setF((prev) => ({ ...prev, details: { ...prev.details, [key]: value } }));

  const save = async () => {
    if (!f.clientName.trim()) {
      setError('Escribe el nombre del cliente.');
      return;
    }
    if (!f.tasks.some((t) => t.done) && (isInstall || !f.diagnosis.trim())) {
      setError(isInstall ? 'Marca al menos un trabajo realizado.' : 'Marca al menos un trabajo realizado o describe el trabajo en "Diagnóstico / trabajo realizado".');
      return;
    }
    setSaving(true);
    setError('');
    const details: Record<string, string> = Object.fromEntries(
      type.fields.map((fl): [string, string] => [fl.key, (f.details[fl.key] ?? '').trim()]).filter(([, v]) => v !== ''),
    );
    details._kind = kind; // se guarda para saber qué formulario se usó al volver a editarla
    const payload = {
      quoteId: base.quoteId || null,
      quoteNumber: base.quoteNumber || null,
      quotedItems: JSON.stringify(base.quotedItems),
      ticketId: base.ticketId || null,
      ticketOwner: base.ticketOwner || null,
      clientName: f.clientName.trim(),
      clientPhone: f.clientPhone.trim(),
      clientEmail: f.clientEmail.trim(),
      address: f.address.trim(),
      serviceType: type.id,
      serviceLabel: initial?.serviceLabel ?? type.label,
      serviceDate: f.serviceDate,
      arrivalTime: f.arrivalTime,
      departureTime: f.departureTime,
      technicianName: f.technicianName.trim(),
      equipment: isInstall ? '' : f.equipment.trim(),
      problem: isInstall ? '' : f.problem.trim(),
      diagnosis: isInstall ? '' : f.diagnosis.trim(),
      tasks: JSON.stringify(f.tasks.filter((t) => t.label.trim())),
      details: JSON.stringify(details),
      materials: JSON.stringify(f.materials.filter((m) => m.description.trim())),
      result: f.result || null,
      recommendations: f.recommendations.trim(),
      warrantyDays: numOrNull(f.warrantyDays),
      techSignature: f.techSignature,
      clientSignature: f.clientSignature,
      clientSigner: f.clientSigner.trim(),
    };
    try {
      const res = initial
        ? await client.models.WorkOrder.update({ id: initial.id, ...payload })
        : await client.models.WorkOrder.create({ number: nextOrderNumber(), ...payload });
      if (res.errors?.length) throw new Error(res.errors[0].message);
      if (!res.data) throw new Error('No se pudo guardar la orden.');
      onSaved(res.data, !initial);
    } catch (e) {
      console.error(e);
      setError(e instanceof Error ? e.message : 'No se pudo guardar la orden de trabajo.');
      setSaving(false);
    }
  };

  return (
    <div>
      <button className="ghost" onClick={onCancel} style={{ marginBottom: 12 }}>
        ← Volver
      </button>

      <div className="card">
        <h2 style={{ marginTop: 0 }}>
          {type.icon} {initial ? `Editar ${initial.number}` : 'Nueva orden de trabajo'}
        </h2>
        <p className="muted" style={{ margin: '0 0 10px' }}>
          {initial?.serviceLabel ?? type.label}
        </p>

        {base.quoteNumber && (
          <div className="wo-quote-card">
            <strong>📄 Cotización aprobada {base.quoteNumber}</strong>
            {base.quotedItems.length > 0 && (
              <ul>
                {base.quotedItems.map((m, i) => (
                  <li key={i}>
                    {m.description}
                    {m.qty && m.qty !== '1' ? ` (x${m.qty})` : ''}
                  </li>
                ))}
              </ul>
            )}
            <small className="muted">
              {base.ticketOwner
                ? '📲 El cliente podrá ver esta orden dentro de su solicitud cuando se la envíes.'
                : 'Cliente directo: entrégale la orden en PDF por WhatsApp o correo.'}
            </small>
          </div>
        )}

        <h3 className="wo-h">Cliente</h3>
        <div className="grid">
          <div>
            <label>Nombre del cliente *</label>
            <input value={f.clientName} onChange={(e) => set('clientName', e.target.value)} />
          </div>
          <div>
            <label>Teléfono / WhatsApp</label>
            <input type="tel" inputMode="tel" value={f.clientPhone} onChange={(e) => set('clientPhone', e.target.value)} />
          </div>
          <div>
            <label>Correo</label>
            <input type="email" value={f.clientEmail} onChange={(e) => set('clientEmail', e.target.value)} />
          </div>
          <div>
            <label>Dirección</label>
            <input value={f.address} onChange={(e) => set('address', e.target.value)} />
          </div>
        </div>
      </div>

      <div className="card">
        <h3 className="wo-h">Servicio</h3>
        <div className="grid">
          <div>
            <label>Fecha del servicio</label>
            <input type="date" value={f.serviceDate} onChange={(e) => set('serviceDate', e.target.value)} />
          </div>
          <div>
            <label>Técnico</label>
            <input value={f.technicianName} onChange={(e) => set('technicianName', e.target.value)} />
          </div>
          <div>
            <label>Hora de llegada</label>
            <div className="row" style={{ gap: 6 }}>
              <input type="time" value={f.arrivalTime} onChange={(e) => set('arrivalTime', e.target.value)} />
              <button type="button" className="ghost" onClick={() => set('arrivalTime', nowTime())}>
                Ahora
              </button>
            </div>
          </div>
          <div>
            <label>Hora de salida</label>
            <div className="row" style={{ gap: 6 }}>
              <input type="time" value={f.departureTime} onChange={(e) => set('departureTime', e.target.value)} />
              <button type="button" className="ghost" onClick={() => set('departureTime', nowTime())}>
                Ahora
              </button>
            </div>
          </div>
        </div>
        {!isInstall && (
          <>
        <div style={{ marginTop: 10 }}>
          <label>Equipo o sistema atendido</label>
          <input
            placeholder="Ej. Laptop HP 15, DVR de 8 canales, router del local…"
            value={f.equipment}
            onChange={(e) => set('equipment', e.target.value)}
          />
        </div>
        <div style={{ marginTop: 10 }}>
          <label>Problema reportado</label>
          <textarea value={f.problem} onChange={(e) => set('problem', e.target.value)} />
        </div>
        <div style={{ marginTop: 10 }}>
          <label>Diagnóstico / trabajo realizado</label>
          <textarea
            placeholder="Qué encontraste y qué hiciste, con tus palabras"
            value={f.diagnosis}
            onChange={(e) => set('diagnosis', e.target.value)}
          />
        </div>
          </>
        )}
      </div>

      <div className="card">
        <div className="row" style={{ justifyContent: 'space-between' }}>
          <h3 className="wo-h" style={{ margin: 0 }}>
            Trabajos realizados
          </h3>
          {f.tasks.length > 0 && (
            <button
              type="button"
              className="ghost"
              onClick={() => setF((prev) => ({ ...prev, tasks: prev.tasks.map((t) => ({ ...t, done: !allDone })) }))}
            >
              {allDone ? 'Desmarcar todo' : 'Marcar todo'}
            </button>
          )}
        </div>
        <p className="muted" style={{ margin: '4px 0 8px' }}>
          Marca lo que sí hiciste: solo eso aparece en la constancia del cliente.
        </p>
        {f.tasks.some((t) => t.quoted) && <div className="wo-sub">Servicios aprobados en la cotización</div>}
        <div className="wo-checks">
          {f.tasks.map((t, i) =>
            t.quoted ? (
              <label className="pre-check" key={`${t.label}-${i}`}>
                <input type="checkbox" checked={t.done} onChange={(e) => setTask(i, e.target.checked)} />
                {t.label}
              </label>
            ) : null,
          )}
        </div>
        {f.tasks.some((t) => t.quoted) && f.tasks.some((t) => !t.quoted) && <div className="wo-sub">Tareas del servicio</div>}
        <div className="wo-checks">
          {f.tasks.map((t, i) =>
            !t.quoted ? (
              <label className="pre-check" key={`${t.label}-${i}`}>
                <input type="checkbox" checked={t.done} onChange={(e) => setTask(i, e.target.checked)} />
                {t.label}
              </label>
            ) : null,
          )}
        </div>
        <div className="row" style={{ marginTop: 10, gap: 8 }}>
          <input
            style={{ flex: 1 }}
            placeholder="Agregar otro trabajo realizado…"
            value={newTask}
            onChange={(e) => setNewTask(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault();
                addTask();
              }
            }}
          />
          <button type="button" className="ghost" disabled={!newTask.trim()} onClick={addTask}>
            + Agregar
          </button>
        </div>
      </div>

      {type.fields.length > 0 && (
        <div className="card">
          <h3 className="wo-h">Datos del servicio</h3>
          <div className="grid">
            {type.fields.map((fl) => (
              <div key={fl.key}>
                <label>
                  {fl.label}
                  {fl.unit ? ` (${fl.unit})` : ''}
                </label>
                {fl.kind === 'select' || fl.kind === 'yesno' ? (
                  <select value={f.details[fl.key] ?? ''} onChange={(e) => setDetail(fl.key, e.target.value)}>
                    <option value="">—</option>
                    {(fl.kind === 'yesno' ? ['Sí', 'No'] : (fl.options ?? [])).map((o) => (
                      <option key={o}>{o}</option>
                    ))}
                  </select>
                ) : (
                  <input
                    type={fl.kind === 'number' ? 'number' : 'text'}
                    min={fl.kind === 'number' ? 0 : undefined}
                    inputMode={fl.kind === 'number' ? 'decimal' : undefined}
                    placeholder={fl.placeholder}
                    value={f.details[fl.key] ?? ''}
                    onChange={(e) => setDetail(fl.key, e.target.value)}
                  />
                )}
              </div>
            ))}
          </div>
        </div>
      )}

      <div className="card">
        <h3 className="wo-h">Materiales y repuestos utilizados</h3>
        {!f.materials.length && <p className="muted">Si usaste materiales o cambiaste piezas, agrégalos aquí.</p>}
        {f.materials.map((m, i) => (
          <div className="wo-mat-row" key={i}>
            <div>
              <label>Descripción</label>
              <input value={m.description} onChange={(e) => setMaterial(i, { description: e.target.value })} />
            </div>
            <div>
              <label>Cant.</label>
              <input type="number" min={0} value={m.qty} onChange={(e) => setMaterial(i, { qty: e.target.value })} />
            </div>
            <button
              type="button"
              className="ghost"
              aria-label="Quitar"
              onClick={() => setF((prev) => ({ ...prev, materials: prev.materials.filter((_, j) => j !== i) }))}
            >
              🗑️
            </button>
          </div>
        ))}
        <button
          type="button"
          className="ghost"
          onClick={() => setF((prev) => ({ ...prev, materials: [...prev.materials, { description: '', qty: '1' }] }))}
        >
          + Agregar material
        </button>
      </div>

      <div className="card">
        <h3 className="wo-h">Resultado</h3>
        <div className="grid">
          <div>
            <label>Estado del trabajo</label>
            <select value={f.result} onChange={(e) => set('result', e.target.value as Form['result'])}>
              <option value="">—</option>
              {Object.entries(RESULT_LABEL).map(([k, v]) => (
                <option key={k} value={k}>
                  {v}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label>Garantía de mano de obra (días)</label>
            <input
              type="number"
              min={0}
              placeholder="Vacío = no se indica"
              value={f.warrantyDays}
              onChange={(e) => set('warrantyDays', e.target.value)}
            />
          </div>
        </div>
        <div style={{ marginTop: 10 }}>
          <label>Recomendaciones para el cliente</label>
          <textarea value={f.recommendations} onChange={(e) => set('recommendations', e.target.value)} />
        </div>
      </div>

      <div className="card">
        <h3 className="wo-h">Firmas</h3>
        <p className="muted" style={{ marginTop: 0 }}>
          La firma del cliente es lo que convierte la orden en constancia de que recibió el trabajo.
        </p>
        <div className="grid">
          <SignatureField label="Firma del técnico" value={f.techSignature} onChange={(v) => set('techSignature', v)} />
          <SignatureField label="Firma del cliente" value={f.clientSignature} onChange={(v) => set('clientSignature', v)} />
        </div>
        <div style={{ marginTop: 10 }}>
          <label>Nombre de quien recibe el trabajo (si no es el cliente)</label>
          <input
            placeholder={f.clientName || 'Nombre'}
            value={f.clientSigner}
            onChange={(e) => set('clientSigner', e.target.value)}
          />
        </div>
      </div>

      {error && (
        <p role="alert" style={{ color: 'var(--bad)' }}>
          {error}
        </p>
      )}
      <div className="row" style={{ marginBottom: 20 }}>
        <button disabled={saving} onClick={() => void save()}>
          {saving ? 'Guardando…' : initial ? 'Guardar cambios' : 'Guardar orden'}
        </button>
        <button className="ghost" disabled={saving} onClick={onCancel}>
          Cancelar
        </button>
      </div>
    </div>
  );
}

// Módulo del técnico: órdenes de trabajo por tipo de servicio (crear, editar, firmar, imprimir / PDF y enviar al cliente).
export default function WorkOrders({ me, tickets }: { me: Me; tickets: Ticket[] }) {
  const tp = useTechProfile();
  const [items, setItems] = useState<WorkOrder[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [typeFilter, setTypeFilter] = useState('');
  // Crear: cotización aprobada (paso 1) → tipo de servicio (paso 2) → formulario.
  const [picking, setPicking] = useState<'quote' | 'type' | null>(null);
  const [chosen, setChosen] = useState<ApprovedQuote | null>(null);
  const [creatingType, setCreatingType] = useState<string | null>(null);
  const [creatingKind, setCreatingKind] = useState<WoKind | null>(null);
  const [editing, setEditing] = useState<WorkOrder | null>(null);
  const [viewing, setViewing] = useState<WorkOrder | null>(null);
  const [msg, setMsg] = useState('');
  const [error, setError] = useState('');

  useEffect(() => {
    const sub = client.models.WorkOrder.observeQuery().subscribe({
      next: ({ items: list }: { items: WorkOrder[] }) => {
        setItems([...list].sort((a, b) => (b.createdAt ?? '').localeCompare(a.createdAt ?? '')));
        setLoading(false);
      },
      error: (e: unknown) => {
        console.error(e);
        setError('No se pudieron cargar las órdenes de trabajo.');
        setLoading(false);
      },
    });
    return () => sub.unsubscribe();
  }, []);

  useEffect(() => {
    if (!msg) return;
    const t = window.setTimeout(() => setMsg(''), 4000);
    return () => window.clearTimeout(t);
  }, [msg]);

  const rows = useMemo(() => {
    const q = search.trim().toLowerCase();
    return items.filter(
      (o) =>
        (!typeFilter || o.serviceType === typeFilter) &&
        (!q || [o.number, o.quoteNumber, o.clientName, o.serviceLabel, o.equipment, o.address].join(' ').toLowerCase().includes(q)),
    );
  }, [items, search, typeFilter]);

  const remove = async (o: WorkOrder) => {
    if (!window.confirm(`¿Eliminar la orden ${o.number} de ${o.clientName}? Esta acción no se puede deshacer.`)) return;
    try {
      const { errors } = await client.models.WorkOrder.delete({ id: o.id });
      if (errors?.length) throw new Error(errors[0].message);
      setMsg('Orden eliminada.');
    } catch (e) {
      console.error(e);
      setError(e instanceof Error ? e.message : 'No se pudo eliminar.');
    }
  };

  const cancelCreate = () => {
    setPicking(null);
    setChosen(null);
    setCreatingType(null);
    setCreatingKind(null);
    setEditing(null);
  };

  if (picking === 'quote') {
    return (
      <QuotePicker
        tickets={tickets}
        orders={items}
        onCancel={cancelCreate}
        onPick={(a) => {
          setChosen(a);
          setPicking('type');
        }}
      />
    );
  }
  if (picking === 'type' && chosen) {
    return (
      <TypePicker
        quote={chosen}
        suggested={suggestType(parseItems(chosen.quote.items).map((i) => i.description ?? ''))}
        onBack={() => setPicking('quote')}
        onPick={(id, k) => {
          setCreatingType(id);
          setCreatingKind(k);
          setPicking(null);
        }}
      />
    );
  }

  const formType = editing
    ? (typeById(editing.serviceType) ?? WORK_ORDER_TYPES[WORK_ORDER_TYPES.length - 1])
    : creatingType
      ? typeById(creatingType)
      : undefined;
  if (formType && (editing || chosen)) {
    const fromQuote = !editing && chosen ? baseFromQuote(chosen) : null;
    return (
      <WoForm
        key={editing?.id ?? `new-${formType.id}`}
        type={formType}
        kind={editing ? null : creatingKind}
        initial={editing}
        base={editing ? baseFromOrder(editing) : (fromQuote as { base: Base; seed: Seed }).base}
        seed={fromQuote?.seed ?? null}
        techName={tp.name}
        onCancel={cancelCreate}
        onSaved={(order, isNew) => {
          cancelCreate();
          setMsg(isNew ? 'Orden guardada.' : 'Orden actualizada.');
          // Al guardarla se abre la vista para imprimir, descargar el PDF o enviarla al cliente.
          setViewing(order);
        }}
      />
    );
  }

  return (
    <div>
      <div className="card">
        <div className="row" style={{ justifyContent: 'space-between' }}>
          <h2 className="fx-title" style={{ margin: 0 }}>
            Órdenes de trabajo
          </h2>
          <button onClick={() => setPicking('quote')}>+ Nueva orden</button>
        </div>
        <p className="muted" style={{ margin: '6px 0 0' }}>
          La constancia para tu cliente del trabajo realizado. Se crea a partir de una cotización aprobada: elige el tipo de servicio, marca lo que hiciste y recoge la firma.
        </p>
        <div className="grid" style={{ marginTop: 12 }}>
          <input placeholder="Buscar por cliente, número o equipo…" value={search} onChange={(e) => setSearch(e.target.value)} />
          <select value={typeFilter} onChange={(e) => setTypeFilter(e.target.value)} aria-label="Filtrar por tipo de servicio">
            <option value="">Todos los servicios</option>
            {WORK_ORDER_TYPES.map((t) => (
              <option key={t.id} value={t.id}>
                {t.icon} {t.label}
              </option>
            ))}
          </select>
        </div>
        {msg && <p style={{ color: 'var(--ok)', margin: '10px 0 0' }}>✓ {msg}</p>}
        {error && <p style={{ color: 'var(--bad)', margin: '10px 0 0' }}>{error}</p>}
      </div>

      {loading && <p className="muted">Cargando…</p>}
      {!loading && !rows.length && (
        <p className="muted">{items.length ? 'No hay órdenes con ese filtro.' : 'Todavía no has creado órdenes de trabajo. Se crean a partir de una cotización aprobada.'}</p>
      )}
      {rows.map((o) => {
        const state = orderState(o);
        const t = typeById(o.serviceType);
        return (
          <div className="ticket-item" key={o.id} style={{ cursor: 'default' }}>
            <div>
              <strong>{o.number}</strong> · {o.clientName}
              <div className="muted">
                {t?.icon ?? '🧩'} {o.serviceLabel}
                {o.quoteNumber ? ` · Cotización ${o.quoteNumber}` : ''}
              </div>
              <div className="muted">
                {o.serviceDate ? fmtDay(o.serviceDate) : fmtDate(o.createdAt)}
                {o.sentAt ? ` · enviada ${fmtDate(o.sentAt)}` : ''}
              </div>
              <span className={`pill ${state === 'BORRADOR' ? '' : 'RESUELTO'}`}>{STATE_LABEL[state]}</span>
            </div>
            <div className="row">
              <button className="ghost" onClick={() => setViewing(o)}>
                Ver / PDF
              </button>
              <button className="ghost" onClick={() => setEditing(o)}>
                Editar
              </button>
              <button className="bad" onClick={() => void remove(o)}>
                Eliminar
              </button>
            </div>
          </div>
        );
      })}

      {viewing && <WorkOrderView order={viewing} canSend onClose={() => setViewing(null)} />}
    </div>
  );
}
