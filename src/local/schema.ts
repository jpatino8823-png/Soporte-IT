/** Tipos de los modelos (versión local, sin AWS). Cada modelo es un registro con id, fechas y campos libres. */
type Base = { id: string; createdAt: string; updatedAt: string; owner?: string | null; [campo: string]: any };
export type Schema = {
  [model: string]: { type: Base };
};
