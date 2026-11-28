import { KuaraIcon } from './PayIcon';
import { useEffect, useMemo, useState } from 'react';
import { BUSINESS, GUEST_STATUS_LABEL, KUARA_NUMBER, calcTotals, fmtDate, guestPrice, money, waLink } from './config';
import { client, parseItems, parseList, type GuestQuote, type QuoteItem } from './data';
import { buildQuotePdf, loadPdfLogo, pdfMoney, type PdfLogo } from './pdf';
import { useBankAccounts, findBankAccount } from './bankAccounts';
import { pressable } from './a11y';

// Cantidad de solicitudes de invitados sin cotizar (para el aviso del menú del técnico).
export function useGuestQuoteCount(enabled: boolean) {
  const [n, setN] = useState(0);
  useEffect(() => {
    if (!enabled) return;
    const sub = client.models.GuestQuote.observeQuery().subscribe({
      next: ({ items }) => setN(items.filter((g) => (g.status ?? 'NUEVA') === 'NUEVA').length),
      error: (e: unknown) => console.error(e),
    });
    return () => sub.unsubscribe();
  }, [enabled]);
  return n;
}

const emptyItem = (): QuoteItem => ({ description: '', qty: 1, unitPrice: 0 });
const inDays = (d: number) => new Date(Date.now() + d * 86_400_000).toISOString().slice(0, 10);

const quoteNumber = (g: GuestQuote) =>
  g.number || `COT-W-${new Date().getFullYear()}-${String(Date.now()).slice(-6)}`;

// Panel del técnico: cotizaciones pedidas por invitados. Pone el precio y las envía en PDF.
export default function GuestQuotes({ onBack }: { onBack: () => void }) {
  const [rows, setRows] = useState<GuestQuote[]>([]);
  const [filter, setFilter] = useState('');
  const [q, setQ] = useState('');
  const [openId, setOpenId] = useState<string | null>(null);
  const [error, setError] = useState('');

  useEffect(() => {
    const sub = client.models.GuestQuote.observeQuery().subscribe({
      next: ({ items }) =>
        setRows([...items].sort((a, b) => (b.createdAt ?? '').localeCompare(a.createdAt ?? ''))),
      error: (e: unknown) => {
        console.error(e);
        setError('No se pudieron cargar las cotizaciones de invitados.');
      },
    });
    return () => sub.unsubscribe();
  }, []);

  const visible = useMemo(() => {
    const needle = q.trim().toLowerCase();
    return rows.filter(
      (r) =>
        (!filter || (r.status ?? 'NUEVA') === filter) &&
        (!needle || `${r.clientName ?? ''} ${r.phone ?? ''} ${r.email ?? ''} ${parseList(r.services).join(' ')}`.toLowerCase().includes(needle)),
    );
  }, [rows, filter, q]);
  const open = rows.find((r) => r.id === openId);

  if (open) return <GuestQuoteEditor key={open.id} g={open} onBack={() => setOpenId(null)} />;

  return (
    <div className="card">
      <div className="row" style={{ justifyContent: 'space-between' }}>
        <h2 className="fx-title" style={{ margin: 0 }}>
          Cotizaciones de invitados
        </h2>
        <button className="ghost" onClick={onBack}>
          ← Solicitudes
        </button>
      </div>
      <input
        type="search"
        aria-label="Buscar cotización por cliente, teléfono o servicio"
        placeholder="Buscar por cliente, teléfono o servicio…"
        value={q}
        onChange={(e) => setQ(e.target.value)}
        style={{ marginTop: 10 }}
      />
      <div className="sq-chips" role="group" aria-label="Filtrar por estado">
        {[['', 'Todas'], ...Object.entries(GUEST_STATUS_LABEL)].map(([k, v]) => (
          <button key={k} type="button" className={filter === k ? '' : 'ghost'} aria-pressed={filter === k} onClick={() => setFilter(k)}>
            {v} ({k ? rows.filter((r) => (r.status ?? 'NUEVA') === k).length : rows.length})
          </button>
        ))}
      </div>
      {error && <p role="alert" style={{ color: 'var(--bad)' }}>{error}</p>}
      {!visible.length && <p className="muted">No hay cotizaciones para mostrar.</p>}
      {visible.map((r) => (
        <div className="ticket-item" key={r.id} aria-label={`Abrir cotización de ${r.clientName ?? 'invitado'}`} {...pressable(() => setOpenId(r.id))}>
          <div style={{ flex: 1 }}>
            <h3>{r.clientName}</h3>
            <div className="muted">
              {parseList(r.services).join(' · ')} · {fmtDate(r.createdAt)}
            </div>
          </div>
          <div>
            {r.total ? <strong style={{ marginRight: 8 }}>{money(r.total)}</strong> : null}
            <span className={`pill ${r.status === 'NUEVA' || !r.status ? 'COTIZADO' : 'RESUELTO'}`}>
              {GUEST_STATUS_LABEL[r.status ?? 'NUEVA']}
            </span>
          </div>
        </div>
      ))}
    </div>
  );
}

