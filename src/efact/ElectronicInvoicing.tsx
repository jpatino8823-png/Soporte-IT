import { useState } from 'react';
import type { Ticket } from '../data';
import EFactNueva from './EFactNueva';
import EFactHistorial from './EFactHistorial';
import EFactClientes from './EFactClientes';
import EFactProductos from './EFactProductos';
import EFactEmpresa from './EFactEmpresa';
import { useFeData } from './sources';

// Módulo del técnico: comprobante auxiliar de Panamá (DGI, mediante un PAC). Separado de "Facturación" (recibos no fiscales).
// Lee en vivo los clientes y productos que el técnico ya tiene en la app (ver sources.ts).
type Tab = 'nueva' | 'historial' | 'clientes' | 'productos' | 'empresa';

const TABS: { id: Tab; icon: string; label: string }[] = [
  { id: 'nueva', icon: '🧾', label: 'Nueva' },
  { id: 'historial', icon: '📚', label: 'Historial' },
  { id: 'clientes', icon: '👥', label: 'Clientes' },
  { id: 'productos', icon: '📦', label: 'Productos' },
  { id: 'empresa', icon: '🏢', label: 'Mi empresa' },
];

export default function ElectronicInvoicing({ tickets }: { tickets: Ticket[] }) {
  const [tab, setTab] = useState<Tab>('nueva');
  const data = useFeData(tickets);
  return (
    <div className="bl-wrap">
      <div className="bl-tabs ef-tabs" role="tablist" aria-label="Comprobante auxiliar">
        {TABS.map((t) => (
          <button key={t.id} role="tab" aria-selected={tab === t.id} className={`bl-tab${tab === t.id ? ' on' : ''}`} onClick={() => setTab(t.id)}>
            <span aria-hidden="true">{t.icon}</span>
            {t.label}
          </button>
        ))}
      </div>
      {tab === 'nueva' && <EFactNueva data={data} onEmitida={() => setTab('historial')} />}
      {tab === 'historial' && <EFactHistorial />}
      {tab === 'clientes' && <EFactClientes data={data} />}
      {tab === 'productos' && <EFactProductos data={data} />}
      {tab === 'empresa' && <EFactEmpresa />}
    </div>
  );
}
