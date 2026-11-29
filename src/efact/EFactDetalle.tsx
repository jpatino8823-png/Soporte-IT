import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { BUSINESS, QUOTE_PAYMENT_LABEL, waLink } from '../config';
import { client, type FeCliente, type FeEmpresa, type FeFactura, type FeFacturaItem } from '../data';
import { listAll } from '../approvedQuotes';
import { buildEFacturaPdf, loadPdfLogo } from '../pdf';
import { ETIQUETA_TASA, dinero, type Tasa } from './itbms';
import { validEmail } from './sources';
import { askEmail, emailPdfSafe, isNativeApp } from '../sendPdf';

const ESTADO: Record<string, string> = { BORRADOR: 'Borrador', ENVIADA: 'Enviada', AUTORIZADA: 'Autorizada', RECHAZADA: 'Rechazada', ANULADA: 'Anulada' };
const TIPO: Record<string, string> = { CONTRIBUYENTE: 'Contribuyente', CONSUMIDOR_FINAL: 'Consumidor final', EXTRANJERO: 'Extranjero' };

const PAGO = QUOTE_PAYMENT_LABEL;

const fmt = (iso: string) => new Date(iso).toLocaleString('es-PA', { dateStyle: 'medium', timeStyle: 'short' });

// Ver, imprimir, enviar (WhatsApp / correo / PDF) y eliminar un comprobante auxiliar emitido.
export default function EFactDetalle({ factura, onClose, onEliminada }: { factura: FeFactura; onClose: () => void; onEliminada: (id: string) => void }) {
  const [items, setItems] = useState<FeFacturaItem[]>([]);
  const [cliente, setCliente] = useState<FeCliente | null>(null);
  const [empresa, setEmpresa] = useState<FeEmpresa | null>(null);
  const [cargando, setCargando] = useState(true);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [aviso, setAviso] = useState('');

  useEffect(() => {
    let vivo = true;
    (async () => {
      try {
        const [its, cli, emp] = await Promise.all([
          listAll<FeFacturaItem>((t) => client.models.FeFacturaItem.list({ filter: { facturaId: { eq: factura.id } }, limit: 1000, nextToken: t })),
          client.models.FeCliente.get({ id: factura.clienteId }),
          client.models.FeEmpresa.list(),
        ]);
        if (!vivo) return;
        setItems(its);
        setCliente(cli.data ?? null);
        setEmpresa(emp.data[0] ?? null);
      } catch {
        if (vivo) setError('No se pudo cargar el detalle de la factura. Revisa tu conexión.');
      } finally {
        if (vivo) setCargando(false);
      }
    })();
    return () => {
      vivo = false;
    };
  }, [factura.id, factura.clienteId]);

  // Al imprimir solo debe salir la factura (ver "print-pre" en styles.css).
  useEffect(() => {
    document.body.classList.add('print-pre');
    return () => document.body.classList.remove('print-pre');
  }, []);

  const tasaLabel = (t?: string | null) => ETIQUETA_TASA[(t ?? 'EXENTO') as Tasa] ?? '';
  const nombreCliente = cliente?.nombre ?? 'Cliente';

  const mensaje = `Hola ${nombreCliente}, le comparto su comprobante auxiliar No. ${factura.numero ?? ''} por ${dinero(factura.total)}. ¡Gracias por su preferencia! — ${BUSINESS.name}`;

  const armarPdf = async () =>
    buildEFacturaPdf({
      logo: await loadPdfLogo(),
      numero: factura.numero ?? '',
      fecha: factura.fecha,
      estado: factura.estado,
      formaPago: factura.formaPago ? PAGO[factura.formaPago] : null,
      emisor: empresa ? { razonSocial: empresa.razonSocial, ruc: empresa.ruc, dv: empresa.dv, direccion: empresa.direccion, telefono: empresa.telefono, correo: empresa.correo } : null,
      receptor: {
        nombre: nombreCliente,
        tipo: cliente?.tipoReceptor ? TIPO[cliente.tipoReceptor] : null,
        ruc: cliente?.ruc,
        dv: cliente?.dv,
        correo: cliente?.correo,
        telefono: cliente?.telefono,
      },
      items: items.map((it) => ({
        descripcion: it.descripcion,
        cantidad: it.cantidad,
        precioUnitario: it.precioUnitario,
        descuento: it.descuento ?? 0,
        tasaLabel: tasaLabel(it.tasaItbms),
        totalLinea: it.totalLinea,
      })),
      subtotal: factura.subtotal,
      descuento: factura.descuentoTotal ?? 0,
      itbms: factura.itbmsTotal,
      total: factura.total,
    });

  // El PDF se deja listo apenas carga el detalle: en iPhone el menú de compartir solo abre si se pide justo al tocar el botón.
  const [pdfFile, setPdfFile] = useState<File | null>(null);
  useEffect(() => {
    if (cargando) return;
    let vivo = true;
    armarPdf()
      .then((b) => vivo && setPdfFile(new File([b], `Comprobante-auxiliar-${factura.numero}.pdf`, { type: 'application/pdf' })))
      .catch(() => undefined);
    return () => {
      vivo = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cargando]);

  const descargar = (file: File) => {
    const url = URL.createObjectURL(file);
    const a = document.createElement('a');
    a.href = url;
    a.download = file.name;
    document.body.appendChild(a);
    a.click();
    a.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 10_000);
  };

  // Envía el PDF. En celulares abre el menú de compartir con el PDF adjunto (se elige WhatsApp o Correo).
  // Si el equipo no puede compartir archivos (PC), descarga el PDF y abre WhatsApp / correo con el mensaje para adjuntarlo.
  const enviar = async (canal: 'whatsapp' | 'mail' | 'pdf') => {
    setError('');
    setAviso('');
    setBusy(true);
    try {
      const file = pdfFile ?? new File([await armarPdf()], `Comprobante-auxiliar-${factura.numero}.pdf`, { type: 'application/pdf' });
      if (canal === 'mail') {
        const to = askEmail(cliente?.correo);
        if (to === null) return;
        const ok = await emailPdfSafe({ blob: file, filename: file.name, to, subject: `Comprobante auxiliar ${factura.numero} - ${BUSINESS.name}`, body: mensaje });
        if (ok) setAviso('Correo listo con el PDF adjunto.');
        return;
      }
      if (isNativeApp()) {
        await emailPdfSafe({ blob: file, filename: file.name, subject: `Comprobante auxiliar ${factura.numero}`, body: mensaje, generic: true }); // app de Android: menú de compartir con el PDF
        return;
      }
      const nav = navigator as Navigator & { canShare?: (d: ShareData) => boolean };
      if (nav.canShare?.({ files: [file] })) {
        try {
          await navigator.share({ files: [file], title: `Comprobante auxiliar ${factura.numero}`, text: mensaje });
          return;
        } catch (e) {
          if ((e as Error).name === 'AbortError') return;
        }
      }
      descargar(file);
      if (canal === 'whatsapp') {
        let tel = cliente?.telefono ?? '';
        if (tel.replace(/\D/g, '').length < 8) tel = window.prompt('Número de WhatsApp del cliente (8 dígitos de Panamá o con código de país):', tel) ?? '';
        if (tel.replace(/\D/g, '').length >= 8) window.open(waLink(tel, mensaje), '_blank');
        setAviso('El PDF se descargó: adjúntalo en la conversación de WhatsApp.');
      } else if (canal === 'mail') {
        let correo = cliente?.correo ?? '';
        if (!validEmail(correo)) correo = window.prompt('Correo del cliente:', correo) ?? '';
        if (validEmail(correo)) window.location.href = `mailto:${correo.trim()}?subject=${encodeURIComponent(`Comprobante auxiliar ${factura.numero}`)}&body=${encodeURIComponent(mensaje)}`;
        setAviso('El PDF se descargó: adjúntalo en el correo.');
      }
    } catch {
      setError('No se pudo generar el PDF.');
    } finally {
      setBusy(false);
    }
  };

  const eliminar = async () => {
    const fiscal = factura.estado === 'AUTORIZADA' && !factura.simulado;
    const aviso = fiscal
      ? `La factura ${factura.numero} fue AUTORIZADA por la DGI y tiene validez fiscal.\nBorrarla aquí NO la anula ante la DGI (para eso se usa una nota de crédito) y su número podría repetirse.\n\n¿Eliminarla de todos modos?`
      : `¿Eliminar la factura ${factura.numero}? Esta acción no se puede deshacer.`;
    if (!window.confirm(aviso)) return;
    setBusy(true);
    setError('');
    try {
      const lista = await listAll<FeFacturaItem>((t) => client.models.FeFacturaItem.list({ filter: { facturaId: { eq: factura.id } }, limit: 1000, nextToken: t }));
      const res = await Promise.all(lista.map((it) => client.models.FeFacturaItem.delete({ id: it.id })));
      const fallo = res.find((r) => r.errors?.length);
      if (fallo) throw new Error(fallo.errors?.[0]?.message ?? 'No se pudieron borrar los productos de la factura.');
      const del = await client.models.FeFactura.delete({ id: factura.id });
      if (del.errors?.length) throw new Error(del.errors[0].message);
      onEliminada(factura.id);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'No se pudo eliminar la factura.');
      setBusy(false);
    }
  };

  return createPortal(
    <div className="modal-bg">
      <div className="modal">
        <div className="print-area ef-doc">
          <div className="quote-head">
            <div>
              <img src={`${import.meta.env.BASE_URL}logo.svg`} alt={BUSINESS.name} style={{ width: 170, height: 'auto', display: 'block', marginBottom: 4 }} />
              {empresa ? (
                <>
                  <strong>{empresa.razonSocial}</strong>
                  <div className="muted">
                    RUC {empresa.ruc} DV {empresa.dv}
                  </div>
                  {empresa.direccion && <div className="muted">{empresa.direccion}</div>}
                </>
              ) : (
                <strong>{BUSINESS.name}</strong>
              )}
            </div>
            <div style={{ textAlign: 'right' }}>
              <h2 style={{ margin: 0 }}>COMPROBANTE AUXILIAR</h2>
              <div>No. {factura.numero}</div>
              <div className="muted">{fmt(factura.fecha)}</div>
              <div style={{ marginTop: 4 }}>
                <span className={`ef-st ${factura.estado ?? ''}`}>{ESTADO[factura.estado ?? ''] ?? factura.estado}</span>
              </div>
            </div>
          </div>

          {cargando ? (
            <p className="muted">Cargando…</p>
          ) : (
            <>
              <p>
                <strong>Cliente:</strong> {nombreCliente}
                <br />
                <span className="muted">
                  {[cliente?.tipoReceptor ? TIPO[cliente.tipoReceptor] : '', cliente?.ruc ? `RUC/Cédula ${cliente.ruc}${cliente.dv ? ` DV ${cliente.dv}` : ''}` : '', cliente?.telefono, cliente?.correo]
                    .filter(Boolean)
                    .join(' · ')}
                </span>
              </p>
              <div style={{ overflowX: 'auto' }}>
                <table className="ef-resp ef-doc-table">
                  <thead>
                    <tr>
                      <th>Descripción</th>
                      <th className="num">Cant.</th>
                      <th className="num">Precio</th>
                      <th className="num">ITBMS</th>
                      <th className="num">Total</th>
                    </tr>
                  </thead>
                  <tbody>
                    {items.map((it) => (
                      <tr key={it.id}>
                        <td className="ef-main">
                          {it.descripcion}
                          {(it.descuento ?? 0) > 0 && <div className="muted">Descuento {dinero(it.descuento)}</div>}
                        </td>
                        <td className="num" data-label="Cant.">{it.cantidad}</td>
                        <td className="num" data-label="Precio">{dinero(it.precioUnitario)}</td>
                        <td className="num" data-label="ITBMS">{tasaLabel(it.tasaItbms)}</td>
                        <td className="num ef-num" data-label="Total">{dinero(it.totalLinea)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <div className="total-box">
                <div>
                  <span>Subtotal</span>
                  <span>{dinero(factura.subtotal)}</span>
                </div>
                {(factura.descuentoTotal ?? 0) > 0 && (
                  <div>
                    <span>Descuentos</span>
                    <span>{dinero(factura.descuentoTotal)}</span>
                  </div>
                )}
                <div>
                  <span>ITBMS</span>
                  <span>{dinero(factura.itbmsTotal)}</span>
                </div>
                <div className="grand">
                  <span>Total</span>
                  <span>{dinero(factura.total)}</span>
                </div>
              </div>
              {factura.formaPago && (
                <p className="ef-pago">
                  <strong>Forma de pago:</strong> {PAGO[factura.formaPago] ?? factura.formaPago}
                </p>
              )}
              {factura.errorPac && (
                <p style={{ color: 'var(--bad)' }}>
                  <strong>Motivo del rechazo:</strong> {factura.errorPac}
                </p>
              )}
            </>
          )}
        </div>

        {error && (
          <p role="alert" className="no-print" style={{ color: 'var(--bad)' }}>
            {error}
          </p>
        )}
        {aviso && (
          <p className="no-print muted" role="status">
            {aviso}
          </p>
        )}
        <div className="row no-print ef-actions" style={{ marginTop: 16 }}>
          <button onClick={() => window.print()} disabled={cargando}>
            Imprimir
          </button>
          <button className="ok" onClick={() => enviar('pdf')} disabled={cargando || busy}>
            {busy ? 'Un momento…' : 'Compartir PDF'}
          </button>
          <button className="ok" onClick={() => enviar('whatsapp')} disabled={cargando || busy}>
            WhatsApp
          </button>
          <button className="ok" onClick={() => enviar('mail')} disabled={cargando || busy}>
            Correo
          </button>
          <button className="bad" onClick={eliminar} disabled={cargando || busy}>
            Eliminar
          </button>
          <button className="ghost" onClick={onClose}>
            Cerrar
          </button>
        </div>
      </div>
    </div>,
    document.body,
  );
}
