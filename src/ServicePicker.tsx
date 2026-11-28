import { CATEGORY_LABEL, SUBCATEGORIES } from './config';

// Lista de servicios ya existentes (tipo de problema › subcategoría) para agregarlos como concepto.
export default function ServicePicker({ onPick }: { onPick: (description: string) => void }) {
  return (
    <select
      value=""
      onChange={(e) => {
        if (e.target.value) onPick(e.target.value);
      }}
      style={{ maxWidth: 360 }}
      aria-label="Agregar servicio existente"
    >
      <option value="">+ Agregar servicio existente…</option>
      {Object.entries(CATEGORY_LABEL).map(([cat, label]) => (
        <optgroup key={cat} label={label}>
          {(SUBCATEGORIES[cat] ?? []).map((sub) => (
            <option key={`${cat}-${sub}`} value={`${label} › ${sub}`}>
              {sub}
            </option>
          ))}
        </optgroup>
      ))}
    </select>
  );
}
