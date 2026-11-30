import { normalizar } from './calculos';
import type { Datos } from './datos';

/** ¿El objeto (id y nombre guardado en el buzón) encaja con lo buscado? Mira el nombre en español, en inglés y el del buzón, sin tildes ni mayúsculas. */
export function coincideObjeto(buscar: string, item: number | null, nombre: string, datos: Datos | null): boolean {
  const q = normalizar(buscar.trim());
  if (!q) return true;
  const o = item !== null ? datos?.objetos.get(item) : undefined;
  return [nombre, o?.nombre, o?.nombre_en].some((n) => !!n && normalizar(n).includes(q));
}
