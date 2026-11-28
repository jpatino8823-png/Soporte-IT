import { useEffect, useState } from 'react';
import { useBankAccounts } from './bankAccounts';
import { KUARA_NUMBER, money } from './config';
import { client, type Quote, type Ticket } from './data';
import { uploadProof } from './photos';
import { KuaraIcon } from './PayIcon';

type Method = 'EFECTIVO' | 'ACH' | 'KUARA';

// El cliente indica cómo va a pagar antes de aceptar. Efectivo aprueba al instante;
// ACH exige la foto del comprobante y, al enviarla, la cotización queda aprobada.
export default function QuoteAccept({
  quote,
  ticket,
  isTech = false,
  onDone,
  onCancel,
}: {
  quote: Quote;
  ticket: Ticket;
  /** El técnico registra el pago sin necesidad de foto del comprobante. */
  isTech?: boolean;
  onDone: () => void;
  onCancel: () => void;
}) {
  const { accounts: bankAccounts } = useBankAccounts();
  const [method, setMethod] = useState<Method | null>(null);
  const [bank, setBank] = useState(quote.bankAccount ?? '');
  // Si el técnico ya adjuntó una cuenta a la cotización, no se vuelve a mostrar la lista de cuentas.
  const attached = !!quote.bankAccount;
  const attachedAcc = bankAccounts.find((a) => a.number === quote.bankAccount);
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!file) {
      setPreview('');
      return;
    }
    const url = URL.createObjectURL(file);
    setPreview(url);
    return () => URL.revokeObjectURL(url);
  }, [file]);

  const canConfirm = !!method && (method !== 'ACH' || (!!bank && (isTech || !!file))) && !busy;

  const confirm = async () => {
    if (!method || !ticket.owner) return;
    if (method === 'ACH' && !bank) {
      setError('Elige la cuenta a la que se hará la transferencia.');
      return;
    }
    if (method === 'ACH' && !file && !isTech) {
      setError('Adjunta la foto del comprobante ACH para continuar.');
      return;
    }
    setBusy(true);
    setError('');
    try {
      const proofPath = method === 'ACH' && file ? await uploadProof(file, { id: ticket.id, owner: ticket.owner }) : undefined;
      const { errors } = await client.models.QuoteResponse.create({
        quoteId: quote.id,
        ticketId: ticket.id,
        ticketOwner: ticket.owner,
        decision: 'ACEPTADA',
        paymentMethod: method,
        proofPath,
        bankAccount: method === 'ACH' ? bank : undefined,
      });
      if (errors?.length) throw new Error(errors[0].message);
      onDone();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'No se pudo aceptar la cotización.');
      setBusy(false);
    }
  };

  return (
    <div className="card" style={{ marginTop: 10, background: '#f7fafd' }}>
      <strong>
        Aceptar {quote.number} · {money(quote.total)}
      </strong>
      <p className="muted" style={{ margin: '6px 0' }}>
        {ticket.walkIn ? '¿Cómo paga el cliente?' : '¿Cómo vas a pagar?'}
      </p>
      <div className="row">
        <button className={`fx-pay ${method === 'EFECTIVO' ? 'on' : 'ghost'}`} disabled={busy} onClick={() => setMethod('EFECTIVO')}>
          💵 Efectivo
        </button>
        <button className={`fx-pay ${method === 'ACH' ? 'on' : 'ghost'}`} disabled={busy} onClick={() => setMethod('ACH')}>
          🏦 ACH
        </button>
        <button className={`fx-pay ${method === 'KUARA' ? 'on' : 'ghost'}`} disabled={busy} onClick={() => setMethod('KUARA')}>
          <KuaraIcon size={16} /> Kuara
        </button>
      </div>

      {method === 'EFECTIVO' && (
        <p className="muted" style={{ marginBottom: 0 }}>
          {ticket.walkIn
            ? 'Pago en efectivo. La cotización se aprobará al confirmar.'
            : 'Pagas en efectivo al técnico. La cotización se aprobará al confirmar.'}
        </p>
      )}

      {method === 'KUARA' && (
        <div style={{ marginTop: 10 }}>
          <div className="bank-card" style={{ background: '#fff', display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap' }}>
            <KuaraIcon size={36} />
            <div style={{ flex: 1, minWidth: 140 }}>
              <strong>Pago con Kuara</strong>
              <div>
                Número Kuara: <strong>{KUARA_NUMBER}</strong>
              </div>
            </div>
            <button type="button" className="ghost" onClick={() => navigator.clipboard?.writeText(KUARA_NUMBER).catch(() => undefined)}>
              Copiar
            </button>
          </div>
          <p className="muted" style={{ marginBottom: 0 }}>
            {ticket.walkIn
              ? 'Pago con Kuara. La cotización se aprobará al confirmar.'
              : 'Envía el pago por Kuara a ese número. La cotización se aprobará al confirmar.'}
          </p>
        </div>
      )}

      {method === 'ACH' && attached && (
        <p className="muted" style={{ marginTop: 10 }}>
          Se usará la cuenta ACH incluida en la cotización{attachedAcc ? `: ${attachedAcc.bank} · ${attachedAcc.number}` : ''}.
        </p>
      )}

      {method === 'ACH' && !attached && (
        <div style={{ marginTop: 10 }}>
          <p style={{ margin: '0 0 6px', fontWeight: 600 }}>Elige la cuenta a la que se hará la transferencia ACH:</p>
          {bankAccounts.map((a) => (
            <div
              key={a.number}
              className={`bank-card${bank === a.number ? ' selected' : ''}`}
              onClick={() => setBank(a.number)}
              style={{ cursor: 'pointer' }}
            >
              <label style={{ display: 'flex', gap: 8, alignItems: 'center', margin: 0, cursor: 'pointer' }}>
                <input
                  type="radio"
                  name="bank-account"
                  checked={bank === a.number}
                  onChange={() => setBank(a.number)}
                  style={{ width: 'auto' }}
                />
                <strong>{a.bank}</strong>
                {bank === a.number && <span className="pill ACEPTADA">Elegida</span>}
              </label>
              <div>Nombre: {a.holder}</div>
              {a.type && <div>Tipo: {a.type}</div>}
              <div className="row" style={{ gap: 8 }}>
                <span>
                  Número: <strong>{a.number}</strong>
                </span>
                <button
                  type="button"
                  className="ghost"
                  onClick={(e) => {
                    e.stopPropagation();
                    navigator.clipboard?.writeText(a.number).catch(() => undefined);
                  }}
                >
                  Copiar
                </button>
              </div>
              {a.email && <div className="muted">Correo: {a.email}</div>}
            </div>
          ))}
        </div>
      )}

      {method === 'ACH' && (
        <div style={{ marginTop: 10 }}>
          <p className="muted" style={{ margin: '0 0 6px' }}>
            {isTech
              ? 'La foto del comprobante es opcional. La cuenta elegida se adjunta a la cotización.'
              : 'Adjunta la foto del comprobante de la transferencia ACH. Al enviarla, la cotización se aprueba.'}
          </p>
          <div className="row">
            <label className="cam-btn" style={{ margin: 0 }}>
              🖼️ Elegir foto
              <input type="file" accept="image/*" hidden disabled={busy} onChange={(e) => setFile(e.target.files?.[0] ?? null)} />
            </label>
            <label className="cam-btn" style={{ margin: 0 }}>
              📷 Cámara
              <input
                type="file"
                accept="image/*"
                capture="environment"
                hidden
                disabled={busy}
                onChange={(e) => setFile(e.target.files?.[0] ?? null)}
              />
            </label>
          </div>
          {preview && <img className="photo-thumb" src={preview} alt="Comprobante ACH" style={{ maxWidth: 160, marginTop: 8 }} />}
          {!file && !isTech && <p className="muted" style={{ margin: '6px 0 0' }}>Falta la foto del comprobante.</p>}
        </div>
      )}

      {error && <p style={{ color: 'var(--bad)' }}>{error}</p>}
      <div className="row" style={{ marginTop: 12 }}>
        <button className="ok" disabled={!canConfirm} onClick={confirm}>
          {busy ? 'Enviando…' : method === 'ACH' ? (isTech && !file ? 'Confirmar y adjuntar cuenta' : 'Enviar comprobante y aceptar') : 'Confirmar y aceptar'}
        </button>
        <button className="ghost" disabled={busy} onClick={onCancel}>
          Cancelar
        </button>
      </div>
    </div>
  );
}
