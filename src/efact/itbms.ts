// ITBMS de Panamá y cálculo de líneas del comprobante auxiliar.
export const TASAS = {
  EXENTO: 0,
  ITBMS_7: 0.07,
  ITBMS_10: 0.1,
  ITBMS_15: 0.15,
} as const;

export type Tasa = keyof typeof TASAS;

export const ETIQUETA_TASA: Record<Tasa, string> = {
  EXENTO: 'Exento',
  ITBMS_7: '7 %',
  ITBMS_10: '10 %',
  ITBMS_15: '15 %',
};

export const r2 = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100;

export const dinero = (n: number | null | undefined) =>
  `B/. ${(n ?? 0).toLocaleString('es-PA', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

export function calcularLinea(cantidad: number, precio: number, descuento: number, tasa: Tasa) {
  const base = r2(cantidad * precio - descuento);
  const itbms = r2(base * TASAS[tasa]);
  return { base, itbms, total: r2(base + itbms) };
}
