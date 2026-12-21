/** Lógica pura de "Vaivén": objetos cuyo precio baja y sube de forma repetida dentro de una casa. */
import { CASAS, type CasaId, type ReboteFila } from './tipos';

export type MomentoVaiven = 'comprar' | 'esperar' | 'vender';

export interface Vaiven extends ReboteFila {
  /** precio mínimo actual (resumen de la casa) o, si no hay, el último mínimo diario */
  precioAhora: number;
  /** (ahora − bajo) / (alto − bajo); puede ser negativo (por debajo del precio bajo) o > 1 */
  posicion: number;
  momento: MomentoVaiven;
  /** por unidad: venta_alta × (1 − comisión) − bajo */
  neto: number;
  /** por unidad: venta_alta × (1 − comisión) − precioAhora */
  netoAhora: number;
  margen: number;
  unidades: number;
  beneficio: number;
}

export function momentoDe(posicion: number): MomentoVaiven {
  if (posicion <= 0.25) return 'comprar';
  if (posicion >= 0.75) return 'vender';
  return 'esperar';
}

export function calcularVaiven(filas: ReboteFila[], precioActual: (casa: CasaId, item: number) => number | undefined): Vaiven[] {
  const out: Vaiven[] = [];
  for (const f of filas) {
    const actual = precioActual(f.casa, f.item);
    const precioAhora = actual !== undefined && actual > 0 ? actual : f.ultimo_pmin;
    const cobro = f.venta_alta * (1 - CASAS[f.casa].comision);
    const neto = cobro - f.bajo;
    if (!(neto > 0)) continue;
    const posicion = f.alto > f.bajo ? (precioAhora - f.bajo) / (f.alto - f.bajo) : 0;
    const unidades = Math.max(1, Math.floor(f.vend_alta * 0.25));
    out.push({
      ...f,
      precioAhora,
      posicion,
      momento: momentoDe(posicion),
      neto,
      netoAhora: cobro - precioAhora,
      margen: f.bajo > 0 ? neto / f.bajo : 0,
      unidades,
      beneficio: neto * unidades,
    });
  }
  return out;
}
