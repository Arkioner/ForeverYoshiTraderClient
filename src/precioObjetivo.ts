/**
 * Precio objetivo para vender: en vez de poner siempre "el más barato − 1c", mira a qué precios se ha vendido de
 * verdad cada hora en los últimos 2 días y cuántas unidades hay por delante en el libro de ofertas.
 */
import type { HistorialFila } from './tipos';

export interface NivelLibro { precio: number; cantidad: number }

export type Horizonte = 'rapido' | 'equilibrado' | 'paciente';

/** Orden de más rápido a más paciente (también el desempate de `recomendado`). */
export const HORIZONTES: Horizonte[] = ['rapido', 'equilibrado', 'paciente'];
/** Solo se cuenta que se vende el 70 % de lo que dice la media. */
export const PRUDENCIA = 0.7;

export interface OpcionPrecio {
  horizonte: Horizonte;
  /** precio por unidad al que poner la subasta */
  precio: number;
  /** unidades de la competencia estrictamente más baratas que `precio` */
  delante: number;
  /** probabilidad aproximada de vender dentro de las 24 h de la subasta */
  p: number;
  /** probabilidad según el historial de ventas (null sin historial) */
  pHist: number | null;
  /** probabilidad según el hueco del libro */
  pLibro: number;
  /** fracción de horas en que el mercado pagó este precio o más (null sin historial) */
  f: number | null;
  /** precio − (mínimo − 1c) */
  extra: number;
  /** neto esperado por unidad (tras comisión y fianza si no se vende) */
  ev: number;
  /** el libro se acabó antes de llegar al hueco: se usa el último nivel − 1c */
  finLibro: boolean;
}

export interface PrecioObjetivo {
  min: number;
  /** "más barato − 1c" */
  corte1c: number;
  opciones: Record<Horizonte, OpcionPrecio>;
  recomendado: Horizonte;
  /** los tres precios coinciden con el −1c: no hay hueco en el libro */
  plano: boolean;
  /** no había historial de ventas suficiente: solo se ha mirado el libro */
  sinHistorial: boolean;
}

/** Cuantiles del precio medio de venta por hora (cobre/unidad) de las últimas 48 h horarias. */
export interface CuantilesVenta {
  q10: number; q25: number; q50: number; q75: number; q90: number;
  /** horas con ventas usadas */
  nv: number;
  /** mayor precio medio de venta de las últimas 12 h (0 si ninguna) */
  m12: number;
  /** horas de la ventana */
  nt: number;
}

const MIN_HORAS = 6;
const VENTANA_H = 48;
const HORA_MS = 3600000;

function cuantil(orden: number[], p: number): number {
  const idx = p * (orden.length - 1);
  const lo = Math.floor(idx);
  const hi = Math.min(orden.length - 1, lo + 1);
  return Math.round(orden[lo] + (orden[hi] - orden[lo]) * (idx - lo));
}

/** `filas`: historial de UNA casa. Solo cuentan las filas horarias (las diarias llevan horas ≈ 24). */
export function cuantilesVenta(filas: HistorialFila[]): CuantilesVenta | null {
  const hor = filas
    .filter((f) => f.horas === null || f.horas < 12)
    .map((f) => ({ ms: new Date(f.t).getTime(), vend: f.vend, oro: f.oro }))
    .filter((f) => Number.isFinite(f.ms));
  if (hor.length === 0) return null;
  const fin = Math.max(...hor.map((f) => f.ms));
  const pms: number[] = [];
  let m12 = 0;
  for (const f of hor) {
    if (fin - f.ms >= VENTANA_H * HORA_MS || !(f.vend > 0) || !(f.oro > 0)) continue;
    const pm = Math.floor(f.oro / f.vend);
    pms.push(pm);
    if (fin - f.ms < 12 * HORA_MS && pm > m12) m12 = pm;
  }
  if (pms.length < MIN_HORAS) return null;
  pms.sort((x, y) => x - y);
  return {
    q10: cuantil(pms, 0.1), q25: cuantil(pms, 0.25), q50: cuantil(pms, 0.5), q75: cuantil(pms, 0.75), q90: cuantil(pms, 0.9),
    nv: pms.length, m12, nt: VENTANA_H,
  };
}

