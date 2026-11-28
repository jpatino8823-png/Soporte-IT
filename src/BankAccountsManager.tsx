import { useState } from 'react';
import { useBankAccounts } from './bankAccounts';
import { DEFAULT_BANK_ACCOUNTS, type BankAcc } from './config';
import { client } from './data';

const empty = { bank: '', holder: '', type: 'Cuenta de ahorro', number: '', email: '' };

// Módulo del técnico: agregar, modificar y quitar las cuentas ACH que ven el técnico (al cotizar) y el cliente (al pagar).
export default function BankAccountsManager({ onBack }: { onBack: () => void }) {
  const { accounts, loading, usingDefaults } = useBankAccounts();
  const [form, setForm] = useState(empty);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const set = (k: keyof typeof empty, v: string) => setForm((f) => ({ ...f, [k]: v }));

  const startNew = () => {
    setForm(empty);
    setEditingId(null);
    setError('');
    setOpen(true);
  };
  const startEdit = (a: BankAcc) => {
    setForm({ bank: a.bank, holder: a.holder, type: a.type ?? '', number: a.number, email: a.email ?? '' });
    setEditingId(a.id ?? null);
    setError('');
    setOpen(true);
  };
  const cancel = () => {
    setOpen(false);
    setEditingId(null);
    setError('');
  };

  const save = async () => {
    const data = {
      bank: form.bank.trim(),
      holder: form.holder.trim(),
      type: form.type.trim() || undefined,
      number: form.number.replace(/\s/g, ''),
      email: form.email.trim() || undefined,
    };
    if (!data.bank || !data.holder || !data.number) {
      setError('Banco, nombre del titular y número de cuenta son obligatorios.');
      return;
    }
    if (accounts.some((a) => a.number === data.number && a.id !== editingId)) {
      setError('Ya existe una cuenta con ese número.');
      return;
    }
    setBusy(true);
    setError('');
    try {
      const res = editingId
        ? await client.models.BankAccount.update({ id: editingId, ...data })
        : await client.models.BankAccount.create(data);
      if (res.errors?.length) throw new Error(res.errors[0].message);
      cancel();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'No se pudo guardar la cuenta.');
    } finally {
      setBusy(false);
    }
  };

  const remove = async (a: BankAcc) => {
    if (!a.id) return;
    if (!window.confirm(`¿Quitar la cuenta de ${a.bank} (${a.number})? Dejará de ofrecerse a clientes y técnicos.`)) return;
    setBusy(true);
    setError('');
    try {
      const res = await client.models.BankAccount.delete({ id: a.id });
      if (res.errors?.length) throw new Error(res.errors[0].message);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'No se pudo quitar la cuenta.');
    } finally {
      setBusy(false);
    }
  };

  // Copia las cuentas predeterminadas a la base de datos para poder modificarlas o quitarlas.
  const importDefaults = async () => {
    setBusy(true);
    setError('');
    try {
      for (const d of DEFAULT_BANK_ACCOUNTS) {
        const res = await client.models.BankAccount.create({
          bank: d.bank,
          holder: d.holder,
          type: d.type ?? undefined,
          number: d.number,
          email: d.email ?? undefined,
        });
        if (res.errors?.length) throw new Error(res.errors[0].message);
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : 'No se pudieron cargar las cuentas.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div>
      <button className="ghost" onClick={onBack} style={{ marginBottom: 12 }}>
        ← Volver
      </button>
      <div className="card">
        <div className="row" style={{ justifyContent: 'space-between' }}>
          <h2 style={{ margin: 0 }}>🏦 Cuentas ACH</h2>
          {!open && <button onClick={startNew}>+ Agregar cuenta</button>}
        </div>
        <p className="muted" style={{ margin: '6px 0 0' }}>
          Estas cuentas se ofrecen al técnico al crear una cotización y al cliente cuando paga por ACH. Los cambios se
          aplican de inmediato para todos.
        </p>
      </div>

      {error && (
        <div className="card" style={{ borderColor: 'var(--bad)' }}>
          <span style={{ color: 'var(--bad)' }}>{error}</span>
        </div>
      )}

      {open && (
        <div className="card">
          <h3 style={{ marginTop: 0 }}>{editingId ? 'Modificar cuenta' : 'Nueva cuenta'}</h3>
          <div className="grid">
            <div>
              <label>Banco *</label>
              <input value={form.bank} onChange={(e) => set('bank', e.target.value)} placeholder="Ej.: Banco General" />
            </div>
            <div>
              <label>Nombre del titular *</label>
              <input value={form.holder} onChange={(e) => set('holder', e.target.value)} />
            </div>
            <div>
              <label>Tipo de cuenta</label>
              <input value={form.type} onChange={(e) => set('type', e.target.value)} placeholder="Cuenta de ahorro / corriente" />
            </div>
            <div>
              <label>Número de cuenta *</label>
              <input value={form.number} inputMode="numeric" onChange={(e) => set('number', e.target.value)} />
            </div>
            <div>
              <label>Correo de confirmación</label>
              <input type="email" value={form.email} onChange={(e) => set('email', e.target.value)} />
            </div>
          </div>
          <div className="row" style={{ marginTop: 12 }}>
            <button disabled={busy} onClick={save}>
              {busy ? 'Guardando…' : editingId ? 'Guardar cambios' : 'Agregar cuenta'}
            </button>
            <button className="ghost" disabled={busy} onClick={cancel}>
              Cancelar
            </button>
          </div>
        </div>
      )}

      {loading && <p className="muted">Cargando cuentas…</p>}

      {usingDefaults && !loading && (
        <div className="card">
          <p style={{ marginTop: 0 }}>
            Todavía no hay cuentas guardadas: se están usando las <strong>{DEFAULT_BANK_ACCOUNTS.length} cuentas predeterminadas</strong>.
            Cárgalas para poder modificarlas o quitarlas, o agrega una nueva (en ese caso reemplaza a las predeterminadas).
          </p>
          <button disabled={busy} onClick={importDefaults}>
            {busy ? 'Cargando…' : 'Cargar cuentas actuales para editarlas'}
          </button>
        </div>
      )}

      {accounts.map((a) => (
        <div className="bank-card fx-item" key={a.id ?? a.number} style={{ background: '#fff', cursor: a.id ? 'pointer' : 'default' }} onClick={() => a.id && startEdit(a)} title={a.id ? 'Toca para modificar' : undefined}>
          <div className="row" style={{ justifyContent: 'space-between' }}>
            <strong>{a.bank}</strong>
            {a.id && (
              <div className="row" style={{ gap: 6 }} onClick={(e) => e.stopPropagation()}>
                <button className="ghost" disabled={busy} onClick={() => startEdit(a)}>
                  ✏️ Modificar
                </button>
                <button className="ghost" disabled={busy} onClick={() => remove(a)} style={{ color: 'var(--bad)' }}>
                  🗑️ Quitar
                </button>
              </div>
            )}
          </div>
          <div>Nombre: {a.holder}</div>
          {a.type && <div>Tipo: {a.type}</div>}
          <div>
            Número: <strong>{a.number}</strong>
          </div>
          {a.email && <div className="muted">Correo: {a.email}</div>}
        </div>
      ))}
      {!loading && !accounts.length && <p className="muted">No hay cuentas.</p>}
    </div>
  );
}