function GuestQuoteEditor({ g, onBack }: { g: GuestQuote; onBack: () => void }) {
  const saved = parseItems(g.items);
  const services = parseList(g.services);
  const [items, setItems] = useState<QuoteItem[]>(
    saved.length ? saved : services.map((s) => ({ description: s, qty: 1, unitPrice: guestPrice(s) ?? 0 })),
  );
  const [itbms, setItbms] = useState(g.itbmsApplies ?? false);
  const [validUntil, setValidUntil] = useState(g.validUntil ?? inDays(15));
  const [notes, setNotes] = useState(g.notes ?? '');
  const { accounts: bankAccounts } = useBankAccounts();
  // Forma de pago: la que ya definió el técnico, o la que pidió el invitado.
  const [pay, setPay] = useState<'EFECTIVO' | 'ACH' | 'KUARA'>(g.paymentMethod ?? g.preferredPayment ?? 'EFECTIVO');
  const [bank, setBank] = useState(g.bankAccount ?? '');
  const [bankTouched, setBankTouched] = useState(false);
  useEffect(() => {
    if (pay === 'ACH' && !bankTouched && !bank && bankAccounts[0]) setBank(bankAccounts[0].number);
  }, [pay, bankAccounts, bankTouched, bank]);
  const bankSel = pay === 'ACH' && bank ? findBankAccount(bankAccounts, bank) : null;
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ text: string; bad?: boolean } | null>(null);

  const { subtotal, tax, total } = calcTotals(items, itbms);
  const setItem = (idx: number, patch: Partial<QuoteItem>) =>
    setItems((l) => l.map((it, i) => (i === idx ? { ...it, ...patch } : it)));
  const valid = items.filter((i) => i.description.trim());
  const priced = valid.length > 0 && total > 0;

  const data = (logo?: PdfLogo | null) => ({
    logo,
    number: quoteNumber(g),
    createdAt: g.createdAt,
    validUntil: validUntil || undefined,
    clientName: g.clientName,
    phone: g.phone,
    email: g.email,
    services,
    items: valid,
    itbmsApplies: itbms,
    subtotal,
    tax,
    total,
    notes,
    paymentMethod: pay,
    bank: bankSel,
  });

  const persist = async (extra: Partial<Pick<GuestQuote, 'status' | 'sentAt'>> = {}) => {
    const { errors } = await client.models.GuestQuote.update({
      id: g.id,
      number: quoteNumber(g),
      items: JSON.stringify(valid),
      itbmsApplies: itbms,
      subtotal,
      tax,
      total,
      validUntil: validUntil || undefined,
      notes: notes.trim() || undefined,
      paymentMethod: pay,
      bankAccount: pay === 'ACH' && bank ? bank : undefined,
      status: g.status === 'ENVIADA' ? 'ENVIADA' : 'COTIZADA',
      ...extra,
    });
    if (errors?.length) throw new Error(errors[0].message);
  };

  const run = async (fn: () => Promise<void>) => {
    setBusy(true);
    setMsg(null);
    try {
      await fn();
    } catch (e) {
      if ((e as Error)?.name !== 'AbortError') {
        console.error(e);
        setMsg({ text: e instanceof Error ? e.message : 'No se pudo completar la acción.', bad: true });
      }
    } finally {
      setBusy(false);
    }
  };

  const save = () =>
    run(async () => {
      if (!priced) throw new Error('Pon el precio de al menos un servicio.');
      await persist();
      setMsg({ text: 'Cotización guardada ✓' });
    });

  const fileName = () => `Cotizacion-${quoteNumber(g)}.pdf`;
  const download = (blob: Blob) => {
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = fileName();
    document.body.appendChild(a);
    a.click();
    a.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 10_000);
  };

  const text = () =>
    [
      `Hola ${g.clientName}, te enviamos tu cotización de ${BUSINESS.name}.`,
      '',
      ...valid.map((it) => `• ${it.description}: ${it.qty} x ${pdfMoney(it.unitPrice)} = ${pdfMoney(it.qty * it.unitPrice)}`),
      '',
      `TOTAL: ${pdfMoney(total)}${itbms ? ' (ITBMS incluido)' : ''}`,
      validUntil ? `Válida hasta: ${validUntil}` : '',
      pay === 'EFECTIVO'
        ? 'Forma de pago: Efectivo'
        : bankSel
          ? `Forma de pago: ACH\n${bankSel.bank}${bankSel.type ? ' · ' + bankSel.type : ''}\nNombre: ${bankSel.holder}\nNúmero: ${bankSel.number}`
          : 'Forma de pago: ACH',
      '',
      'Adjunto el PDF con el detalle.',
    ]
      .filter((l, i, a) => l !== '' || a[i - 1] !== '')
      .join('\n');

  const download_only = () =>
    run(async () => {
      if (!priced) throw new Error('Pon el precio de al menos un servicio.');
      download(buildQuotePdf(data(await loadPdfLogo())));
    });

  // Envía el PDF. En celulares se abre el menú de compartir con el archivo adjunto (se elige WhatsApp o correo).
  // En PC se descarga el PDF y se abre el chat / correo con el mensaje listo para adjuntarlo.
  const sendPdf = (channel: 'whatsapp' | 'mail') =>
    run(async () => {
      if (!priced) throw new Error('Pon el precio de al menos un servicio.');
      const blob = buildQuotePdf(data(await loadPdfLogo()));
      const file = new File([blob], fileName(), { type: 'application/pdf' });
      const subject = `Cotización ${quoteNumber(g)} - ${BUSINESS.name}`;
      if (navigator.canShare?.({ files: [file] })) {
        await navigator.share({ files: [file], title: subject, text: text() });
        await persist({ status: 'ENVIADA', sentAt: new Date().toISOString() });
        setMsg({ text: 'PDF compartido ✓' });
        return;
      }
      download(blob);
      if (channel === 'whatsapp') {
        if (!g.phone) throw new Error('El cliente no dejó teléfono.');
        window.open(waLink(g.phone, text()), '_blank');
      } else {
        if (!g.email) throw new Error('El cliente no dejó correo. Envíala por WhatsApp.');
        window.location.href = `mailto:${g.email}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(text())}`;
      }
      await persist({ status: 'ENVIADA', sentAt: new Date().toISOString() });
      setMsg({ text: `Se descargó el PDF (${fileName()}). Adjúntalo en el mensaje que se abrió.` });
    });

  const remove = () =>
    run(async () => {
      if (!window.confirm('¿Eliminar esta solicitud de cotización?')) return;
      const { errors } = await client.models.GuestQuote.delete({ id: g.id });
      if (errors?.length) throw new Error(errors[0].message);
      onBack();
    });

  return (
    <div className="card">
      <div className="row" style={{ justifyContent: 'space-between' }}>
        <h2 className="fx-title" style={{ margin: 0 }}>
          Cotización de {g.clientName}
        </h2>
        <button className="ghost" onClick={onBack}>
          ← Volver
        </button>
      </div>
      <p className="muted" style={{ margin: '6px 0' }}>
        {g.phone}
        {g.email ? ` · ${g.email}` : ''} · {fmtDate(g.createdAt)} ·{' '}
        <span className="pill">{GUEST_STATUS_LABEL[g.status ?? 'NUEVA']}</span>
        {g.sentAt ? ` · enviada ${fmtDate(g.sentAt)}` : ''}
      </p>
      <p style={{ margin: '6px 0' }}>
        <strong>Pidió:</strong> {services.join(', ')}
      </p>
      {g.details && (
        <p style={{ margin: '6px 0' }}>
          <strong>Detalles:</strong> {g.details}
        </p>
      )}

      <h3 style={{ marginBottom: 6 }}>Precios</h3>
      {items.map((it, idx) => (
        <div className="gq-row" key={idx}>
          <input
            placeholder="Descripción"
            value={it.description}
            onChange={(e) => setItem(idx, { description: e.target.value })}
          />
          <input
            type="number"
            min={1}
            inputMode="numeric"
            aria-label="Cantidad"
            value={it.qty}
            onChange={(e) => setItem(idx, { qty: Number(e.target.value) })}
          />
          <input
            type="number"
            min={0}
            step="0.01"
            inputMode="decimal"
            aria-label="Precio"
            placeholder="Precio $"
            value={it.unitPrice || ''}
            onChange={(e) => setItem(idx, { unitPrice: Number(e.target.value) })}
          />
          <button
            className="ghost"
            aria-label="Quitar"
            disabled={items.length === 1}
            onClick={() => setItems((l) => l.filter((_, i) => i !== idx))}
          >
            ✕
          </button>
        </div>
      ))}
      <button className="ghost" onClick={() => setItems((l) => [...l, emptyItem()])}>
        + Agregar concepto
      </button>

      <div className="grid" style={{ marginTop: 12 }}>
        <div>
          <label>Válida hasta</label>
          <input type="date" value={validUntil} onChange={(e) => setValidUntil(e.target.value)} />
        </div>
        <div>
          <label>&nbsp;</label>
          <label style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
            <input type="checkbox" style={{ width: 'auto' }} checked={itbms} onChange={(e) => setItbms(e.target.checked)} />
            Aplicar ITBMS 7 %
          </label>
        </div>
      </div>
      <div style={{ marginTop: 10 }}>
        <label>💳 Forma de pago</label>
        {g.preferredPayment && (
          <p className="muted" style={{ margin: '2px 0 6px' }}>
            El cliente pidió pagar: <strong>{g.preferredPayment === 'ACH' ? 'ACH' : g.preferredPayment === 'KUARA' ? 'Kuara' : 'Efectivo'}</strong>
          </p>
        )}
        {bankAccounts.map((a) => {
          const on = pay === 'ACH' && bank === a.number;
          const choose = () => { setPay('ACH'); setBankTouched(true); setBank(a.number); };
          return (
            <div
              key={a.number}
              className={`bank-card${on ? ' selected' : ''}`}
              style={{ background: '#fff', cursor: 'pointer' }}
              onClick={choose}
            >
              <label style={{ display: 'flex', gap: 8, alignItems: 'center', cursor: 'pointer' }}>
                <input type="radio" name="gq-pay" checked={on} onChange={choose} style={{ width: 'auto' }} />
                <strong>{a.bank}</strong>
                {a.type && <span className="pill">{a.type}</span>}
                {on && <span className="pill ACEPTADA">Adjunta</span>}
              </label>
              <div>Nombre: {a.holder}</div>
              <div>
                Número: <strong>{a.number}</strong>
              </div>
            </div>
          );
        })}
        <label style={{ display: 'flex', gap: 8, alignItems: 'center', marginTop: 6, cursor: 'pointer' }}>
          <input
            type="radio"
            name="gq-pay"
            checked={pay === 'EFECTIVO'}
            onChange={() => { setPay('EFECTIVO'); setBankTouched(true); setBank(''); }}
            style={{ width: 'auto' }}
          />
          💵 Pago en efectivo (sin cuenta)
        </label>
        <label style={{ display: 'flex', gap: 8, alignItems: 'center', marginTop: 6, cursor: 'pointer' }}>
          <input
            type="radio"
            name="gq-pay"
            checked={pay === 'KUARA'}
            onChange={() => { setPay('KUARA'); setBankTouched(true); setBank(''); }}
            style={{ width: 'auto' }}
          />
          <KuaraIcon size={18} /> Pago con Kuara · {KUARA_NUMBER}
        </label>
      </div>
      <div style={{ marginTop: 10 }}>
        <label>Notas para el cliente (salen en el PDF)</label>
        <textarea value={notes} onChange={(e) => setNotes(e.target.value)} />
      </div>

      <p style={{ textAlign: 'right', margin: '10px 0 0' }}>
        Subtotal {money(subtotal)} · ITBMS {money(tax)} · <strong>Total {money(total)}</strong>
      </p>

      {msg && <p style={{ color: msg.bad ? 'var(--bad)' : 'var(--ok)' }}>{msg.text}</p>}
      <div className="row" style={{ marginTop: 12 }}>
        <button disabled={busy} onClick={save}>
          💾 Guardar
        </button>
        <button className="ghost" disabled={busy} onClick={download_only}>
          📄 Descargar PDF
        </button>
        <button className="ok" disabled={busy} onClick={() => sendPdf('whatsapp')}>
          WhatsApp (PDF)
        </button>
        <button className="ok" disabled={busy} onClick={() => sendPdf('mail')}>
          Correo (PDF)
        </button>
        <button className="ghost" disabled={busy} onClick={remove} style={{ marginLeft: 'auto' }}>
          Eliminar
        </button>
      </div>
    </div>
  );
}
