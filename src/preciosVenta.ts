import type { CasaId, HistorialFila } from './tipos';

const H = 3600000;

/** Días de la ventana del "habitual de ventas"; si en ella hay menos de MIN_UNIDADES_HABITUAL unidades vendidas se usa la de reserva. */
export const DIAS_VENTA_HABITUAL = 7;
export const DIAS_VENTA_HABITUAL_RESERVA = 30;
export const MIN_UNIDADES_HABITUAL = 20;

export interface PreciosVenta {
  /** Menor venta_min de las filas con ventas de las últimas 24 h. */
  ventaMin24h: number | null;
  /** Mediana ponderada por unidades de los precios medios de venta (oro/vend) de las últimas 24 h. */
  ventaMediana24h: number | null;
  /** Lo mismo sobre 7 días (30 si hay menos de 20 unidades vendidas en 7). */
  ventaHabitual: number | null;
}

/** Mediana ponderada: el primer valor en que el peso acumulado llega a la mitad del total. */
export function medianaPonderada(items: { v: number; w: number }[]): number | null {
  const xs = items.filter((x) => x.w > 0).sort((a, b) => a.v - b.v);
  const total = xs.reduce((s, x) => s + x.w, 0);
  if (!xs.length || total <= 0) return null;
  let acc = 0;
  for (const x of xs) {
    acc += x.w;
    if (acc >= total / 2) return x.v;
  }
  return xs[xs.length - 1].v;
}

function conVentas(hist: HistorialFila[], casa: CasaId, desde: number, ahora: number) {
  return hist.filter((f) => {
    if (f.casa !== casa || !(f.vend > 0) || !(f.oro > 0)) return false;
    const t = new Date(f.t).getTime();
    return t >= desde && t <= ahora;
  });
}

const medianaVentas = (filas: HistorialFila[]) => medianaPonderada(filas.map((f) => ({ v: f.oro / f.vend, w: f.vend })));

/** Precios a los que SE HA VENDIDO, por casa. No hay precio por venta individual: se usa el precio medio de cada fila (hora o día). */
export function preciosVenta(hist: HistorialFila[], casa: CasaId, ahora: number): PreciosVenta {
  const f24 = conVentas(hist, casa, ahora - 24 * H, ahora);
  const mins = f24.map((f) => f.venta_min).filter((v): v is number => v !== null && v > 0);
  let f7 = conVentas(hist, casa, ahora - DIAS_VENTA_HABITUAL * 24 * H, ahora);
  if (f7.reduce((s, f) => s + f.vend, 0) < MIN_UNIDADES_HABITUAL) f7 = conVentas(hist, casa, ahora - DIAS_VENTA_HABITUAL_RESERVA * 24 * H, ahora);
  return {
    ventaMin24h: mins.length ? Math.min(...mins) : null,
    ventaMediana24h: medianaVentas(f24),
    ventaHabitual: medianaVentas(f7),
  };
}
