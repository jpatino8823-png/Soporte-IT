import { useTechProfile } from './techProfile';
import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { BUSINESS, fmtDate, waLink } from './config';
import { client, type WorkOrder } from './data';
import { buildWorkOrderPdf, loadPdfLogo, loadSignatureImage } from './pdf';
import { RESULT_LABEL, detailRows, fmtDay, orderSummary, parseMaterials, parseTasks } from './workOrderTypes';

const Row = ({ k, v }: { k: string; v?: string | null }) =>
  v && v.trim() ? (
    <tr>
      <td className="wo-k">
        <strong>{k}</strong>
      </td>
      <td>{v}</td>
    </tr>
  ) : null;

// Orden de trabajo lista para ver, imprimir o enviar. La ve el técnico (puede enviarla) y el cliente (solo verla / PDF).
export default function WorkOrderView({
  order,
  canSend,
  onClose,
}: {
  order: WorkOrder;
  /** Solo el técnico puede enviarla al cliente. */
  canSend: boolean;
  onClose: () => void;
}) {
  const tp = useTechProfile();
  const [sentAt, setSentAt] = useState(order.sentAt ?? null);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState('');
  const [error, setError] = useState('');

  useEffect(() => setSentAt(order.sentAt ?? null), [order.sentAt]);

  // Al imprimir solo debe salir la orden: se oculta el resto de la app (ver "print-pre" en styles.css).
  useEffect(() => {
    document.body.classList.add('print-pre');
    return () => document.body.classList.remove('print-pre');
  }, []);

  const tasks = parseTasks(order.tasks).filter((t) => t.done);
  const materials = parseMaterials(order.materials);
  const details = detailRows(order);
  const fileName = `Orden-${order.number}.pdf`;

  // PDF protegido contra modificaciones (como las cotizaciones). Las firmas se incrustan como imagen.
  const makePdf = async (): Promise<File> => {
    const [logo, techSig, clientSig] = await Promise.all([
      loadPdfLogo(),
      loadSignatureImage(order.techSignature),
      loadSignatureImage(order.clientSignature),
    ]);
    const blob = buildWorkOrderPdf({
      number: order.number,
      serviceLabel: order.serviceLabel,
      quoteNumber: order.quoteNumber,
      serviceDate: order.serviceDate ? fmtDay(order.serviceDate) : fmtDate(order.createdAt),
      arrivalTime: order.arrivalTime,
      departureTime: order.departureTime,
      clientName: order.clientName,
      phone: order.clientPhone,
      email: order.clientEmail,
      address: order.address,
      technician: order.technicianName,
      equipment: order.equipment,
      problem: order.problem,
      diagnosis: order.diagnosis,
      tasks: tasks.map((t) => t.label),
      details,
      materials,
      result: order.result ? RESULT_LABEL[order.result] : null,
      recommendations: order.recommendations,
      warrantyDays: order.warrantyDays,
      clientSigner: order.clientSigner,
      techSignature: techSig,
      clientSignature: clientSig,
      logo,
    });
    return new File([blob], fileName, { type: 'application/pdf' });
  };

  const download = (file: File) => {
    const url = URL.createObjectURL(file);
    const a = document.createElement('a');
    a.href = url;
    a.download = file.name;
    document.body.appendChild(a);
    a.click();
    a.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 10_000);
  };

  // Marca la orden como enviada (desde ese momento el cliente la ve en su solicitud) y le avisa dentro de la app.
  const markSent = async () => {
    if (sentAt) return;
    const when = new Date().toISOString();
    const { errors } = await client.models.WorkOrder.update({ id: order.id, sentAt: when });
    if (errors?.length) throw new Error(errors[0].message);
    setSentAt(when);
    if (order.ticketId && order.ticketOwner) {
      try {
        await client.models.Notice.create({
          ticketId: order.ticketId,
          ticketOwner: order.ticketOwner,
          kind: 'ORDEN',
          title: `Orden de trabajo ${order.number}`,
          message: `${order.serviceLabel}. Ya puedes ver la constancia del trabajo realizado.`,
          read: false,
        });
      } catch (e) {
        console.warn('No se pudo crear el aviso para el cliente', e);
      }
    }
  };

  const run = async (fn: () => Promise<void>) => {
    if (busy) return;
    setBusy(true);
    setMsg('');
    setError('');
    try {
      await fn();
    } catch (e) {
      console.error(e);
      setError(e instanceof Error ? e.message : 'No se pudo completar la acción.');
    } finally {
      setBusy(false);
    }
  };

  // En celulares se abre el menú de compartir con el PDF adjunto; en PC se descarga y se abre el chat / correo con el mensaje.
  const send = (channel: 'whatsapp' | 'mail') =>
    run(async () => {
      const file = await makePdf();
      const subject = `Orden de trabajo ${order.number} - ${BUSINESS.name}`;
      const nav = navigator as Navigator & { canShare?: (d: ShareData) => boolean };
      if (nav.canShare?.({ files: [file] })) {
        try {
          await navigator.share({ files: [file], title: subject, text: orderSummary(order) });
          await markSent();
          setMsg('PDF compartido ✓');
          return;
        } catch (e) {
          if ((e as Error).name === 'AbortError') return; // el usuario cerró el menú de compartir
        }
      }
      if (channel === 'whatsapp' && !order.clientPhone) throw new Error('Esta orden no tiene teléfono del cliente.');
      if (channel === 'mail' && !order.clientEmail) throw new Error('Esta orden no tiene correo del cliente.');
      download(file);
      if (channel === 'whatsapp') window.open(waLink(order.clientPhone ?? '', orderSummary(order)), '_blank');
      else
        window.location.href = `mailto:${order.clientEmail}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(orderSummary(order))}`;
      await markSent();
      setMsg(`Se descargó el PDF (${file.name}). Adjúntalo en el mensaje que se abrió.`);
    });

  const onlyApp = () =>
    run(async () => {
      await markSent();
      setMsg('Enviada ✓ El cliente ya puede verla en su solicitud.');
    });

  const savePdf = () =>
    run(async () => {
      download(await makePdf());
    });

  return createPortal(
    <div className="modal-bg">
      <div className="modal">
        <div className="print-area wo-doc">
          <div className="quote-head">
            <div>
              <h2 style={{ margin: 0 }}>{BUSINESS.name}</h2>
              <div className="muted">{BUSINESS.service}</div>
              <div className="muted">Técnico: {tp.name} · WhatsApp: {tp.whatsapp}</div>
            </div>
            <div style={{ textAlign: 'right' }}>
              <h2 style={{ margin: 0 }}>ORDEN DE TRABAJO</h2>
              <div>{order.number}</div>
              <div className="muted">{order.serviceDate ? fmtDay(order.serviceDate) : fmtDate(order.createdAt)}</div>
            </div>
          </div>

          <h3>Cliente</h3>
          <table className="wo-table">
            <tbody>
              <Row k="Nombre" v={order.clientName} />
              <Row k="Contacto" v={[order.clientPhone, order.clientEmail].filter(Boolean).join('  ·  ')} />
              <Row k="Dirección" v={order.address} />
            </tbody>
          </table>

          <h3>Servicio</h3>
          <table className="wo-table">
            <tbody>
              <Row k="Tipo de servicio" v={order.serviceLabel} />
              <Row k="Cotización aprobada" v={order.quoteNumber} />
              <Row
                k="Horario"
                v={[order.arrivalTime ? `Llegada ${order.arrivalTime}` : '', order.departureTime ? `Salida ${order.departureTime}` : '']
                  .filter(Boolean)
                  .join('   ')}
              />
              <Row k="Técnico" v={order.technicianName} />
              <Row k="Equipo atendido" v={order.equipment} />
              <Row k="Problema reportado" v={order.problem} />
              <Row k="Diagnóstico" v={order.diagnosis} />
            </tbody>
          </table>

          {tasks.length > 0 && (
            <>
              <h3>Trabajos realizados</h3>
              <ul className="wo-tasks">
                {tasks.map((t, i) => (
                  <li key={i}>
                    <span aria-hidden="true">✔</span> {t.label}
                  </li>
                ))}
              </ul>
            </>
          )}

          {details.length > 0 && (
            <>
              <h3>Datos del servicio</h3>
              <table className="wo-table">
                <tbody>
                  {details.map((r) => (
                    <Row key={r.label} k={r.label} v={r.value} />
                  ))}
                </tbody>
              </table>
            </>
          )}

          {materials.length > 0 && (
            <>
              <h3>Materiales y repuestos utilizados</h3>
              <table className="wo-table">
                <tbody>
                  {materials.map((m, i) => (
                    <tr key={i}>
                      <td>{m.description}</td>
                      <td style={{ width: 70, textAlign: 'right' }}>{m.qty ? `x${m.qty}` : ''}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </>
          )}

          <h3>Resultado</h3>
          <table className="wo-table">
            <tbody>
              <Row k="Estado" v={order.result ? RESULT_LABEL[order.result] : ''} />
              <Row k="Recomendaciones" v={order.recommendations} />
              <Row k="Garantía" v={order.warrantyDays ? `${order.warrantyDays} días de garantía sobre la mano de obra realizada.` : ''} />
            </tbody>
          </table>

          <p className="muted wo-note">Con su firma, el cliente confirma que el trabajo descrito fue realizado y recibido.</p>
          <div className="pre-sign-row">
            {(
              [
                ['Firma del técnico', order.techSignature, order.technicianName],
                ['Firma del cliente', order.clientSignature, order.clientSigner || order.clientName],
              ] as const
            ).map(([label, sig, name]) => (
              <div className="pre-sign" key={label}>
                {sig ? <img className="pre-sig-img" src={sig} alt={label} /> : <div style={{ height: 70 }} />}
                <div className="pre-sign-line">{label}</div>
                {name && <div className="muted" style={{ fontSize: 12 }}>{name}</div>}
              </div>
            ))}
          </div>
        </div>

        <div className="no-print" style={{ marginTop: 16 }}>
          {canSend && !order.clientSignature && (
            <p className="muted" style={{ margin: '0 0 8px' }}>
              ⚠️ Esta orden todavía no tiene la firma del cliente. Puedes firmarla desde "Editar" antes de enviarla.
            </p>
          )}
          {canSend && sentAt && <p style={{ color: 'var(--ok)', margin: '0 0 8px' }}>✓ Enviada {fmtDate(sentAt)}</p>}
          <div className="row" style={{ flexWrap: 'wrap', gap: 8 }}>
            <button disabled={busy} onClick={() => window.print()}>
              🖨️ Imprimir
            </button>
            <button className="ghost" disabled={busy} onClick={() => void savePdf()}>
              {busy ? 'Preparando…' : '📄 Descargar PDF'}
            </button>
            {canSend && (
              <>
                <button className="ghost" disabled={busy} onClick={() => void send('whatsapp')}>
                  💬 WhatsApp
                </button>
                <button className="ghost" disabled={busy} onClick={() => void send('mail')}>
                  ✉️ Correo
                </button>
                {order.ticketOwner && !sentAt && (
                  <button className="ghost" disabled={busy} onClick={() => void onlyApp()}>
                    📲 Enviar a la app del cliente
                  </button>
                )}
              </>
            )}
            <button className="ghost" onClick={onClose}>
              Cerrar
            </button>
          </div>
          {msg && <p style={{ color: 'var(--ok)', margin: '8px 0 0' }}>{msg}</p>}
          {error && (
            <p role="alert" style={{ color: 'var(--bad)', margin: '8px 0 0' }}>
              {error}
            </p>
          )}
        </div>
      </div>
    </div>,
    document.body,
  );
}