/** Fracción de horas en que el precio medio de venta fue <= P (lineal a trozos entre los cuantiles). */
function cdf(cv: CuantilesVenta, P: number): number {
  const q = [cv.q10, cv.q25, cv.q50, cv.q75, cv.q90];
  const fr = [0.1, 0.25, 0.5, 0.75, 0.9];
  if (P < q[0]) return 0.05;
  if (P > q[4]) return 0.97;
  let i = 0;
  for (let k = 0; k < 5; k++) if (q[k] <= P) i = k;
  if (i === 4) return fr[4];
  return fr[i] + (fr[i + 1] - fr[i]) * ((P - q[i]) / (q[i + 1] - q[i]));
}

export function precioObjetivo(a: {
  /** libro de la casa, de más barato a más caro */
  niveles: NivelLibro[];
  /** ventas al día en esa casa */
  ventasDia: number;
  /** fracción, p. ej. 0,05 */
  comision: number;
  /** fianza por unidad de una subasta de 24 h, en cobre */
  deposito: number;
  /** unidades propias que se van a poner */
  misUnidades?: number;
  /** cuantiles de venta reales; sin ellos solo se mira el libro */
  cv?: CuantilesVenta | null;
}): PrecioObjetivo | null {
  const { niveles, ventasDia, comision, deposito } = a;
  const mias = Math.max(1, a.misUnidades ?? 1);
  if (niveles.length === 0 || !(ventasDia > 0)) return null;
  const min = niveles[0].precio;
  const corte1c = min - 1;

  // Recorrido del libro: precio al que las ventas esperadas en 2 h absorben lo que hay por delante.
  const absorbe = ventasDia * (2 / 24) * PRUDENCIA;
  let acum = 0;
  let rec2h = -1;
  for (const n of niveles) {
    acum += n.cantidad;
    if (acum > absorbe) { rec2h = n.precio - 1; break; }
  }
  const finLibro2h = rec2h < 0;
  if (finLibro2h) rec2h = niveles[niveles.length - 1].precio - 1;

  const cv = a.cv ?? null;
  let precios: Record<Horizonte, number>;
  if (!cv) {
    precios = { rapido: rec2h, equilibrado: rec2h, paciente: rec2h };
  } else {
    const techo = cv.m12 > 0 ? Math.max(corte1c, cv.m12) : Infinity;
    const rapido = Math.round(Math.min(rec2h, Math.max(corte1c, cv.q50), techo));
    const equilibrado = Math.max(Math.round(Math.min(Math.max(corte1c, cv.q50), techo)), rapido);
    const paciente = Math.max(Math.round(Math.min(Math.max(corte1c, cv.q75), techo)), equilibrado);
    precios = { rapido, equilibrado, paciente };
  }

  const calcular = (h: Horizonte): OpcionPrecio => {
    const precio = precios[h];
    let delante = 0;
    for (const n of niveles) if (n.precio < precio) delante += n.cantidad;
    const pLibro = (ventasDia * PRUDENCIA) / (delante + mias);
    let pHist: number | null = null;
    let f: number | null = null;
    if (cv) {
      f = (cv.nv / Math.max(cv.nt, cv.nv, 1)) * (1 - cdf(cv, precio));
      pHist = 1 - Math.pow(1 - f, 6);
    }
    const p = Math.min(0.95, Math.max(0.05, pHist === null ? pLibro : Math.min(pHist, pLibro)));
    const ev = p * precio * (1 - comision) + (1 - p) * (corte1c * (1 - comision) - deposito);
    return { horizonte: h, precio, delante, p, pHist, pLibro, f, extra: precio - corte1c, ev, finLibro: finLibro2h && precio === rec2h };
  };

  const opciones = { rapido: calcular('rapido'), equilibrado: calcular('equilibrado'), paciente: calcular('paciente') };
  let recomendado: Horizonte = 'rapido';
  for (const h of HORIZONTES) if (opciones[h].ev > opciones[recomendado].ev) recomendado = h;
  const plano = HORIZONTES.every((h) => opciones[h].precio === corte1c);
  return { min, corte1c, opciones, recomendado, plano, sinHistorial: !cv };
}
