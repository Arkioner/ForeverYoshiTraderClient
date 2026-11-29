import { leerLS, guardarLS } from './almacen';
import type { FilaPlan, LineaMaterial, Plan, ResultadoReceta } from './fabricar';
import type { CasaId } from './tipos';

/** Plan guardado en este navegador: no cambia aunque cambien los precios hasta que lo sueltes. */
export interface PlanFijado {
  /** cuándo se fijó (ms) */
  t: number;
  filas: { hechizo: number; casa: CasaId; unidades: number }[];
  /** materiales con el precio de referencia de cuando se fijó */
  mats: { id: number; necesaria: number; precioRef: number | null; noPagues: number | null }[];
  /** id de la tanda (tabla `tanda`) creada al fijar el plan */
  tanda?: number;
  /** plan de "Dar salida a lo que tengo": las existencias incluyen los ajustes a mano */
  modo?: 'salida';
}

const CLAVE = 'fyt.fab.fijado';

export function crearFijado(plan: Plan, ahora: number, modo?: 'salida'): PlanFijado {
  return {
    t: ahora,
    ...(modo ? { modo } : {}),
    filas: plan.filas.map((f) => ({ hechizo: f.receta.hechizo, casa: f.opcion.casa, unidades: f.unidades })),
    mats: plan.compra.map((l) => ({
      id: l.id,
      necesaria: l.necesaria,
      precioRef: l.compra.tramos.length ? Math.min(...l.compra.tramos.map((t) => t.desde)) : null,
      noPagues: l.noPagues,
    })),
  };
}

export function leerFijado(): PlanFijado | null {
  try {
    const v = JSON.parse(leerLS(CLAVE, 'null')) as PlanFijado | null;
    if (!v || typeof v.t !== 'number' || !Array.isArray(v.filas) || !Array.isArray(v.mats) || v.filas.length === 0) return null;
    return v;
  } catch {
    return null;
  }
}

export function guardarFijado(p: PlanFijado | null) {
  guardarLS(CLAVE, p ? JSON.stringify(p) : 'null');
}

/** Filas del plan fijado con las recetas y la opción de venta de ahora (mismas unidades que se fijaron). */
export function restaurarFilas(p: PlanFijado, resultados: ResultadoReceta[]): FilaPlan[] {
  const out: FilaPlan[] = [];
  for (const f of p.filas) {
    const r = resultados.find((x) => x.receta.hechizo === f.hechizo);
    const opcion = r?.opciones.find((o) => o.casa === f.casa) ?? r?.opciones[0];
    if (r && opcion) out.push({ receta: r.receta, opcion, unidades: f.unidades });
  }
  return out;
}

export interface ProgresoMaterial {
  id: number;
  necesaria: number;
  /** unidades que ya tienes (existencias), sin pasarse de lo necesario */
  tienes: number;
  pendiente: number;
  precioRef: number | null;
  noPagues: number | null;
  /** precio actual (el más barato que hay ahora) si queda algo por comprar */
  actual: number | null;
  /** lo que queda por comprar está más caro que el "no pagues más de" fijado (o ya no hay) */
  caro: boolean;
}

/** Progreso de cada material del plan fijado con las existencias y los precios de ahora. */
export function progresoFijado(p: PlanFijado, lineas: LineaMaterial[], existencias: Map<number, number> | null): ProgresoMaterial[] {
  return p.mats.map((m) => {
    const l = lineas.find((x) => x.id === m.id);
    const tienes = Math.min(m.necesaria, existencias?.get(m.id) ?? 0);
    const pendiente = m.necesaria - tienes;
    const actual = l && l.compra.tramos.length ? Math.min(...l.compra.tramos.map((t) => t.desde)) : null;
    const sinOfertas = !!l && !l.orientativo && l.compra.falta > 0 && l.compra.tramos.length === 0;
    const caro = pendiente > 0 && ((m.noPagues !== null && actual !== null && actual > m.noPagues) || sinOfertas);
    return { id: m.id, necesaria: m.necesaria, tienes, pendiente, precioRef: m.precioRef, noPagues: m.noPagues, actual, caro };
  });
}
