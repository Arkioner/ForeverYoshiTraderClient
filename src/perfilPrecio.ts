import { MAX_HORAS_FILA_HORARIA, relojMadrid } from './horas';
import type { CasaId, HistorialFila, Perfil } from './tipos';

/** Un día reciente solo cuenta si tiene al menos tantas horas observadas. */
export const MIN_FILAS_DIA = 12;
/** Una hora solo puede ser "la mejor para vender" si vende al menos esta parte de la media horaria. */
export const FRACCION_VENTAS_VENDER = 0.5;
/** Por debajo de esta diferencia entre la hora más barata y la más cara no se recomienda esperar. */
export const DIFERENCIA_MIN = 0.02;
/** Con menos días de datos que esto se avisa de que puede ser casualidad. */
export const DIAS_FIABLE = 7;

export interface HoraPrecio {
  hora: number;
  /** días (horas de reloj observadas) que respaldan esta hora */
  n: number;
  /** precio mínimo relativo al medio del día: 1 = igual que la media, 0,95 = un 5 % más barato. null sin datos */
  precioRel: number | null;
  /** unidades en venta relativas a la media del día (1 = media). null sin datos */
  ofertaRel: number | null;
  /** media reciente del precio mínimo a esa hora, en cobre. null sin filas recientes */
  precioAbs: number | null;
}

export interface PerfilPrecioCasa {
  casa: CasaId;
  horas: HoraPrecio[];
  /** días de datos (la hora con más observaciones) */
  dias: number;
  hayDatos: boolean;
  /** hora con el precio relativo más bajo; null si no hay datos */
  mejorCompra: number | null;
  /** hora con el precio relativo más alto entre las que se vende lo bastante; null si no hay datos */
  mejorVenta: number | null;
  /** precio relativo en esas horas */
  relCompra: number | null;
  relVenta: number | null;
  /** la diferencia entre ambas es demasiado pequeña para mover nada */
  plano: boolean;
}

const vacias = (): HoraPrecio[] => Array.from({ length: 24 }, (_, hora) => ({ hora, n: 0, precioRel: null, ofertaRel: null, precioAbs: null }));

/**
 * Perfil de precio y oferta por hora del día (horario de Madrid) de una casa.
 * Une las sumas acumuladas del servidor (`perfil.precios`: n, Σ precio/media_del_día × 1000, Σ oferta/media_del_día × 1000)
 * con la misma razón calculada ahora con las filas horarias recientes del historial (días con ≥ MIN_FILAS_DIA horas).
 * `ventasHora` (ventas por hora del día, de analizarHoras) filtra la mejor hora para vender: sin compradores un precio alto no sirve.
 */
export function perfilPrecio(perfil: Perfil | undefined, hist: HistorialFila[], casa: CasaId, ventasHora?: (number | null)[]): PerfilPrecioCasa {
  const sn = new Array<number>(24).fill(0);
  const sp = new Array<number>(24).fill(0);
  const so = new Array<number>(24).fill(0);
  for (const p of perfil?.precios ?? []) {
    if (p.casa !== casa) continue;
    for (let h = 0; h < 24; h++) {
      sn[h] += Number(p.n[h]) || 0;
      sp[h] += Number(p.precio[h]) || 0;
      so[h] += Number(p.oferta[h]) || 0;
    }
  }

  // filas horarias recientes agrupadas por día y hora de Madrid
  type Acc = { p: number; np: number; l: number; nl: number };
  const dias = new Map<string, Map<number, Acc>>();
  const absS = new Array<number>(24).fill(0);
  const absN = new Array<number>(24).fill(0);
  for (const f of hist) {
    if (f.casa !== casa) continue;
    if (f.horas === null || f.horas === undefined || f.horas > MAX_HORAS_FILA_HORARIA) continue;
    const ms = new Date(f.t).getTime();
    if (!isFinite(ms)) continue;
    const { hora, fecha } = relojMadrid(ms);
    let d = dias.get(fecha);
    if (!d) { d = new Map(); dias.set(fecha, d); }
    let a = d.get(hora);
    if (!a) { a = { p: 0, np: 0, l: 0, nl: 0 }; d.set(hora, a); }
    if (f.precio_min !== null && f.precio_min > 0) { a.p += f.precio_min; a.np++; absS[hora] += f.precio_min; absN[hora]++; }
    if (f.listadas !== null && f.listadas !== undefined && f.listadas >= 0) { a.l += f.listadas; a.nl++; }
  }
  for (const d of dias.values()) {
    if (d.size < MIN_FILAS_DIA) continue;
    const ps: number[] = [];
    const ls: number[] = [];
    for (const a of d.values()) {
      if (a.np) ps.push(a.p / a.np);
      if (a.nl) ls.push(a.l / a.nl);
    }
    const mp = ps.reduce((s, x) => s + x, 0) / (ps.length || 1);
    const ml = ls.reduce((s, x) => s + x, 0) / (ls.length || 1);
    if (!(mp > 0) || !(ml > 0)) continue;
    for (const [h, a] of d) {
      if (!a.np || !a.nl) continue;
      sn[h] += 1;
      sp[h] += (a.p / a.np / mp) * 1000;
      so[h] += (a.l / a.nl / ml) * 1000;
    }
  }

  const horas = vacias();
  for (let h = 0; h < 24; h++) {
    const x = horas[h];
    x.n = sn[h];
    if (sn[h] > 0) {
      x.precioRel = sp[h] / sn[h] / 1000;
      x.ofertaRel = so[h] / sn[h] / 1000;
    }
    if (absN[h] > 0) x.precioAbs = absS[h] / absN[h];
  }
  const diasDatos = Math.max(0, ...sn);
  const res: PerfilPrecioCasa = { casa, horas, dias: diasDatos, hayDatos: horas.some((x) => x.precioRel !== null), mejorCompra: null, mejorVenta: null, relCompra: null, relVenta: null, plano: false };
  if (!res.hayDatos) return res;

  let compra: HoraPrecio | null = null;
  for (const x of horas) if (x.precioRel !== null && (!compra || x.precioRel < compra.precioRel!)) compra = x;
  // vender: solo horas con ventas suficientes; sin datos de ventas no se puede filtrar y valen todas
  const vv = (ventasHora ?? []).filter((v): v is number => v !== null);
  const media = vv.length ? vv.reduce((s, x) => s + x, 0) / 24 : 0;
  const filtrar = media > 0 && !!ventasHora;
  let venta: HoraPrecio | null = null;
  for (const x of horas) {
    if (x.precioRel === null) continue;
    if (filtrar && (ventasHora![x.hora] ?? 0) < FRACCION_VENTAS_VENDER * media) continue;
    if (!venta || x.precioRel > venta.precioRel!) venta = x;
  }
  if (compra) { res.mejorCompra = compra.hora; res.relCompra = compra.precioRel; }
  if (venta) { res.mejorVenta = venta.hora; res.relVenta = venta.precioRel; }
  res.plano = !compra || !venta || venta.precioRel! - compra.precioRel! < DIFERENCIA_MIN;
  return res;
}
