import { useEffect, useState } from 'react';
import { BUSINESS, waLink } from './config';
import { DEFAULT_BUSINESS_NAME } from './techProfileStore';
import { saveTechProfile, useTechProfile } from './techProfile';

// Módulo del técnico: nombre y WhatsApp que ven los clientes y que salen en cotizaciones, preinspecciones y órdenes de trabajo.
export default function TechProfileEditor({ onBack }: { onBack: () => void }) {
  const profile = useTechProfile();
  const [name, setName] = useState(profile.name);
  const [whatsapp, setWhatsapp] = useState(profile.whatsapp);
  const [business, setBusiness] = useState(profile.business);
  const [dirty, setDirty] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [saved, setSaved] = useState(false);

  // Si el perfil llega de la base de datos después de abrir la pantalla, se muestra (mientras no se haya empezado a editar).
  useEffect(() => {
    if (!dirty) {
      setName(profile.name);
      setWhatsapp(profile.whatsapp);
      setBusiness(profile.business);
    }
  }, [profile, dirty]);

  const changed = name.trim() !== profile.name || whatsapp.trim() !== profile.whatsapp || business.trim() !== profile.business;

  const save = async () => {
    setBusy(true);
    setError('');
    setSaved(false);
    try {
      await saveTechProfile({ name, whatsapp, business });
      setDirty(false);
      setSaved(true);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'No se pudo guardar el perfil.');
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
        <h2 style={{ margin: 0 }}>👤 Mi perfil</h2>
        <p className="muted" style={{ margin: '6px 0 12px' }}>
          El nombre de tu negocio, tu nombre y tu WhatsApp los ven tus clientes (botones de WhatsApp, inicio de la app) y salen en las cotizaciones, las
          preinspecciones y las órdenes de trabajo nuevas. El cambio se aplica de inmediato en tu pantalla y a tus clientes les llega en
          menos de un minuto.
        </p>
        <div className="grid">
          <div style={{ gridColumn: '1 / -1' }}>
            <label htmlFor="tp-biz">Nombre del negocio *</label>
            <input
              id="tp-biz"
              value={business}
              maxLength={60}
              autoComplete="organization"
              onChange={(e) => {
                setBusiness(e.target.value);
                setDirty(true);
                setSaved(false);
              }}
              placeholder={DEFAULT_BUSINESS_NAME}
            />
          </div>
          <div>
            <label htmlFor="tp-name">Nombre del técnico *</label>
            <input
              id="tp-name"
              value={name}
              maxLength={60}
              autoComplete="name"
              onChange={(e) => {
                setName(e.target.value);
                setDirty(true);
                setSaved(false);
              }}
              placeholder={BUSINESS.owner}
            />
          </div>
          <div>
            <label htmlFor="tp-wa">Teléfono de WhatsApp *</label>
            <input
              id="tp-wa"
              value={whatsapp}
              inputMode="tel"
              autoComplete="tel"
              onChange={(e) => {
                setWhatsapp(e.target.value);
                setDirty(true);
                setSaved(false);
              }}
              placeholder="6351-6480"
            />
          </div>
        </div>
        <p className="muted" style={{ margin: '8px 0 0', fontSize: 13 }}>
          Si el número tiene 8 dígitos se asume Panamá (+507). Para otro país escríbelo completo, por ejemplo 57 300 123 4567.
        </p>
        <p className="muted" style={{ margin: '6px 0 0', fontSize: 13 }}>
          Puedes escribir cualquier nombre para el negocio. El logotipo (imagen) no cambia con el nombre.
        </p>
        {error && (
          <p role="alert" style={{ color: 'var(--bad)', margin: '10px 0 0' }}>
            {error}
          </p>
        )}
        {saved && !error && (
          <p role="status" style={{ color: 'var(--ok, #0f7a3f)', margin: '10px 0 0' }}>
            ✔ Perfil guardado. Ya se ve en tus documentos nuevos y en la app de tus clientes.
          </p>
        )}
        <div className="row" style={{ marginTop: 12 }}>
          <button className="ok" disabled={busy || !changed} onClick={() => void save()}>
            {busy ? 'Guardando…' : 'Guardar cambios'}
          </button>
          <a className="wa-btn" href={waLink(whatsapp || profile.whatsapp, 'Hola, prueba de mi número de WhatsApp.')} target="_blank" rel="noopener noreferrer">
            💬 Probar mi número
          </a>
        </div>
      </div>

      <div className="card">
        <h3 style={{ marginTop: 0 }}>Así lo verán</h3>
        <div className="muted">Cotizaciones, preinspecciones y órdenes de trabajo:</div>
        <div style={{ margin: '4px 0 10px' }}>
          <strong>{business.trim() || profile.business}</strong>
          <div className="muted">
            Técnico: {name.trim() || profile.name} · WhatsApp: {whatsapp.trim() || profile.whatsapp}
          </div>
        </div>
        <div className="muted" style={{ fontSize: 13 }}>
          Los documentos que ya guardaste conservan el nombre que tenían en su campo "Técnico" (puedes editarlo en cada uno); el
          WhatsApp y el encabezado siempre muestran tu perfil vigente.
        </div>
      </div>

      <div className="card">
        <h3 style={{ margin: 0 }}>🔒 PIN de seguridad</h3>
        <p className="muted" style={{ margin: '6px 0 10px' }}>
          Este módulo se bloquea solo 5 minutos después de iniciar sesión y pide tu PIN (de 4, 6, 8, 10 o 12 dígitos, tú eliges; al desbloquear vuelven a contar 5 minutos). El PIN es de este dispositivo.
        </p>
        <div className="row">
          <button onClick={() => window.dispatchEvent(new Event('soporte-pin-lock'))}>🔒 Bloquear ahora</button>
          <button className="ghost" onClick={() => window.dispatchEvent(new Event('soporte-pin-change'))}>
            Cambiar PIN
          </button>
        </div>
      </div>
    </div>
  );
}
