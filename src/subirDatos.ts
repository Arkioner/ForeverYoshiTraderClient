import { capacidadVentaDia, precioVentaMedio } from './calculos';
import { costeMaterial, type Mercado, type Receta } from './fabricar';
import type { CandSubida } from './subir';
import { CASAS, CASA_IDS } from './tipos';

/** Receta que se aprende en un instructor normal (tiene precio de instructor y no pide objeto de receta). */
export const esDeInstructor = (r: Receta): boolean => typeof r.costeInstructor === 'number' && r.objetoReceta === false;

/**
 * Candidatas para subir: coste de una fabricación comprando lo más barato y lo que recuperas.
 * La venta neta en la mejor casa solo recupera las primeras `capacidadVentaDia × diasVenta` unidades de todo el plan
 * (lo reparte `planSubida`); el resto, y todo lo que no se vende, recupera el precio del vendedor. Sin transmutaciones. Recetas sin precio en algún material, o que no sabes y
 * no se pueden aprender, se descartan. Las que se aprenden en un instructor normal entran siempre con su coste; las de patrón
 * (objeto de receta, vendedor, subasta o drop) solo si `contarPatrones`.
 */
export function candidatasSubida(
  recetas: Receta[],
  m: Mercado,
  vendedor: Record<string, number>,
  tengo: (r: Receta) => boolean,
  costeAprender: (r: Receta) => number | null,
  contarPatrones: boolean,
  diasVenta: number,
): CandSubida<Receta>[] {
  const out: CandSubida<Receta>[] = [];
  for (const r of recetas) {
    if (r.mats.length === 0 || !(r.cantidad > 0) || r.transmutacion) continue; // las transmutaciones tienen tiempo de reutilización
    let coste = 0;
    let ok = true;
    for (const [id, n] of r.mats) {
      const c = costeMaterial(id, n, null, m, vendedor);
      if (!c) { ok = false; break; }
      coste += n * c.coste;
    }
    if (!ok) continue;
    let aprender: number | null = null;
    if (!tengo(r)) {
      if (esDeInstructor(r)) aprender = r.costeInstructor as number;
      else {
        if (!contarPatrones) continue;
        aprender = costeAprender(r);
      }
      if (aprender === null) continue;
    }
    let netoU = 0;
    let cap = 0;
    // Servicios (encantamientos): sin objeto no hay subasta ni vendedor, recuperan 0.
    for (const V of r.producto < 0 ? [] : CASA_IDS) {
      const prod = m.porCasa.get(V)?.get(r.producto);
      if (!prod) continue;
      const cv = capacidadVentaDia(prod);
      if (cv < 1) continue;
      const medio = precioVentaMedio(prod);
      if (medio === null || medio <= 0) continue;
      const pv = prod.precio_min !== null && prod.precio_min > 0 ? Math.min(prod.precio_min, medio) : medio;
      const neto = pv * (1 - CASAS[V].comision);
      // La casa con mejor neto manda; su capacidad es el tope de lo que se recupera por subasta.
      if (neto > netoU) { netoU = neto; cap = cv; }
    }
    out.push({
      receta: r, coste, aprender, producto: r.producto, cantidad: r.cantidad,
      netoSubasta: netoU, vendedor: m.objetos.get(r.producto)?.vendedor ?? 0,
      cupo: netoU > 0 ? cap * diasVenta : 0,
    });
  }
  return out;
}
