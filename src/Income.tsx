import { useEffect, useMemo, useState } from 'react';
import { money } from './config';
import { client, type DailyIncome } from './data';

type Method = 'EFECTIVO' | 'KUARA';
const METHOD_LABEL: Record<Method, string> = { EFECTIVO: 'Efectivo', KUARA: 'Kuara' };
const METHOD_ICON: Record<Method, string> = { EFECTIVO: '💵', KUARA: '📱' };

const pad = (n: number) => String(n).padStart(2, '0');
const ymd = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const today = () => ymd(new Date());

// Lunes de la semana de una fecha AAAA-MM-DD (la semana va de lunes a domingo).
const weekStart = (iso: string) => {
  const d = new Date(`${iso}T12:00:00`);
  d.setDate(d.getDate() - ((d.getDay() + 6) % 7));
  return ymd(d);
};

const fmtDay = (iso: string) =>
  new Date(`${iso}T12:00:00`).toLocaleDateString('es-PA', { weekday: 'long', day: 'numeric', month: 'long' });
const fmtMonth = (ym: string) =>
  new Date(`${ym}-01T12:00:00`).toLocaleDateString('es-PA', { month: 'long', year: 'numeric' });

const shiftMonth = (ym: string, delta: number) => {
  const [y, m] = ym.split('-').map(Number);
  const d = new Date(y, m - 1 + delta, 1);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}`;
};

type Totals = { total: number; cash: number; kuara: number; count: number };
const sum = (rows: DailyIncome[]): Totals =>
  rows.reduce<Totals>(
    (t, r) => {
      const a = r.amount ?? 0;
      return {
        total: t.total + a,
        cash: t.cash + (r.method === 'EFECTIVO' ? a : 0),
        kuara: t.kuara + (r.method === 'KUARA' ? a : 0),
        count: t.count + 1,
      };
    },
    { total: 0, cash: 0, kuara: 0, count: 0 },
  );

const emptyForm = () => ({ date: today(), amount: '', method: 'EFECTIVO' as Method, concept: '', clientName: '' });

// Módulo del técnico: registro de pagos diarios por otros trabajos (efectivo o Kuara) con el conteo de ingresos.
export default function Income() {
  const [rows, setRows] = useState<DailyIncome[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [loadError, setLoadError] = useState('');
  const [form, setForm] = useState(emptyForm());
  const [editingId, setEditingId] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [month, setMonth] = useState(today().slice(0, 7));

  useEffect(() => {
    const sub = client.models.DailyIncome.observeQuery().subscribe({
      next: ({ items }) => {
        setRows([...items]);
        setLoaded(true);
        setLoadError('');
      },
      error: (e: unknown) => {
        console.error(e);
        const msg = (e as { errors?: { message?: string }[] })?.errors?.[0]?.message;
        setLoadError(msg ?? (e instanceof Error ? e.message : 'No se pudieron cargar los ingresos.'));
      },
    });
    return () => sub.unsubscribe();
  }, []);

  const set = (k: keyof ReturnType<typeof emptyForm>, v: string) => setForm((f) => ({ ...f, [k]: v }));

  const t0 = today();
  const stats = useMemo(() => {
    const ws = weekStart(t0);
    return {
      day: sum(rows.filter((r) => r.date === t0)),
      week: sum(rows.filter((r) => r.date >= ws && r.date <= t0)),
      month: sum(rows.filter((r) => r.date.startsWith(t0.slice(0, 7)))),
      all: sum(rows),
    };
  }, [rows, t0]);

  const monthRows = useMemo(
    () =>
      rows
        .filter((r) => r.date.startsWith(month))
        .sort((a, b) => b.date.localeCompare(a.date) || (b.createdAt ?? '').localeCompare(a.createdAt ?? '')),
    [rows, month],
  );
  const monthTotals = useMemo(() => sum(monthRows), [monthRows]);
  const days = useMemo(() => {
    const map = new Map<string, DailyIncome[]>();
    monthRows.forEach((r) => map.set(r.date, [...(map.get(r.date) ?? []), r]));
    return [...map.entries()];
  }, [monthRows]);

  const reset = () => {
    setForm(emptyForm());
    setEditingId(null);
    setError('');
  };

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    const amount = Number(form.amount.replace(',', '.'));
    if (!Number.isFinite(amount) || amount <= 0) {
      setError('Escribe un monto mayor que cero.');
      return;
    }
    setBusy(true);
    setError('');
    try {
      const data = {
        date: form.date,
        amount: Math.round(amount * 100) / 100,
        method: form.method,
        concept: form.concept.trim() || undefined,
        clientName: form.clientName.trim() || undefined,
      };
      const res = editingId
        ? await client.models.DailyIncome.update({ id: editingId, ...data })
        : await client.models.DailyIncome.create(data);
      if (res.errors?.length) throw new Error(res.errors[0].message);
      // Se conserva la fecha para registrar varios pagos seguidos del mismo día.
      setForm({ ...emptyForm(), date: form.date, method: form.method });
      setEditingId(null);
      if (!form.date.startsWith(month)) setMonth(form.date.slice(0, 7));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo guardar el pago.');
    } finally {
      setBusy(false);
    }
  };

  const edit = (r: DailyIncome) => {
    setForm({
      date: r.date,
      amount: String(r.amount ?? ''),
      method: (r.method ?? 'EFECTIVO') as Method,
      concept: r.concept ?? '',
      clientName: r.clientName ?? '',
    });
    setEditingId(r.id);
    setError('');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const remove = async (r: DailyIncome) => {
    if (!window.confirm(`¿Eliminar el pago de ${money(r.amount ?? 0)} (${fmtDay(r.date)})?`)) return;
    setBusy(true);
    setError('');
    try {
      const res = await client.models.DailyIncome.delete({ id: r.id });
      if (res.errors?.length) throw new Error(res.errors[0].message);
      if (editingId === r.id) reset();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo eliminar el pago.');
    } finally {
      setBusy(false);
    }
  };

  const summary: { label: string; t: Totals }[] = [
    { label: 'Hoy', t: stats.day },
    { label: 'Esta semana', t: stats.week },
    { label: 'Este mes', t: stats.month },
    { label: 'Total acumulado', t: stats.all },
  ];

  return (
    <>
      <div className="inc-summary">
        {summary.map((s) => (
          <div className="card inc-box" key={s.label}>
            <small className="muted">{s.label}</small>
            <strong className="inc-total">{money(s.t.total)}</strong>
            <small>
              💵 {money(s.t.cash)} · 📱 {money(s.t.kuara)}
            </small>
            <small className="muted">
              {s.t.count} {s.t.count === 1 ? 'pago' : 'pagos'}
            </small>
          </div>
        ))}
      </div>

      <form className="card" onSubmit={save}>
        <h2 style={{ marginTop: 0 }}>{editingId ? 'Modificar pago' : 'Registrar pago'}</h2>
        <div className="grid">
          <div>
            <label>Fecha</label>
            <input required type="date" max={today()} value={form.date} onChange={(e) => set('date', e.target.value)} />
          </div>
          <div>
            <label>Monto (USD)</label>
            <input
              required
              inputMode="decimal"
              placeholder="0.00"
              value={form.amount}
              onChange={(e) => set('amount', e.target.value)}
            />
          </div>
          <div className="fx-span">
            <label>Forma de pago</label>
            <div className="fx-chips" role="radiogroup" aria-label="Forma de pago">
              {(Object.keys(METHOD_LABEL) as Method[]).map((k) => (
                <button
                  type="button"
                  key={k}
                  role="radio"
                  aria-checked={form.method === k}
                  className={`fx-chip${form.method === k ? ' on' : ''}`}
                  onClick={() => set('method', k)}
                >
                  <span className="fx-chip-icon" aria-hidden="true">
                    {METHOD_ICON[k]}
                  </span>
                  {METHOD_LABEL[k]}
                </button>
              ))}
            </div>
          </div>
          <div>
            <label>Trabajo / concepto</label>
            <input
              placeholder="Ej. Reparación de laptop"
              value={form.concept}
              onChange={(e) => set('concept', e.target.value)}
            />
          </div>
          <div>
            <label>Cliente (opcional)</label>
            <input value={form.clientName} onChange={(e) => set('clientName', e.target.value)} />
          </div>
        </div>
        {error && <p style={{ color: 'var(--bad)' }}>{error}</p>}
        <div className="row" style={{ marginTop: 12 }}>
          <button disabled={busy}>{busy ? 'Guardando…' : editingId ? 'Guardar cambios' : 'Agregar pago'}</button>
          {editingId && (
            <button type="button" className="ghost" onClick={reset}>
              Cancelar
            </button>
          )}
        </div>
      </form>

      <div className="card">
        <div className="row" style={{ justifyContent: 'space-between' }}>
          <h2 style={{ margin: 0, textTransform: 'capitalize' }}>{fmtMonth(month)}</h2>
          <div className="row" style={{ gap: 8 }}>
            <button type="button" className="ghost" aria-label="Mes anterior" onClick={() => setMonth(shiftMonth(month, -1))}>
              ←
            </button>
            <button
              type="button"
              className="ghost"
              disabled={month >= today().slice(0, 7)}
              aria-label="Mes siguiente"
              onClick={() => setMonth(shiftMonth(month, 1))}
            >
              →
            </button>
          </div>
        </div>
        <p style={{ margin: '8px 0 0' }}>
          <strong>{money(monthTotals.total)}</strong> en el mes · 💵 {money(monthTotals.cash)} · 📱{' '}
          {money(monthTotals.kuara)} · {monthTotals.count} {monthTotals.count === 1 ? 'pago' : 'pagos'}
        </p>
      </div>

      {loadError && (
        <div className="card" style={{ borderColor: 'var(--bad)' }}>
          <strong>No se pudieron cargar los ingresos.</strong>
          <pre style={{ whiteSpace: 'pre-wrap', margin: '6px 0 0' }}>{loadError}</pre>
        </div>
      )}
      {!loaded && !loadError && <p className="muted">Cargando…</p>}
      {loaded && !days.length && <p className="muted">No hay pagos registrados en este mes.</p>}

      {days.map(([date, list]) => {
        const t = sum(list);
        return (
          <div className="card" key={date}>
            <div className="row" style={{ justifyContent: 'space-between' }}>
              <strong style={{ textTransform: 'capitalize' }}>{fmtDay(date)}</strong>
              <strong>{money(t.total)}</strong>
            </div>
            <small className="muted">
              💵 {money(t.cash)} · 📱 {money(t.kuara)}
            </small>
            {list.map((r) => (
              <div className="inc-row" key={r.id}>
                <span aria-hidden="true">{METHOD_ICON[(r.method ?? 'EFECTIVO') as Method]}</span>
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div>{r.concept || 'Pago'}</div>
                  <small className="muted">
                    {METHOD_LABEL[(r.method ?? 'EFECTIVO') as Method]}
                    {r.clientName ? ` · ${r.clientName}` : ''}
                  </small>
                </div>
                <strong>{money(r.amount ?? 0)}</strong>
                <button type="button" className="ghost" aria-label="Modificar" onClick={() => edit(r)}>
                  ✏️
                </button>
                <button type="button" className="ghost" aria-label="Eliminar" disabled={busy} onClick={() => remove(r)}>
                  🗑️
                </button>
              </div>
            ))}
          </div>
        );
      })}
    </>
  );
}
