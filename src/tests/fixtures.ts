import type { Buzon, HistorialFila, Objeto, Resumen } from '../tipos';

/** Instante fijo de referencia para todas las pruebas: 2026-03-10 12:00 UTC (invierno: Madrid = UTC+1). */
export const AHORA = Date.UTC(2026, 2, 10, 12, 0, 0);
export const H = 3600000;
export const DIA = 24 * H;

export function resumen(o: Partial<Resumen> = {}): Resumen {
  return {
    casa: 113, item: 1, tipo: 'c', t_foto: new Date(AHORA).toISOString(),
    precio_min: 1000, p25: 1100, mediana: 1200, listadas: 50, ofertas: 10, profundidad: 20,
    pub_24h: 0, vend_24h: 0, cad_24h: 0, canc_24h: 0, dud_24h: 0, oro_24h: 0, venta_min_24h: null, venta_max_24h: null,
    pub_tot: 0, vend_tot: 0, cad_tot: 0, canc_tot: 0, dud_tot: 0, oro_tot: 0, of_vend_tot: 0, dias_con_venta: 0,
    precio_min_bajo: null, precio_min_alto: null, horas_tot: 0,
    ...o,
  };
}

/** Resumen con 10 días de datos y 100 ventas a 2000 de media (10 ventas/día). */
export function resumenVendedor(o: Partial<Resumen> = {}): Resumen {
  return resumen({ horas_tot: 240, vend_tot: 100, oro_tot: 200000, of_vend_tot: 40, cad_tot: 20, canc_tot: 0, dud_tot: 0, ...o });
}

export function porCasa(...rs: Resumen[]): Map<number, Map<number, Resumen>> {
  const m = new Map<number, Map<number, Resumen>>();
  for (const r of rs) {
    if (!m.has(r.casa)) m.set(r.casa, new Map());
    m.get(r.casa)!.set(r.item, r);
  }
  return m;
}

export function objeto(o: Partial<Objeto> = {}): Objeto {
  return {
    id: 1, nombre: 'Objeto', nombre_en: null, calidad: 'COMMON', clase: null, subclase: null, nivel: null, nivel_req: null,
    vendedor: null, compra: null, apilable: true, icono: null, estado: null, ...o,
  };
}

let idBuzon = 1;
export function buzon(o: Partial<Buzon> = {}): Buzon {
  return {
    id: idBuzon++, pj: 'Yoshi-Sv', t: new Date(AHORA - H).toISOString(), tipo: 'vendida', nombre: 'Poción', n: 1, dinero: 0,
    item: null, casa: 113, precio: null, deposito: null, comision: null,
    ...o,
  };
}

export function fila(o: Partial<HistorialFila> = {}): HistorialFila {
  return {
    casa: 113, t: new Date(AHORA).toISOString(), horas: 1, pub: 0, vend: 0, cad: 0, canc: 0, dud: 0, oro: 0,
    venta_min: null, venta_max: null, listadas: 10, ofertas: 5, precio_min: 1000, p25: null, mediana: null, profundidad: 5,
    ...o,
  };
}
