import { useEffect, useMemo, useState } from 'react';
import { CATEGORY_LABEL, PAYMENT_METHODS, QUOTE_PRESETS, SUBCATEGORIES, fmtDate, money } from './config';
import { client, parseItems, type Invoice, type Me, type Quote, type QuoteItem, type QuoteResponse, type Ticket } from './data';
import { buildApproved, listAll, type ApprovedQuote } from './approvedQuotes';
import InvoiceItemsEditor, { calcTotals, emptyItem } from './InvoiceItemsEditor';

// El técnico cotiza o factura a un cliente directo: puede elegir uno ya registrado o llenar los datos de uno nuevo.
export default function NewDirectForm({
  me,
  tickets,
  purpose,
  onCreated,
  onInvoiced,
  onCancel,
}: {
  me: Me;
  tickets: Ticket[];
  purpose: 'COTIZAR' | 'FACTURAR';
  onCreated: (ticketId: string) => void;
  /** Facturar: la factura ya quedó creada aquí; abre la solicitud para verla, imprimirla o enviarla. */
  onInvoiced?: (ticketId: string) => void;
  onCancel: () => void;
}) {
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');
  const [address, setAddress] = useState('');
  const [category, setCategory] = useState<NonNullable<Ticket['category']>>('CCTV');
  const [subcategory, setSubcategory] = useState(SUBCATEGORIES.CCTV[0]);
  const [description, setDescription] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [find, setFind] = useState('');
  const [picked, setPicked] = useState<string | null>(null);
  // Marca si el técnico ya tocó el tipo de problema / subcategoría (para no pisarlos automáticamente).
  const [, setCatTouched] = useState(false);

  // Facturar: conceptos con precio, forma de pago y, si se prefiere, partir de una cotización aprobada.
  const invoicing = purpose === 'FACTURAR';
  const [mode, setMode] = useState<'SERVICIOS' | 'COTIZACION'>('SERVICIOS');
  const [items, setItems] = useState<QuoteItem[]>([emptyItem()]);
  const [itbms, setItbms] = useState(true);
  const [payment, setPayment] = useState(PAYMENT_METHODS[0]);
  const [notes, setNotes] = useState('');
  const [moreInfo, setMoreInfo] = useState(false);
  const [approved, setApproved] = useState<ApprovedQuote[]>([]);
  const [loadingQ, setLoadingQ] = useState(false);
  const [qFind, setQFind] = useState('');
  const [showAllQ, setShowAllQ] = useState(false);
  const [fromQuote, setFromQuote] = useState<ApprovedQuote | null>(null);

  // Clientes del inventario (a veces un cliente tiene equipos registrados pero ninguna solicitud).
  const [inv, setInv] = useState<{ clientName: string; clientEmail?: string | null; clientPhone?: string | null; address?: string | null; createdAt?: string | null }[]>([]);
  const [showAll, setShowAll] = useState(false);
  useEffect(() => {
    let alive = true;
    (async () => {
      try {
        const rows: typeof inv = [];
        let nextToken: string | null | undefined;
        for (let i = 0; i < 5; i++) {
          const res = await client.models.Equipment.list({ limit: 1000, nextToken });
          rows.push(...(res.data ?? []));
          nextToken = res.nextToken;
          if (!nextToken) break;
        }
        if (alive) setInv(rows);
      } catch {
        /* sin inventario o sin conexión: se usan solo las solicitudes */
      }
    })();
    return () => {
      alive = false;
    };
  }, []);

  // Cotizaciones aprobadas por los clientes (solo al facturar).
  useEffect(() => {
    if (!invoicing) return;
    let alive = true;
    setLoadingQ(true);
    (async () => {
      try {
        const [quotes, responses, invoices] = await Promise.all([
          listAll<Quote>((t) => client.models.Quote.list({ limit: 1000, nextToken: t })),
          listAll<QuoteResponse>((t) => client.models.QuoteResponse.list({ limit: 1000, nextToken: t })),
          listAll<Invoice>((t) => client.models.Invoice.list({ limit: 1000, nextToken: t })),
        ]);
        if (alive) setApproved(buildApproved(quotes, responses, invoices, tickets));
      } catch {
        /* sin conexión o sin datos: se puede facturar por servicios */
      } finally {
        if (alive) setLoadingQ(false);
      }
    })();
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [invoicing]);

  // Todos los clientes ya registrados (con cuenta en la app, directos y del inventario): uno por correo o por nombre + teléfono.
  type Reg = { key: string; name: string; phone: string; email: string; address: string; n: number; kind: 'APP' | 'DIRECTO' | 'INVENTARIO'; last: string };
  const clients = useMemo(() => {
    const map = new Map<string, Reg>();
    const add = (r: { name: string; phone?: string | null; email?: string | null; address?: string | null; at?: string | null; kind: Reg['kind'] }) => {
      const name = r.name.trim();
      if (!name) return;
      const email = (r.email ?? '').trim();
      const digits = (r.phone ?? '').replace(/\D/g, '');
      const key = email ? `e:${email.toLowerCase()}` : `n:${name.toLowerCase()}|${digits}`;
      const at = r.at ?? '';
      const cur = map.get(key);
      if (!cur) {
        map.set(key, { key, name, phone: r.phone ?? '', email, address: r.address ?? '', n: r.kind === 'INVENTARIO' ? 0 : 1, kind: r.kind, last: at });
        return;
      }
      if (r.kind !== 'INVENTARIO') cur.n += 1;
      if (r.kind === 'APP') cur.kind = 'APP'; // si alguna vez usó la app, se marca como cliente con cuenta
      // Los datos de contacto se toman del registro más reciente que los tenga.
      if (at > cur.last) {
        cur.last = at;
        cur.name = name;
        cur.phone = r.phone || cur.phone;
        cur.email = email || cur.email;
        cur.address = r.address || cur.address;
      } else {
        cur.phone ||= r.phone ?? '';
        cur.email ||= email;
        cur.address ||= r.address ?? '';
      }
    };
    tickets.forEach((t) =>
      add({ name: t.clientName, phone: t.clientPhone, email: t.clientEmail, address: t.address, at: t.createdAt, kind: t.walkIn ? 'DIRECTO' : 'APP' }),
    );
    inv.forEach((e) => add({ name: e.clientName, phone: e.clientPhone, email: e.clientEmail, address: e.address, at: e.createdAt, kind: 'INVENTARIO' }));
    return Array.from(map.values()).sort((a, b) => b.last.localeCompare(a.last));
  }, [tickets, inv]);

  const sameClient = (t: Ticket | undefined) =>
    !!t && ((!!email.trim() && (t.clientEmail ?? '').toLowerCase() === email.trim().toLowerCase()) || (!!name.trim() && t.clientName.trim().toLowerCase() === name.trim().toLowerCase()));
  const approvedForClient = picked ? approved.filter((a) => sameClient(a.ticket)) : [];
  const qq = qFind.trim().toLowerCase();
  const approvedMatches = qq
    ? approved.filter((a) => `${a.quote.number} ${a.ticket?.clientName ?? ''} ${a.ticket?.clientPhone ?? ''}`.toLowerCase().includes(qq))
    : approved;
  const approvedShown = qq || showAllQ ? approvedMatches : approvedMatches.slice(0, 6);

  const chooseQuote = (a: ApprovedQuote) => {
    const its = parseItems(a.quote.items);
    setFromQuote(a);
    setItems(its.length ? its : [emptyItem()]);
    setItbms(!!a.quote.itbmsApplies);
    setPayment(a.payment);
    setNotes(`Según cotización ${a.quote.number}.`);
    setError('');
  };
  const clearQuote = () => {
    setFromQuote(null);
    setItems([emptyItem()]);
    setItbms(true);
    setPayment(PAYMENT_METHODS[0]);
    setNotes('');
  };

  const q = find.trim().toLowerCase();
  const matches = q ? clients.filter((c) => `${c.name} ${c.phone} ${c.email}`.toLowerCase().includes(q)) : clients;
  const shown = q || showAll ? matches : matches.slice(0, 6);

  const pick = (c: Reg) => {
    setName(c.name);
    setPhone(c.phone);
    setEmail(c.email);
    setAddress(c.address);
    setPicked(c.key);
    setFind('');
    setError('');
  };
  const clearPick = () => {
    setName('');
    setPhone('');
    setEmail('');
    setAddress('');
    setPicked(null);
  };

  const save = async () => {
    if (!name.trim() || !subcategory) {
      setError('Escribe el nombre del cliente y elige el servicio.');
      return;
    }
    // Asunto: la subcategoría; si es "Otro" y hay detalle, se usa el detalle.
    const title =
      subcategory === 'Otro' && description.trim()
        ? description.trim().split('\n')[0].slice(0, 80)
        : subcategory;
    setSaving(true);
    setError('');
    try {
      const { data, errors } = await client.models.Ticket.create({
        clientName: name.trim(),
        clientEmail: email.trim(),
        clientPhone: phone.trim() || undefined,
        address: address.trim() || undefined,
        category,
        subcategory,
        priority: 'MEDIA',
        status: 'EN_PROCESO',
        title: title.trim(),
        description: description.trim() || title,
        walkIn: true,
      });
      if (errors?.length || !data) throw new Error(errors?.[0]?.message ?? 'No se pudo crear el registro.');
      onCreated(data.id);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'No se pudo crear el registro.');
      setSaving(false);
    }
  };

  const numberOf = () => `FAC-${new Date().getFullYear()}-${String(Date.now()).slice(-6)}`;

  // Crea la factura aquí mismo: con los servicios elegidos (y un registro nuevo del cliente) o a partir de una cotización aprobada.
  const saveInvoice = async () => {
    const valid = items.filter((i) => i.description.trim());
    if (!valid.length) {
      setError('Agrega al menos un servicio o concepto con descripción.');
      return;
    }
    if (mode === 'COTIZACION') {
      if (!fromQuote) {
        setError('Elige la cotización aprobada que vas a facturar.');
        return;
      }
      if (fromQuote.invoiced && !window.confirm('Esta solicitud ya tiene una factura. ¿Crear otra de todas formas?')) return;
    } else if (!name.trim()) {
      setError('Escribe el nombre del cliente.');
      return;
    }
    setSaving(true);
    setError('');
    try {
      const { subtotal, tax, total } = calcTotals(items, itbms);
      let ticketId: string;
      let ticketOwner: string;
      if (mode === 'COTIZACION' && fromQuote) {
        ticketId = fromQuote.quote.ticketId;
        ticketOwner = fromQuote.quote.ticketOwner;
      } else {
        const title = valid[0].description.trim().slice(0, 80);
        // Ya no se pide tipo ni subcategoría: se deduce de los servicios (los de la lista de precios) o queda como "Otro".
        const preset = valid.map((i) => QUOTE_PRESETS.find((p) => p.label === i.description.trim())).find(Boolean);
        const category = preset ? (preset.id === 'pc-review' ? 'HARDWARE' : 'SOFTWARE') : 'OTRO';
        const subcategory = (SUBCATEGORIES[category] ?? []).find((x) => x === 'Otro') ?? (SUBCATEGORIES[category] ?? [])[0] ?? 'Otro';
        const detail = valid.map((i) => `• ${i.description.trim()} × ${Number(i.qty) || 1}`).join('\n');
        const { data, errors } = await client.models.Ticket.create({
          clientName: name.trim(),
          clientEmail: email.trim(),
          clientPhone: phone.trim() || undefined,
          address: address.trim() || undefined,
          category,
          subcategory,
          priority: 'MEDIA',
          status: 'EN_PROCESO',
          title,
          description: description.trim() ? `${description.trim()}\n\n${detail}` : detail,
          walkIn: true,
        });
        if (errors?.length || !data) throw new Error(errors?.[0]?.message ?? 'No se pudo crear el registro del cliente.');
        ticketId = data.id;
        ticketOwner = data.owner ?? me.email; // sin conexión el dueño aún no existe; solo se usa para el acceso del cliente
      }
      const { data: inv, errors } = await client.models.Invoice.create({
        ticketId,
        ticketOwner,
        number: numberOf(),
        items: JSON.stringify(valid),
        itbmsApplies: itbms,
        subtotal,
        tax,
        total,
        paymentMethod: payment,
        notes: notes.trim() || undefined,
      });
      if (errors?.length || !inv) throw new Error(errors?.[0]?.message ?? 'No se pudo guardar la factura.');
      if (onInvoiced) onInvoiced(ticketId);
      else onCreated(ticketId);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'No se pudo guardar la factura.');
      setSaving(false);
    }
  };

  if (invoicing) {
    const t = calcTotals(items, itbms);
    const filledName = !!name.trim();
    const quoteMode = mode === 'COTIZACION';
    const canSave = !saving && (quoteMode ? !!fromQuote : filledName && items.some((i) => i.description.trim()));
    return (
      <div className="card nf">
        <div className="nf-head">
          <div>
            <h2>Nueva factura</h2>
            <span className="muted">Emite: {me.name}</span>
          </div>
          <div className="nf-seg" role="group" aria-label="Cómo facturar">
            <button type="button" className={mode === 'SERVICIOS' ? 'on' : ''} aria-pressed={mode === 'SERVICIOS'} onClick={() => setMode('SERVICIOS')}>
              Por servicios
            </button>
            <button type="button" className={mode === 'COTIZACION' ? 'on' : ''} aria-pressed={mode === 'COTIZACION'} onClick={() => setMode('COTIZACION')}>
              Desde cotización{approved.length ? ` (${approved.length})` : ''}
            </button>
          </div>
        </div>

        {!quoteMode ? (
          <section className="nf-sec">
            <h3 className="nf-h">
              <span className="nf-n">1</span> Cliente
            </h3>
            {picked ? (
              <div className="nf-chip">
                <span>
                  ✔ <strong>{name}</strong>
                  <small className="muted"> {[phone, email].filter(Boolean).join(' · ')}</small>
                </span>
                <button type="button" className="ghost" onClick={clearPick}>
                  Cambiar
                </button>
              </div>
            ) : (
              <>
                {clients.length > 0 && (
                  <div className="nf-find">
                    <input aria-label="Buscar cliente registrado" placeholder="🔍 Buscar cliente registrado…" value={find} onChange={(e) => setFind(e.target.value)} />
                    {!q && (
                      <button type="button" className="ghost" onClick={() => setShowAll((v) => !v)}>
                        {showAll ? 'Ocultar' : `Ver lista (${clients.length})`}
                      </button>
                    )}
                  </div>
                )}
                {(q || showAll) && (
                  <div className="dc-list nf-list">
                    {shown.map((c) => (
                      <button key={c.key} type="button" className="ghost dc-item" onClick={() => pick(c)}>
                        <span>
                          <strong>{c.name}</strong>
                          <span className={`dc-badge ${c.kind === 'DIRECTO' ? 'dc-direct' : c.kind === 'INVENTARIO' ? 'dc-inv' : ''}`}>
                            {c.kind === 'APP' ? 'Con cuenta' : c.kind === 'DIRECTO' ? 'Directo' : 'Inventario'}
                          </span>
                        </span>
                        <small className="muted">{[c.phone, c.email].filter(Boolean).join(' · ') || 'sin datos de contacto'}</small>
                      </button>
                    ))}
                    {!shown.length && <p className="muted" style={{ margin: 6 }}>Sin coincidencias: llena los datos como cliente nuevo.</p>}
                  </div>
                )}
                <div className="nf-grid">
                  <input aria-label="Nombre del cliente" placeholder="Nombre del cliente *" value={name} onChange={(e) => setName(e.target.value)} />
                  <input aria-label="Teléfono o WhatsApp" placeholder="Teléfono / WhatsApp" inputMode="tel" value={phone} onChange={(e) => setPhone(e.target.value)} />
                  {(moreInfo || email || address) && (
                    <>
                      <input aria-label="Correo" type="email" placeholder="Correo (opcional)" value={email} onChange={(e) => setEmail(e.target.value)} />
                      <input aria-label="Dirección" placeholder="Dirección (opcional)" value={address} onChange={(e) => setAddress(e.target.value)} />
                    </>
                  )}
                </div>
                {!(moreInfo || email || address) && (
                  <button type="button" className="ghost nf-more" onClick={() => setMoreInfo(true)}>
                    + Correo y dirección
                  </button>
                )}
              </>
            )}
            {picked && approvedForClient.length > 0 && (
              <p className="muted" style={{ margin: '8px 0 0' }}>
                Tiene {approvedForClient.length} cotización{approvedForClient.length === 1 ? '' : 'es'} aprobada{approvedForClient.length === 1 ? '' : 's'}.{' '}
                <button
                  type="button"
                  className="ghost nf-more"
                  onClick={() => {
                    setQFind(name);
                    setMode('COTIZACION');
                  }}
                >
                  Facturar desde su cotización
                </button>
              </p>
            )}
          </section>
        ) : (
          <section className="nf-sec">
            <h3 className="nf-h">
              <span className="nf-n">1</span> Cotización aprobada
            </h3>
            {fromQuote ? (
              <div className="nf-chip">
                <span>
                  <strong>{fromQuote.quote.number}</strong> · {fromQuote.ticket?.clientName ?? 'Cliente'} · {money(fromQuote.quote.total)}
                  {fromQuote.invoiced && <span className="dc-badge dc-direct">Ya tiene factura</span>}
                  <small className="muted" style={{ display: 'block' }}>
                    {[fromQuote.ticket?.clientPhone, fromQuote.ticket?.clientEmail].filter(Boolean).join(' · ')} · pago elegido: {fromQuote.payment}
                  </small>
                </span>
                <button type="button" className="ghost" onClick={clearQuote}>
                  Cambiar
                </button>
              </div>
            ) : (
              <>
                <input aria-label="Buscar cotización" placeholder="🔍 Buscar por cliente, teléfono o número…" value={qFind} onChange={(e) => setQFind(e.target.value)} />
                <div className="dc-list nf-list">
                  {loadingQ && <p className="muted" style={{ margin: 6 }}>Cargando cotizaciones…</p>}
                  {approvedShown.map((a) => (
                    <button key={a.quote.id} type="button" className="ghost dc-item" onClick={() => chooseQuote(a)}>
                      <span>
                        <strong>{a.quote.number}</strong> · {a.ticket?.clientName ?? 'Cliente'}
                        {a.invoiced && <span className="dc-badge dc-direct">Ya tiene factura</span>}
                      </span>
                      <small className="muted">
                        {money(a.quote.total)} · {fmtDate(a.quote.createdAt ?? '')} · pago: {a.payment}
                      </small>
                    </button>
                  ))}
                  {!loadingQ && !approvedShown.length && (
                    <p className="muted" style={{ margin: 6 }}>
                      {approved.length ? 'Sin coincidencias.' : 'Todavía no hay cotizaciones aprobadas por los clientes (o falta conexión).'}
                    </p>
                  )}
                </div>
                {!qq && approvedMatches.length > 6 && (
                  <button type="button" className="ghost nf-more" onClick={() => setShowAllQ((v) => !v)}>
                    {showAllQ ? 'Ver menos' : `Ver todas (${approvedMatches.length})`}
                  </button>
                )}
              </>
            )}
          </section>
        )}

        {(!quoteMode || fromQuote) && (
          <section className="nf-sec">
            <h3 className="nf-h">
              <span className="nf-n">2</span> {quoteMode ? 'Conceptos' : 'Servicios y pago'}
            </h3>
            <InvoiceItemsEditor
              compact
              items={items}
              setItems={setItems}
              itbms={itbms}
              setItbms={setItbms}
              payment={payment}
              setPayment={setPayment}
              notes={notes}
              setNotes={setNotes}
            />
          </section>
        )}

        {error && (
          <p role="alert" style={{ color: 'var(--bad)', margin: '8px 0 0' }}>
            {error}
          </p>
        )}
        <div className="nf-foot">
          <div className="nf-tot" aria-live="polite">
            <span className="muted">
              Subtotal {money(t.subtotal)} · ITBMS 7% {itbms ? money(t.tax) : 'no aplica'}
            </span>
            <strong>{money(t.total)}</strong>
          </div>
          <div className="nf-btns">
            <button type="button" className="ghost" disabled={saving} onClick={onCancel}>
              Limpiar
            </button>
            <button type="button" disabled={!canSave} onClick={saveInvoice}>
              {saving ? 'Guardando…' : 'Crear factura'}
            </button>
          </div>
        </div>
      </div>
    );
  }

  const showClientBlock = !invoicing || mode === 'SERVICIOS';

  return (
    <div className="card">
      <h2 style={{ marginTop: 0 }}>{purpose === 'COTIZAR' ? 'Cotizar' : 'Facturar'} · cliente directo</h2>
      <p className="muted">
        {invoicing
          ? `Elige los servicios (con sus precios) y la factura se crea aquí mismo, o factura a partir de una cotización aprobada. Registrado por ${me.name}.`
          : `Para cotizar a un cliente que no usa la app. Registrado por ${me.name}; al continuar se abre la nueva cotización.`}
      </p>
      {invoicing && (
        <div className="dc-seg" role="group" aria-label="Cómo facturar">
          <button type="button" className={mode === 'SERVICIOS' ? '' : 'ghost'} aria-pressed={mode === 'SERVICIOS'} onClick={() => setMode('SERVICIOS')}>
            🧾 Facturar servicios
          </button>
          <button type="button" className={mode === 'COTIZACION' ? '' : 'ghost'} aria-pressed={mode === 'COTIZACION'} onClick={() => setMode('COTIZACION')}>
            ✅ Desde cotización aprobada{approved.length ? ` (${approved.length})` : ''}
          </button>
        </div>
      )}
      {showClientBlock && (
        <>
      {clients.length > 0 && (
        <div style={{ marginBottom: 14 }}>
          <label>Elegir un cliente registrado</label>
          {picked ? (
            <div className="row" style={{ gap: 8, flexWrap: 'wrap' }}>
              <span className="pill">✔ Datos de {name}</span>
              <button className="ghost" onClick={clearPick}>
                Cambiar / cliente nuevo
              </button>
            </div>
          ) : (
            <>
              <input placeholder="Buscar por nombre, teléfono o correo…" value={find} onChange={(e) => setFind(e.target.value)} />
              <div className="dc-list">
                {shown.map((c) => (
                  <button key={c.key} className="ghost dc-item" onClick={() => pick(c)}>
                    <span>
                      <strong>{c.name}</strong>
                      <span className={`dc-badge ${c.kind === 'DIRECTO' ? 'dc-direct' : c.kind === 'INVENTARIO' ? 'dc-inv' : ''}`}>
                        {c.kind === 'APP' ? 'Con cuenta' : c.kind === 'DIRECTO' ? 'Directo' : 'Inventario'}
                      </span>
                    </span>
                    <small className="muted">
                      {[c.phone, c.email, c.n === 0 ? 'sin solicitudes' : c.n > 1 ? `${c.n} registros` : '1 registro'].filter(Boolean).join(' · ')}
                    </small>
                  </button>
                ))}
                {!shown.length && <p className="muted" style={{ margin: 6 }}>Sin coincidencias: llena los datos como cliente nuevo.</p>}
              </div>
              {!q && matches.length > 6 && (
                <button className="ghost" style={{ marginTop: 6 }} onClick={() => setShowAll((v) => !v)}>
                  {showAll ? 'Ver menos' : `Ver todos (${matches.length})`}
                </button>
              )}
            </>
          )}
          <p className="muted" style={{ margin: '6px 0 0' }}>
            Incluye clientes con cuenta en la app, clientes directos y clientes del inventario. Al elegirlo se llenan sus datos y se crea un registro nuevo para este servicio. Si es cliente nuevo, solo llena el formulario.
          </p>
        </div>
      )}
      <div className="grid">
        <div>
          <label>Nombre del cliente *</label>
          <input value={name} onChange={(e) => setName(e.target.value)} />
        </div>
        <div>
          <label>Teléfono / WhatsApp</label>
          <input value={phone} onChange={(e) => setPhone(e.target.value)} inputMode="tel" />
        </div>
        <div>
          <label>Correo (opcional)</label>
          <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} />
        </div>
        <div>
          <label>Dirección (opcional)</label>
          <input value={address} onChange={(e) => setAddress(e.target.value)} />
        </div>
      </div>
      <div className="grid" style={{ marginTop: 10 }}>
        <div>
          <label>{invoicing ? 'Tipo de servicio *' : 'Servicio · tipo de problema *'}</label>
          <select
            value={category}
            onChange={(e) => {
              const v = e.target.value as NonNullable<Ticket['category']>;
              setCatTouched(true);
              setCategory(v);
              setSubcategory((SUBCATEGORIES[v] ?? [])[0] ?? '');
            }}
          >
            {Object.entries(CATEGORY_LABEL).map(([k, v]) => (
              <option key={k} value={k}>
                {v}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label>Subcategoría *</label>
          <select
            value={subcategory}
            onChange={(e) => {
              setCatTouched(true);
              setSubcategory(e.target.value);
            }}
          >
            {(SUBCATEGORIES[category] ?? []).map((s) => (
              <option key={s} value={s}>
                {s}
              </option>
            ))}
          </select>
        </div>
      </div>
      <div style={{ marginTop: 10 }}>
        <label>Detalle (opcional)</label>
        <textarea value={description} onChange={(e) => setDescription(e.target.value)} />
      </div>
      {invoicing && picked && approvedForClient.length > 0 && (
        <p className="muted" style={{ margin: '10px 0 0' }}>
          Este cliente tiene {approvedForClient.length} cotización{approvedForClient.length === 1 ? '' : 'es'} aprobada{approvedForClient.length === 1 ? '' : 's'}.{' '}
          <button
            type="button"
            className="ghost"
            onClick={() => {
              setQFind(name);
              setMode('COTIZACION');
            }}
          >
            Facturar desde su cotización
          </button>
        </p>
      )}
        </>
      )}
      {invoicing && mode === 'COTIZACION' && (
        <div style={{ marginTop: 6 }}>
          {fromQuote ? (
            <div className="dc-quote-sel">
              <div>
                <strong>{fromQuote.quote.number}</strong> · {fromQuote.ticket?.clientName ?? 'Cliente'} · {money(fromQuote.quote.total)}
                {fromQuote.invoiced && <span className="dc-badge dc-direct">Ya tiene factura</span>}
                <div className="muted" style={{ fontSize: 13 }}>
                  {[fromQuote.ticket?.clientPhone, fromQuote.ticket?.clientEmail].filter(Boolean).join(' · ')} · pago elegido: {fromQuote.payment}
                </div>
              </div>
              <button className="ghost" onClick={clearQuote}>
                Cambiar cotización
              </button>
            </div>
          ) : (
            <>
              <label>Cotizaciones aprobadas por los clientes</label>
              <input placeholder="Buscar por cliente, teléfono o número de cotización…" value={qFind} onChange={(e) => setQFind(e.target.value)} />
              <div className="dc-list">
                {loadingQ && <p className="muted" style={{ margin: 6 }}>Cargando cotizaciones…</p>}
                {approvedShown.map((a) => (
                  <button key={a.quote.id} className="ghost dc-item" onClick={() => chooseQuote(a)}>
                    <span>
                      <strong>{a.quote.number}</strong> · {a.ticket?.clientName ?? 'Cliente'}
                      {a.invoiced && <span className="dc-badge dc-direct">Ya tiene factura</span>}
                    </span>
                    <small className="muted">
                      {money(a.quote.total)} · {fmtDate(a.quote.createdAt ?? '')} · pago: {a.payment}
                    </small>
                  </button>
                ))}
                {!loadingQ && !approvedShown.length && (
                  <p className="muted" style={{ margin: 6 }}>
                    {approved.length ? 'Sin coincidencias.' : 'Todavía no hay cotizaciones aprobadas por los clientes (o falta conexión).'}
                  </p>
                )}
              </div>
              {!qq && approvedMatches.length > 6 && (
                <button className="ghost" style={{ marginTop: 6 }} onClick={() => setShowAllQ((v) => !v)}>
                  {showAllQ ? 'Ver menos' : `Ver todas (${approvedMatches.length})`}
                </button>
              )}
            </>
          )}
        </div>
      )}

      {invoicing && (mode === 'SERVICIOS' || fromQuote) && (
        <div style={{ marginTop: 14 }}>
          <h3 style={{ margin: '0 0 6px' }}>{mode === 'COTIZACION' ? 'Conceptos de la factura' : 'Servicios y precios'}</h3>
          <InvoiceItemsEditor
            items={items}
            setItems={setItems}
            itbms={itbms}
            setItbms={setItbms}
            payment={payment}
            setPayment={setPayment}
            notes={notes}
            setNotes={setNotes}
          />
        </div>
      )}
      {error && <p style={{ color: 'var(--bad)' }}>{error}</p>}
      <div className="row" style={{ marginTop: 12 }}>
        <button disabled={saving || (invoicing && mode === 'COTIZACION' && !fromQuote)} onClick={invoicing ? saveInvoice : save}>
          {saving ? 'Guardando…' : !invoicing ? 'Crear y cotizar' : mode === 'COTIZACION' ? 'Crear factura desde la cotización' : 'Crear factura'}
        </button>
        <button className="ghost" disabled={saving} onClick={onCancel}>
          Cancelar
        </button>
      </div>
    </div>
  );
}
