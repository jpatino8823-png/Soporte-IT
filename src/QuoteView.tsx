import { useTechProfile } from './techProfile';
import { useState } from 'react';
import { useBankAccounts, findBankAccount } from './bankAccounts';
import { BUSINESS, CATEGORY_LABEL, KUARA_NUMBER, fmtDate, money } from './config';
import { parseItems, type Quote, type QuoteResponse, type Ticket } from './data';
import { buildQuotePdf, loadPdfLogo } from './pdf';
import { askEmail, emailPdfSafe, isNativeApp } from './sendPdf';
import { KuaraIcon } from './PayIcon';

export default function QuoteView({
  quote,
  ticket,
  canSend = false,
  response,
  onClose,
}: {
  quote: Quote;
  ticket: Ticket;
  /** Solo el técnico puede compartirla con un cliente directo. */
  canSend?: boolean;
  /** Respuesta del cliente (si aceptó por ACH, se adjunta la cuenta elegida). */
  response?: QuoteResponse;
  onClose: () => void;
}) {
  const tp = useTechProfile();
  const items = parseItems(quote.items);
  const { accounts } = useBankAccounts();
  // Cuenta elegida al aceptar por ACH; si aún no hay, la que el técnico adjuntó al crear la cotización.
  const chosenNumber =
    response?.decision === 'ACEPTADA' && response.paymentMethod === 'ACH' && response.bankAccount
      ? response.bankAccount
      : quote.bankAccount || '';
  // Si la cuenta ya no está en la lista (la quitó el técnico) se muestra al menos el número guardado.
  const bankAcc = chosenNumber
    ? (findBankAccount(accounts, chosenNumber) ?? { bank: '—', holder: '—', type: '', number: chosenNumber, email: '' })
    : null;
  const bankText = bankAcc
    ? `Pago por ACH · ${bankAcc.bank}${bankAcc.type ? ` · ${bankAcc.type}` : ''} · N.º ${bankAcc.number} · ${bankAcc.holder}`
    : response?.decision === 'ACEPTADA' && response.paymentMethod === 'KUARA'
      ? `Pago con Kuara · Número Kuara: ${KUARA_NUMBER}`
      : '';

  // Cliente directo (sin cuenta en la app): se comparte por WhatsApp o correo con un resumen de la cotización.
  const summary = () =>
    [
      `${BUSINESS.name} · COTIZACIÓN ${quote.number}`,
      fmtDate(quote.createdAt),
      quote.validUntil ? `Válida hasta: ${quote.validUntil}` : '',
      '',
      ...items.map((it) => `• ${it.description}: ${it.qty} x ${money(it.unitPrice)} = ${money(it.qty * it.unitPrice)}`),
      '',
      `Subtotal: ${money(quote.subtotal)}`,
      `ITBMS: ${money(quote.tax)}`,
      `TOTAL: ${money(quote.total)}`,
      quote.comment ? `\nComentario: ${quote.comment}` : '',
      quote.notes ? `Notas: ${quote.notes}` : '',
      bankText,
      '',
      `Para aceptarla o resolver dudas, escríbenos por WhatsApp: ${tp.whatsapp} (${tp.name})`,
    ]
      .filter((l, i, a) => l !== '' || a[i - 1] !== '')
      .join('\n');

  const makeQuoteBlob = async (): Promise<Blob> => {
      const paymentMethod = bankAcc
        ? ('ACH' as const)
        : response?.decision === 'ACEPTADA' && response.paymentMethod === 'EFECTIVO'
          ? ('EFECTIVO' as const)
          : response?.decision === 'ACEPTADA' && response.paymentMethod === 'KUARA'
            ? ('KUARA' as const)
            : null;
      return buildQuotePdf({
        logo: await loadPdfLogo(),
        number: quote.number,
        createdAt: quote.createdAt,
        validUntil: quote.validUntil,
        clientName: ticket.clientName,
        phone: ticket.clientPhone,
        email: ticket.clientEmail,
        services: [
          ticket.walkIn && ticket.subcategory ? `${CATEGORY_LABEL[ticket.category ?? 'OTRO']} - ${ticket.subcategory}` : ticket.title,
        ],
        items,
        itbmsApplies: !!quote.itbmsApplies,
        subtotal: Number(quote.subtotal ?? 0),
        tax: Number(quote.tax ?? 0),
        total: Number(quote.total ?? 0),
        notes: [quote.comment, quote.notes].filter(Boolean).join('\n'),
        paymentMethod,
        bank: bankAcc ? { bank: bankAcc.bank, holder: bankAcc.holder, type: bankAcc.type, number: bankAcc.number } : null,
      });
  };

  // PDF protegido contra modificaciones (permisos de edición bloqueados). En celulares abre el menú de compartir; en PC lo descarga.
  const [pdfBusy, setPdfBusy] = useState(false);
  const sendProtectedPdf = async () => {
    setPdfBusy(true);
    try {
      const blob = await makeQuoteBlob();
      const file = new File([blob], `Cotizacion-${quote.number}.pdf`, { type: 'application/pdf' });
      if (isNativeApp()) {
        await emailPdfSafe({ blob, filename: file.name, subject: `Cotización ${quote.number}`, body: `Cotización ${quote.number} - ${BUSINESS.name}`, generic: true });
        return;
      }
      const nav = navigator as Navigator & { canShare?: (d: ShareData) => boolean };
      if (nav.canShare?.({ files: [file] })) {
        try {
          await navigator.share({ files: [file], title: `Cotización ${quote.number}` });
          return;
        } catch (e) {
          if ((e as Error).name === 'AbortError') return; // el usuario cerró el menú de compartir
        }
      }
      const url = URL.createObjectURL(file);
      const a = document.createElement('a');
      a.href = url;
      a.download = file.name;
      document.body.appendChild(a);
      a.click();
      a.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 10_000);
    } finally {
      setPdfBusy(false);
    }
  };

  // Envía la cotización en PDF por correo (con el PDF adjunto en la app de Android).
  const [mailBusy, setMailBusy] = useState(false);
  const emailQuote = async () => {
    const to = askEmail(ticket.clientEmail);
    if (to === null) return;
    setMailBusy(true);
    try {
      await emailPdfSafe({
        blob: await makeQuoteBlob(),
        filename: `Cotizacion-${quote.number}.pdf`,
        to,
        subject: `Cotización ${quote.number} - ${BUSINESS.name}`,
        body: `Hola ${ticket.clientName},\n\nAdjunto la cotización ${quote.number} por ${money(quote.total)}.\n\nQuedo atento a tus comentarios.\n${tp.name} · ${BUSINESS.name}\nWhatsApp: ${tp.whatsapp}`,
      });
    } finally {
      setMailBusy(false);
    }
  };

  const shareDirect = (channel: 'whatsapp' | 'mail') => {
    if (channel === 'whatsapp') {
      let phone = (ticket.clientPhone ?? '').replace(/\D/g, '');
      if (phone.length === 8) phone = `507${phone}`; // Panamá
      window.open(`https://wa.me/${phone}?text=${encodeURIComponent(summary())}`, '_blank');
    } else {
      window.location.href = `mailto:${ticket.clientEmail}?subject=${encodeURIComponent(`Cotización ${quote.number}`)}&body=${encodeURIComponent(summary())}`;
    }
  };
  return (
    <div className="modal-bg">
      <div className="modal">
        <div className="print-area">
          <div className="quote-head">
            <div>
              <img src={`${import.meta.env.BASE_URL}logo.svg`} alt={BUSINESS.name} style={{ width: 170, height: 'auto', display: 'block', marginBottom: 4 }} />
              <h2 style={{ margin: 0 }}>{BUSINESS.name}</h2>
              <div className="muted">{BUSINESS.service}</div>
              <div className="muted">Técnico: {tp.name} · WhatsApp: {tp.whatsapp}</div>
            </div>
            <div style={{ textAlign: 'right' }}>
              <h2 style={{ margin: 0 }}>COTIZACIÓN</h2>
              <div>{quote.number}</div>
              <div className="muted">Fecha: {fmtDate(quote.createdAt)}</div>
              {quote.validUntil && <div className="muted">Válida hasta: {quote.validUntil}</div>}
            </div>
          </div>

          <p>
            <strong>Cliente:</strong> {ticket.clientName}
            <br />
            <span className="muted">
              {ticket.clientEmail}
              {ticket.clientPhone ? ` · ${ticket.clientPhone}` : ''}
              {ticket.address ? ` · ${ticket.address}` : ''}
            </span>
            <br />
            <strong>{ticket.walkIn && ticket.subcategory ? 'Servicio' : 'Solicitud'}:</strong>{' '}
            {ticket.walkIn && ticket.subcategory
              ? `${CATEGORY_LABEL[ticket.category ?? 'OTRO']} › ${ticket.subcategory}`
              : ticket.title}
          </p>

          <table>
            <thead>
              <tr>
                <th>Descripción</th>
                <th className="num">Cant.</th>
                <th className="num">Precio</th>
                <th className="num">Importe</th>
              </tr>
            </thead>
            <tbody>
              {items.map((it, i) => (
                <tr key={i}>
                  <td>{it.description}</td>
                  <td className="num">{it.qty}</td>
                  <td className="num">{money(it.unitPrice)}</td>
                  <td className="num">{money(it.qty * it.unitPrice)}</td>
                </tr>
              ))}
            </tbody>
          </table>

          <div className="total-box">
            <div>
              <span>Subtotal</span>
              <span>{money(quote.subtotal)}</span>
            </div>
            <div>
              <span>ITBMS (7%){quote.itbmsApplies ? '' : ' — no aplica'}</span>
              <span>{money(quote.tax)}</span>
            </div>
            <div className="grand">
              <span>Total</span>
              <span>{money(quote.total)}</span>
            </div>
          </div>

          {quote.comment && (
            <p>
              <strong>Comentario:</strong> {quote.comment}
            </p>
          )}

          {bankAcc && (
            <div className="bank-card" style={{ background: '#fff' }}>
              <strong>Pago por ACH — datos de la cuenta</strong>
              <div>Banco: {bankAcc.bank}</div>
              <div>Nombre: {bankAcc.holder}</div>
              {bankAcc.type && <div>Tipo: {bankAcc.type}</div>}
              <div>
                Número: <strong>{bankAcc.number}</strong>
              </div>
              {bankAcc.email && <div className="muted">Correo: {bankAcc.email}</div>}
            </div>
          )}

          {!bankAcc && response?.decision === 'ACEPTADA' && response.paymentMethod === 'KUARA' && (
            <div className="bank-card" style={{ background: '#fff', display: 'flex', gap: 10, alignItems: 'center' }}>
              <KuaraIcon size={36} />
              <div>
                <strong>Pago con Kuara</strong>
                <div>
                  Número Kuara: <strong>{KUARA_NUMBER}</strong>
                </div>
              </div>
            </div>
          )}

          {quote.notes && (
            <p>
              <strong>Notas:</strong> {quote.notes}
            </p>
          )}
        </div>

        <div className="row no-print" style={{ marginTop: 16 }}>
          <button onClick={() => window.print()}>Imprimir / Guardar PDF</button>
          {canSend && (
            <button className="ok" disabled={pdfBusy} onClick={sendProtectedPdf} title="PDF con edición bloqueada, listo para enviar al cliente">
              {pdfBusy ? 'Generando…' : '🔒 PDF protegido'}
            </button>
          )}
          {canSend && (
            <button className="ok" disabled={mailBusy} onClick={() => void emailQuote()} title="Abre el correo con la cotización en PDF adjunta">
              {mailBusy ? 'Preparando…' : '✉️ Enviar PDF por correo'}
            </button>
          )}
          {canSend && ticket.walkIn && (
            <button className="ok" disabled={!ticket.clientPhone} onClick={() => shareDirect('whatsapp')}>
              WhatsApp
            </button>
          )}
          <button className="ghost" onClick={onClose}>
            Cerrar
          </button>
        </div>
      </div>
    </div>
  );
}
