import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { CATEGORY_ICON, CATEGORY_LABEL, PRIORITY_ICON, STALE_DAYS, STATUS_LABEL, money } from './config';
import { FxTile } from './FxTile';
import { client, type DailyIncome, type Invoice, type Quote, type QuoteResponse, type Ticket } from './data';
import { buildApproved } from './approvedQuotes';
import { pressable } from './a11y';

const DAY = 86_400_000;
const isOpen = (t: Ticket) => t.status !== 'RESUELTO' && t.status !== 'CERRADO';
const pad = (n: number) => String(n).padStart(2, '0');
const ymd = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const monthOf = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}`;
const shiftMonth = (ym: string, delta: number) => {
  const [y, m] = ym.split('-').map(Number);
  return monthOf(new Date(y, m - 1 + delta, 1));
};
const monthShort = (ym: string) =>
  new Date(`${ym}-01T12:00:00`).toLocaleDateString('es-PA', { month: 'short' }).replace('.', '');
const monthLong = (ym: string) =>
  new Date(`${ym}-01T12:00:00`).toLocaleDateString('es-PA', { month: 'long', year: 'numeric' });

// "hoy", "ayer", "hace 5 días" a partir de una fecha ISO.
function ageLabel(iso?: string | null): string {
  if (!iso) return '';
  const ms = Date.now() - new Date(iso).getTime();
  const days = Math.floor(ms / DAY);
  if (days <= 0) {
    const h = Math.floor(ms / 3_600_000);
    return h < 1 ? 'hace minutos' : `hace ${h} h`;
  }
  return days === 1 ? 'ayer' : `hace ${days} días`;
}
const daysSince = (iso?: string | null) => (iso ? Math.floor((Date.now() - new Date(iso).getTime()) / DAY) : 0);

type Data = { quotes: Quote[]; responses: QuoteResponse[]; invoices: Invoice[]; income: DailyIncome[]; ready: boolean };

// Datos que el dashboard necesita además de las solicitudes. Se mantienen al día con observeQuery.
function useDashData(): Data {
  const [quotes, setQuotes] = useState<Quote[]>([]);
  const [responses, setResponses] = useState<QuoteResponse[]>([]);
  const [invoices, setInvoices] = useState<Invoice[]>([]);
  const [income, setIncome] = useState<DailyIncome[]>([]);
  const [loaded, setLoaded] = useState<string[]>([]);

  useEffect(() => {
    const mark = (k: string) => setLoaded((l) => (l.includes(k) ? l : [...l, k]));
    const fail = (k: string) => (e: unknown) => {
      console.warn(`Dashboard: no se pudo leer ${k}`, e);
      mark(k);
    };
    const subs = [
      client.models.Quote.observeQuery().subscribe({ next: ({ items }) => { setQuotes([...items]); mark('q'); }, error: fail('q') }),
      client.models.QuoteResponse.observeQuery().subscribe({ next: ({ items }) => { setResponses([...items]); mark('r'); }, error: fail('r') }),
      client.models.Invoice.observeQuery().subscribe({ next: ({ items }) => { setInvoices([...items]); mark('i'); }, error: fail('i') }),
      client.models.DailyIncome.observeQuery().subscribe({ next: ({ items }) => { setIncome([...items]); mark('d'); }, error: fail('d') }),
    ];
    return () => subs.forEach((x) => x.unsubscribe());
  }, []);

  return { quotes, responses, invoices, income, ready: loaded.length >= 4 };
}

function useDashboard(tickets: Ticket[], data: Data) {
  return useMemo(() => {
    const open = tickets.filter(isOpen);
    const byId = new Map(tickets.map((t) => [t.id, t]));
    const urgent = open.filter((t) => t.priority === 'URGENTE' || t.priority === 'ALTA');
    const fresh = tickets
      .filter((t) => t.status === 'NUEVO')
      .sort((a, b) => (a.createdAt ?? '').localeCompare(b.createdAt ?? ''));
    const idle = open
      .filter((t) => t.status !== 'NUEVO' && t.status !== 'COTIZADO' && daysSince(t.updatedAt) >= 3)
      .sort((a, b) => (a.updatedAt ?? '').localeCompare(b.updatedAt ?? ''));

    // Cotizaciones sin respuesta del cliente (de solicitudes todavía abiertas).
    const answered = new Set(data.responses.map((r) => r.quoteId));
    const waiting = data.quotes
      .filter((q) => !answered.has(q.id) && byId.get(q.ticketId) && isOpen(byId.get(q.ticketId)!))
      .sort((a, b) => (a.createdAt ?? '').localeCompare(b.createdAt ?? ''));
    const waitingTotal = waiting.reduce((s, q) => s + (q.total ?? 0), 0);
    const stale = waiting.filter((q) => daysSince(q.createdAt) >= STALE_DAYS).length;

    // Cotizaciones aceptadas que todavía no tienen factura.
    const toInvoice = buildApproved(data.quotes, data.responses, data.invoices, tickets).filter((a) => !a.invoiced);
    const toInvoiceTotal = toInvoice.reduce((s, a) => s + (a.quote.total ?? 0), 0);

    // Ingresos por mes: facturas (por fecha de creación) + pagos diarios registrados.
    const now = new Date();
    const cur = monthOf(now);
    const months = Array.from({ length: 6 }, (_, i) => shiftMonth(cur, i - 5));
    const inv: Record<string, number> = {};
    const day: Record<string, number> = {};
    for (const i of data.invoices) {
      if (!i.createdAt) continue;
      const m = monthOf(new Date(i.createdAt));
      inv[m] = (inv[m] ?? 0) + (i.total ?? 0);
    }
    for (const r of data.income) {
      const m = (r.date ?? '').slice(0, 7);
      if (m) day[m] = (day[m] ?? 0) + (r.amount ?? 0);
    }
    const series = months.map((m) => ({ m, inv: inv[m] ?? 0, day: day[m] ?? 0, total: (inv[m] ?? 0) + (day[m] ?? 0) }));
    const thisM = series[series.length - 1];
    const prevM = series[series.length - 2];

    // Solicitudes recibidas por día (últimos 14 días).
    const days = Array.from({ length: 14 }, (_, i) => {
      const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() - (13 - i));
      return { key: ymd(d), label: d.getDate(), n: 0 };
    });
    const idx = new Map(days.map((d, i) => [d.key, i]));
    for (const t of tickets) {
      if (!t.createdAt) continue;
      const i = idx.get(ymd(new Date(t.createdAt)));
      if (i != null) days[i].n++;
    }
    const received14 = days.reduce((s, d) => s + d.n, 0);
    const resolved30 = tickets.filter(
      (t) => (t.status === 'RESUELTO' || t.status === 'CERRADO') && daysSince(t.updatedAt) < 30,
    ).length;

    return { open, byId, urgent, fresh, idle, waiting, waitingTotal, stale, toInvoice, toInvoiceTotal, series, thisM, prevM, days, received14, resolved30, cur };
  }, [tickets, data]);
}

const STATUS_ICON: Record<string, string> = { NUEVO: '🆕', EN_REVISION: '🔍', EN_PROCESO: '🛠️', COTIZADO: '💰', RESUELTO: '✅' };

function Kpi({ icon, label, value, hint, tone, onClick }: { icon: string; label: string; value: string | number; hint?: string; tone?: 'warn' | 'bad' | 'ok'; onClick?: () => void }) {
  const body = (
    <>
      <span className="dh-kpi-ico" aria-hidden="true">{icon}</span>
      <span className="dh-kpi-val">{value}</span>
      <span className="dh-kpi-lbl">{label}</span>
      {hint && <small className="dh-kpi-hint">{hint}</small>}
    </>
  );
  const cls = `dh-kpi${tone ? ` ${tone}` : ''}${onClick ? ' click' : ''}`;
  return onClick ? (
    <div className={cls} {...pressable(onClick)}>{body}</div>
  ) : (
    <div className={cls}>{body}</div>
  );
}

// Inicio del técnico: lo que pide atención hoy, el dinero del mes, el ritmo de solicitudes y el filtro por estado.
export default function TechHome({
  tickets,
  active,
  onFilter,
  onOpen,
  status,
  children,
}: {
  tickets: Ticket[];
  active: string;
  onFilter: (status: string) => void;
  onOpen: (id: string) => void;
  status: ReactNode; // control de disponibilidad del técnico
  children: ReactNode; // listado de solicitudes
}) {
  const data = useDashData();
  const d = useDashboard(tickets, data);
  const byStatus = (s: string) => tickets.filter((t) => t.status === s).length;

  const delta = d.prevM.total > 0 ? Math.round(((d.thisM.total - d.prevM.total) / d.prevM.total) * 100) : null;
  const maxMonth = Math.max(1, ...d.series.map((s) => s.total));
  const maxDay = Math.max(1, ...d.days.map((x) => x.n));
  const oldestNew = d.fresh[0];
  const cats = Object.keys(CATEGORY_LABEL).map((k) => ({ k, n: d.open.filter((t) => (t.category ?? 'OTRO') === k).length }));
  const maxCat = Math.max(1, ...cats.map((c) => c.n));

  return (
    <div className="th">
      <div className="th-main">
        <section className="dh-kpis" aria-label="Atención de hoy">
          <Kpi icon="🚨" label="Urgentes / altas" value={d.urgent.length} tone={d.urgent.length ? 'bad' : undefined} hint={d.urgent.length ? 'abiertas' : 'ninguna abierta'} />
          <Kpi
            icon="🆕"
            label="Nuevas sin atender"
            value={d.fresh.length}
            tone={d.fresh.length ? 'warn' : undefined}
            hint={oldestNew ? `la más antigua: ${ageLabel(oldestNew.createdAt)}` : 'todo atendido'}
            onClick={d.fresh.length ? () => onFilter(active === 'NUEVO' ? '' : 'NUEVO') : undefined}
          />
          <Kpi
            icon="⏳"
            label="Cotizaciones sin respuesta"
            value={d.waiting.length}
            tone={d.stale ? 'warn' : undefined}
            hint={d.waiting.length ? `${money(d.waitingTotal)}${d.stale ? ` · ${d.stale} con ${STALE_DAYS}+ días` : ''}` : 'ninguna pendiente'}
          />
          <Kpi
            icon="🧾"
            label="Aceptadas por facturar"
            value={d.toInvoice.length}
            tone={d.toInvoice.length ? 'ok' : undefined}
            hint={d.toInvoice.length ? money(d.toInvoiceTotal) : 'al día'}
          />
        </section>

        <section className="card th-card dh-money" aria-label="Ingresos del mes">
          <div className="dh-money-head">
            <div>
              <h2 className="th-h" style={{ marginBottom: 2 }}>💵 Ingresos de {monthLong(d.cur)}</h2>
              <div className="dh-big">{data.ready ? money(d.thisM.total) : '…'}</div>
              <div className="muted dh-split">
                Facturas {money(d.thisM.inv)} · Pagos diarios {money(d.thisM.day)}
              </div>
            </div>
            {delta != null && data.ready && (
              <span className={`dh-delta ${delta >= 0 ? 'up' : 'down'}`} title={`Mes anterior: ${money(d.prevM.total)}`}>
                {delta >= 0 ? '▲' : '▼'} {Math.abs(delta)}% vs. mes anterior
              </span>
            )}
          </div>
          <div className="dh-bars" role="img" aria-label={`Ingresos de los últimos 6 meses: ${d.series.map((s) => `${monthShort(s.m)} ${money(s.total)}`).join(', ')}`}>
            {d.series.map((s, i) => (
              <div className="dh-bar-col" key={s.m} title={`${monthLong(s.m)}: ${money(s.total)}`}>
                <span className="dh-bar-val">{s.total > 0 ? money(s.total).replace(/\.00$/, '') : ''}</span>
                <div className={`dh-bar${i === d.series.length - 1 ? ' now' : ''}`} style={{ height: `${Math.max(3, (s.total / maxMonth) * 100)}%` }} />
                <span className="dh-bar-lbl">{monthShort(s.m)}</span>
              </div>
            ))}
          </div>
        </section>

        <section className="card th-card" aria-label="Solicitudes recibidas">
          <h2 className="th-h">
            📈 Solicitudes de los últimos 14 días <span className="mn-badge">{d.received14}</span>
          </h2>
          <div className="dh-bars slim" role="img" aria-label={`${d.received14} solicitudes recibidas en 14 días`}>
            {d.days.map((x) => (
              <div className="dh-bar-col" key={x.key} title={`${x.label}: ${x.n}`}>
                <span className="dh-bar-val">{x.n || ''}</span>
                <div className="dh-bar" style={{ height: `${Math.max(3, (x.n / maxDay) * 100)}%`, opacity: x.n ? 1 : 0.35 }} />
                <span className="dh-bar-lbl">{x.label}</span>
              </div>
            ))}
          </div>
          <p className="muted" style={{ margin: '8px 0 0', fontSize: 13 }}>
            {d.open.length} abiertas ahora · {d.resolved30} resueltas en los últimos 30 días
          </p>
        </section>

        <section className="th-kpis" aria-label="Solicitudes por estado">
          <div className="fx-grid fx-compact" style={{ marginBottom: 0 }}>
            {['NUEVO', 'EN_REVISION', 'EN_PROCESO', 'COTIZADO', 'RESUELTO'].map((s) => (
              <FxTile
                key={s}
                icon={STATUS_ICON[s]}
                label={STATUS_LABEL[s]}
                count={byStatus(s)}
                active={active === s}
                onClick={() => onFilter(active === s ? '' : s)}
              />
            ))}
          </div>
        </section>
        {children}
      </div>

      <aside className="th-side">
        {status}
        <section className="card th-card" aria-label="Por atender">
          <h2 className="th-h">Por atender {d.fresh.length > 0 && <span className="mn-badge">{d.fresh.length}</span>}</h2>
          {!d.fresh.length && <p className="muted" style={{ margin: '6px 0 0' }}>Todo atendido 🎉</p>}
          {d.fresh.slice(0, 5).map((t) => (
            <div className="bell-item" key={t.id} {...pressable(() => onOpen(t.id))}>
              <strong>
                {PRIORITY_ICON[t.priority ?? 'MEDIA']} {t.title}
              </strong>
              <div className="muted">
                {t.clientName} · {ageLabel(t.createdAt)}
              </div>
            </div>
          ))}
        </section>

        <section className="card th-card" aria-label="Cotizaciones esperando respuesta">
          <h2 className="th-h">Esperando respuesta {d.waiting.length > 0 && <span className="mn-badge">{d.waiting.length}</span>}</h2>
          {!d.waiting.length && <p className="muted" style={{ margin: '6px 0 0' }}>Ninguna cotización pendiente.</p>}
          {d.waiting.slice(0, 5).map((q) => {
            const t = d.byId.get(q.ticketId);
            const late = daysSince(q.createdAt) >= STALE_DAYS;
            return (
              <div className="bell-item" key={q.id} {...pressable(() => onOpen(q.ticketId))}>
                <strong>
                  {q.number} · {money(q.total ?? 0)}
                </strong>
                <div className="muted">
                  {t?.clientName ?? 'Cliente'} · enviada {ageLabel(q.createdAt)}
                  {late && <span className="dh-late"> · sin respuesta</span>}
                </div>
              </div>
            );
          })}
        </section>

        <section className="card th-card" aria-label="Aceptadas por facturar">
          <h2 className="th-h">Por facturar {d.toInvoice.length > 0 && <span className="mn-badge">{d.toInvoice.length}</span>}</h2>
          {!d.toInvoice.length && <p className="muted" style={{ margin: '6px 0 0' }}>Todo facturado.</p>}
          {d.toInvoice.slice(0, 5).map((a) => (
            <div className="bell-item" key={a.quote.id} {...pressable(() => onOpen(a.quote.ticketId))}>
              <strong>
                {a.quote.number} · {money(a.quote.total ?? 0)}
              </strong>
              <div className="muted">
                {a.ticket?.clientName ?? 'Cliente'} · pago: {a.payment}
              </div>
            </div>
          ))}
        </section>

        {d.idle.length > 0 && (
          <section className="card th-card" aria-label="Sin movimiento">
            <h2 className="th-h">
              Sin movimiento <span className="mn-badge">{d.idle.length}</span>
            </h2>
            <p className="muted" style={{ margin: '0 0 4px', fontSize: 12.5 }}>Abiertas sin cambios hace 3 días o más.</p>
            {d.idle.slice(0, 4).map((t) => (
              <div className="bell-item" key={t.id} {...pressable(() => onOpen(t.id))}>
                <strong>{t.title}</strong>
                <div className="muted">
                  {t.clientName} · {STATUS_LABEL[t.status ?? ''] ?? ''} · {ageLabel(t.updatedAt)}
                </div>
              </div>
            ))}
          </section>
        )}

        <section className="card th-card" aria-label="Abiertas por tipo">
          <h2 className="th-h">Abiertas por tipo</h2>
          {cats.map((c) => (
            <div className="bar-row" key={c.k}>
              <span>
                {CATEGORY_ICON[c.k]} {CATEGORY_LABEL[c.k]}
              </span>
              <div className="bar">
                <div style={{ width: `${(c.n / maxCat) * 100}%` }} />
              </div>
              <span>{c.n}</span>
            </div>
          ))}
        </section>
      </aside>
    </div>
  );
}
