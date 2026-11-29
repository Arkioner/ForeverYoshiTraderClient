import { ordenEstaActiva } from './calculos';
import { tr } from './i18n';
import { CASAS, type CasaId, type Resumen } from './tipos';

/** Si el mínimo está más de este % por debajo de tu precio, mejor esperar que rebajar. */
export const BAJADA_GRANDE = 0.2;
/** Margen mínimo sobre el coste (tras comisión) para no avisar de "poco margen". */
export const MARGEN_MINIMO = 0.1;

export interface OrdenCompetencia {
  id: number;
  item: number;
  casa: CasaId;
  lado: 'comprar' | 'vender';
  precio: number;
  estado: string;
  caduca: string;
  precio_ref?: number | null;
}

export type Consejo =
  /** hay referencia de coste y sigue saliendo con margen */
  | 'ok-coste'
  /** sin coste conocido: avisar de comprobar que sale a cuenta */
  | 'comprobar'
  /** el mínimo ha bajado más del 20 % respecto a la orden (o al precio de referencia): esperar */
  | 'esperar'
  /** rebajando quedaría menos del 10 % de margen sobre el coste */
  | 'poco-margen'
  /** rebajando se pierde dinero */
  | 'perdidas';

export interface AvisoCompetencia {
  tipo: 'rebajado' | 'comprable';
  orden: OrdenCompetencia;
  /** precio mínimo actual de esa casa */
  minimo: number;
  /** solo 'rebajado': precio nuevo sugerido (mínimo - 1 cobre); null si no se recomienda rebajar */
  sugerido: number | null;
  consejo: Consejo | null;
  /** cuánto ha bajado el mínimo respecto al precio de la orden (0-1), solo 'rebajado' */
  bajada: number;
}

/**
 * Compara tus órdenes activas con el precio mínimo actual.
 * Ventas: si el mínimo es menor que tu precio, te han rebajado; sugiere mínimo - 1 cobre salvo bajada > 20 %,
 * o que con el coste conocido (`coste(item)`, cobre por unidad) se pierda o quede menos de un 10 % de margen.
 * Compras: si el mínimo es igual o menor que tu límite, ya puedes comprarlo.
 */
export function avisosCompetencia(
  ordenes: OrdenCompetencia[],
  porCasa: Map<number, Map<number, Resumen>>,
  ahora: number,
  coste?: (item: number) => number | null,
): AvisoCompetencia[] {
  const out: AvisoCompetencia[] = [];
  for (const o of ordenes) {
    if (!ordenEstaActiva(o, ahora)) continue;
    const r = porCasa.get(o.casa)?.get(o.item);
    if (!r || r.precio_min === null || r.precio_min <= 0 || r.listadas <= 0) continue;
    const minimo = r.precio_min;
    if (o.lado === 'comprar') {
      if (minimo <= o.precio) out.push({ tipo: 'comprable', orden: o, minimo, sugerido: null, consejo: null, bajada: 0 });
      continue;
    }
    if (!(minimo < o.precio)) continue;
    const bajada = (o.precio - minimo) / o.precio;
    const sug = minimo - 1;
    let sugerido: number | null = sug >= 1 ? sug : null;
    let consejo: Consejo | null = null;
    const ref = o.precio_ref && o.precio_ref > 0 ? o.precio_ref : null;
    const c = coste ? coste(o.item) : null;
    if (sugerido === null || bajada > BAJADA_GRANDE) {
      sugerido = null;
      consejo = 'esperar';
    } else if (c !== null && c !== undefined && c > 0) {
      const neto = sugerido * (1 - CASAS[o.casa].comision);
      if (neto < c) { sugerido = null; consejo = 'perdidas'; }
      else if (neto < c * (1 + MARGEN_MINIMO)) consejo = 'poco-margen';
      else consejo = 'ok-coste';
    } else if (ref !== null && sugerido < ref * (1 - BAJADA_GRANDE)) {
      // sin coste, pero el mercado está muy por debajo de cuando creaste la orden
      sugerido = null;
      consejo = 'esperar';
    } else {
      consejo = 'comprobar';
    }
    out.push({ tipo: 'rebajado', orden: o, minimo, sugerido, consejo, bajada });
  }
  return out;
}

/** Frase corta del consejo (sin precios). */
export function textoConsejo(a: AvisoCompetencia): string | null {
  switch (a.consejo) {
    case 'esperar': return tr('El precio ha bajado mucho (un {n} % menos que el tuyo); quizá conviene esperar.', { n: Math.round(a.bajada * 100) });
    case 'comprobar': return tr('Comprueba que te sigue saliendo a cuenta.');
    case 'poco-margen': return tr('Con ese precio te queda poco margen (menos de un 10 % sobre lo que te cuesta fabricarlo).');
    case 'perdidas': return tr('A ese precio no cubrirías lo que te cuesta fabricarlo: mejor no rebajar.');
    default: return null;
  }
}
