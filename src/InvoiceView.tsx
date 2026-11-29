import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { BUSINESS, RECEIPT, fmtDate, money } from './config';
import { client, parseItems, type Invoice, type Ticket } from './data';
import { buildInvoicePdf, loadPdfLogo } from './pdf';
import { askEmail, emailPdfSafe } from './sendPdf';
import { useTechProfile } from './techProfile';

// Aplica el tamaño de página del recibo solo mientras se imprime (para no afectar la impresión de cotizaciones).
function printReceipt() {
  const style = document.createElement('style');
  style.id = 'receipt-page-style';
  style.textContent = `@page { size: ${RECEIPT.paperWidthMm}mm auto; margin: 0; }`;
  document.head.appendChild(style);
  const cleanup = () => {
    style.remove();
    window.removeEventListener('afterprint', cleanup);
  };
  window.addEventListener('afterprint', cleanup);
  window.print();
}

export default function InvoiceView({
  invoice,
  ticket,
  canSend,
  onClose,
}: {
  invoice: Invoice;
  ticket: Ticket;
  /** Solo el técnico puede enviarla al cliente. */
  canSend: boolean;
  onClose: () => void;
}) {
  const [sentAt, setSentAt] = useState(invoice.sentAt ?? null);
  const [sending, setSending] = useState(false);
  const [mailBusy, setMailBusy] = useState(false);
  const tp = useTechProfile();
  const items = parseItems(invoice.items);

  useEffect(() => setSentAt(invoice.sentAt ?? null), [invoice.sentAt]);

  // Al imprimir solo debe salir la factura, en una sola hoja: se oculta el resto de la app (ver "print-receipt" en styles.css).
  useEffect(() => {
    document.body.classList.add('print-receipt');
    return () => document.body.classList.remove('print-receipt');
  }, []);

  const send = async () => {
    if (!ticket.owner || sending) return;
    setSending(true);
    try {
      const when = new Date().toISOString();
      const { errors } = await client.models.Invoice.update({ id: invoice.id, sentAt: when });
      if (errors?.length) throw new Error(errors[0].message);
      setSentAt(when);
      try {
        await client.models.Notice.create({
          ticketId: ticket.id,
          ticketOwner: ticket.owner,
          kind: 'FACTURA',
          title: `Factura ${invoice.number}`,
          message: `${ticket.title} · Total ${money(invoice.total)}. Ya puedes verla e imprimirla.`,
          read: false,
        });
      } catch (e) {
        console.warn('No se pudo crear el aviso para el cliente', e);
      }
    } catch (e) {
      window.alert(e instanceof Error ? e.message : 'No se pudo enviar la factura.');
    } finally {
      setSending(false);
    }
  };

  // Cliente directo (sin cuenta en la app): se envía por WhatsApp o correo con un resumen de la factura.
  const summary = () =>
    [
      `${BUSINESS.name} · FACTURA NO FISCAL ${invoice.number}`,
      fmtDate(invoice.createdAt),
      '',
      ...items.map((it) => `• ${it.description}: ${it.qty} x ${money(it.unitPrice)} = ${money(it.qty * it.unitPrice)}`),
      '',
      `Subtotal: ${money(invoice.subtotal)}`,
      `ITBMS: ${money(invoice.tax)}`,
      `TOTAL: ${money(invoice.total)}`,
      invoice.paymentMethod ? `Pago: ${invoice.paymentMethod}` : '',
      '',
      'Documento sin validez fiscal. ¡Gracias por su preferencia!',
    ]
      .filter((l, i, a) => l !== '' || a[i - 1] !== '')
      .join('\n');

  const shareDirect = async (channel: 'whatsapp' | 'mail') => {
    if (channel === 'whatsapp') {
      let phone = (ticket.clientPhone ?? '').replace(/\D/g, '');
      if (phone.length === 8) phone = `507${phone}`; // Panamá
      window.open(`https://wa.me/${phone}?text=${encodeURIComponent(summary())}`, '_blank');
    } else {
      window.location.href = `mailto:${ticket.clientEmail}?subject=${encodeURIComponent(`Factura ${invoice.number}`)}&body=${encodeURIComponent(summary())}`;
    }
    if (!sentAt) {
      const when = new Date().toISOString();
      const { errors } = await client.models.Invoice.update({ id: invoice.id, sentAt: when });
      if (!errors?.length) setSentAt(when);
    }
  };

  // Envía la factura en PDF por correo (con el PDF adjunto en la app de Android).
  const emailInvoice = async () => {
    const to = askEmail(ticket.clientEmail);
    if (to === null) return;
    setMailBusy(true);
    try {
      const blob = buildInvoicePdf({
        logo: await loadPdfLogo(),
        number: invoice.number,
        createdAt: invoice.createdAt,
        clientName: ticket.clientName,
        phone: ticket.clientPhone,
        email: to,
        items,
        itbmsApplies: !!invoice.itbmsApplies,
        subtotal: Number(invoice.subtotal ?? 0),
        tax: Number(invoice.tax ?? 0),
        total: Number(invoice.total ?? 0),
        paymentMethod: invoice.paymentMethod,
        notes: invoice.notes,
      });
      const ok = await emailPdfSafe({
        blob,
        filename: `Factura-${invoice.number}.pdf`,
        to,
        subject: `Factura ${invoice.number} - ${BUSINESS.name}`,
        body: `Hola ${ticket.clientName},\n\nAdjunto la factura ${invoice.number} por ${money(invoice.total)}.\nDocumento sin validez fiscal. ¡Gracias por su preferencia!\n\n${tp.name} · ${BUSINESS.name}\nWhatsApp: ${tp.whatsapp}`,
      });
      if (ok && !sentAt) {
        const when = new Date().toISOString();
        const { errors } = await client.models.Invoice.update({ id: invoice.id, sentAt: when });
        if (!errors?.length) setSentAt(when);
      }
    } finally {
      setMailBusy(false);
    }
  };

  const sidePad = (RECEIPT.paperWidthMm - RECEIPT.printWidthMm) / 2;

  // Se dibuja directamente en <body> (portal) para poder ocultar el resto de la app al imprimir.
  return createPortal(
    <div className="modal-bg">
      <div className="modal" style={{ maxWidth: 360 }}>
        <div
          className="print-area receipt"
          style={{
            width: `${RECEIPT.paperWidthMm}mm`,
            padding: `4mm ${sidePad}mm`,
            lineHeight: RECEIPT.lineHeight,
            ['--receipt-w' as string]: `${RECEIPT.paperWidthMm}mm`,
            ['--receipt-pad' as string]: `${sidePad}mm`,
          }}
        >
          <div className="r-center">
            <img src={`${import.meta.env.BASE_URL}logo.svg`} alt={BUSINESS.name} style={{ width: '70%', maxWidth: 220, height: 'auto' }} />
          </div>
          <div className="r-sep" />
          <div className="r-center r-bold">FACTURA NO FISCAL</div>
          <div className="r-center">{invoice.number}</div>
          <div className="r-center">{fmtDate(invoice.createdAt)}</div>
          <div className="r-sep" />
          <div>
            <span className="r-bold">Cliente:</span> {ticket.clientName}
          </div>
          {ticket.clientPhone && <div>Tel: {ticket.clientPhone}</div>}
          <div className="r-sep" />
          {items.map((it, i) => (
            <div key={i} className="r-item">
              <div>{it.description}</div>
              <div className="r-line">
                <span>
                  {it.qty} x {money(it.unitPrice)}
                </span>
                <span>{money(it.qty * it.unitPrice)}</span>
              </div>
            </div>
          ))}
          <div className="r-sep" />
          <div className="r-line">
            <span>Subtotal</span>
            <span>{money(invoice.subtotal)}</span>
          </div>
          <div className="r-line">
            <span>ITBMS 7%{invoice.itbmsApplies ? '' : ' (n/a)'}</span>
            <span>{money(invoice.tax)}</span>
          </div>
          <div className="r-line r-bold r-total">
            <span>TOTAL</span>
            <span>{money(invoice.total)}</span>
          </div>
          {invoice.paymentMethod && <div>Pago: {invoice.paymentMethod}</div>}
          {invoice.notes && <div style={{ marginTop: 4 }}>{invoice.notes}</div>}
          <div className="r-sep" />
          <div className="r-center">¡Gracias por su preferencia!</div>
          <div className="r-center r-small">Documento sin validez fiscal</div>
        </div>

        <div className="row no-print" style={{ marginTop: 16 }}>
          <button onClick={printReceipt}>Imprimir</button>
          {canSend && !ticket.walkIn && (
            <button className="ok" disabled={sending} onClick={send}>
              {sending ? 'Enviando…' : sentAt ? 'Reenviar al cliente' : 'Enviar al cliente'}
            </button>
          )}
          {canSend && (
            <button className="ok" disabled={mailBusy} onClick={() => void emailInvoice()} title="Abre el correo con la factura en PDF adjunta">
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
        {canSend && sentAt && (
          <p className="muted no-print" style={{ marginBottom: 0 }}>
            {ticket.walkIn ? 'Compartida con el cliente' : 'Enviada al cliente'}: {fmtDate(sentAt)}
          </p>
        )}
      </div>
    </div>,
    document.body,
  );
}
