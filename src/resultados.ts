import type { Receta } from './fabricar';
import { CASAS, type Movimiento } from './tipos';

export interface VentaCalculada {
  mov: Movimiento;
  /** precio por unidad tras la comisión */
  neto: number;
  /** coste por unidad usado */
  coste: number;
  beneficio: number;
  incompleto: boolean;
}

export interface FilaObjeto {
  item: number;
  comprado: number;
  vendido: number;
  /** coste medio ponderado de todas las compras apuntadas (null si no hay) */
  costeMedio: number | null;
  /** venta media neta por unidad (tras comisión) */
  ventaMediaNeta: number | null;
  beneficio: number;
  /** beneficio / coste de lo vendido (null si el coste es 0) */
  margen: number | null;
  incompleto: boolean;
}

export interface Resultados {
  ventas: VentaCalculada[];
  filas: FilaObjeto[];
  /** beneficio por día (clave YYYY-MM-DD, hora Madrid) */
  porDia: Map<string, number>;
  hoy: number;
  dias7: number;
  total: number;
  /** oro invertido en existencias sin vender (compras - consumido) */
  invertido: number;
}

const fmtDia = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Madrid', year: 'numeric', month: '2-digit', day: '2-digit' });
export function claveDia(ms: number): string {
  return fmtDia.format(new Date(ms));
}

/** Claves de los últimos n días (el último es hoy), hora Madrid. */
export function ultimosDias(ahoraMs: number, n: number): string[] {
  const out: string[] = [];
  for (let i = n - 1; i >= 0; i--) out.push(claveDia(ahoraMs - i * 86400000));
  // Con cambios de hora puede repetirse una clave: se corrige buscando huecos.
  return [...new Set(out)].length === n ? out : [...new Set(out)];
}

interface Pila {
  qty: number;
  coste: number;
}

/**
 * Beneficio realizado por venta con coste medio ponderado de las compras anteriores del objeto.
 * Si no hay compras anteriores y el objeto es producto de una receta, el coste sale de los materiales
 * (coste medio de sus compras; si no hay, precio de vendedor conocido; si no, 0 y "coste incompleto").
 */
export function calcularResultados(movs: Movimiento[], recetas: Receta[], vendedor: Record<string, number>, ahoraMs: number): Resultados {
  const ordenados = [...movs].sort((a, b) => new Date(a.t).getTime() - new Date(b.t).getTime() || a.id - b.id);
  const recetaDe = new Map<number, Receta>();
  for (const r of recetas) if (!recetaDe.has(r.producto)) recetaDe.set(r.producto, r);

  const compras = new Map<number, Pila>();
  const consumido = new Map<number, number>();
  const ventas: VentaCalculada[] = [];

  const costeMedio = (item: number): number | null => {
    const p = compras.get(item);
    return p && p.qty > 0 ? p.coste / p.qty : null;
  };

  for (const m of ordenados) {
    if (m.lado === 'comprar') {
      const p = compras.get(m.item) ?? { qty: 0, coste: 0 };
      p.qty += m.cantidad;
      p.coste += m.cantidad * m.precio;
      compras.set(m.item, p);
      continue;
    }
    const com = m.casa === null ? 0 : CASAS[m.casa].comision;
    const neto = m.precio * (1 - com);
    let coste = costeMedio(m.item);
    let incompleto = false;
    if (coste === null) {
      const rec = recetaDe.get(m.item);
      if (rec) {
        let suma = 0;
        for (const [mat, n] of rec.mats) {
          const cm = costeMedio(mat);
          if (cm !== null) suma += n * cm;
          else if (vendedor[String(mat)] !== undefined) suma += n * vendedor[String(mat)];
          else incompleto = true;
          consumido.set(mat, (consumido.get(mat) ?? 0) + (n * m.cantidad) / rec.cantidad);
        }
        coste = suma / rec.cantidad;
      } else {
        coste = 0;
        incompleto = true;
      }
    }
    ventas.push({ mov: m, neto, coste, beneficio: m.cantidad * (neto - coste), incompleto });
  }

  const filasMapa = new Map<number, { comprado: number; vendido: number; netoTot: number; costeVendido: number; beneficio: number; incompleto: boolean }>();
  const fila = (item: number) => {
    let f = filasMapa.get(item);
    if (!f) filasMapa.set(item, (f = { comprado: 0, vendido: 0, netoTot: 0, costeVendido: 0, beneficio: 0, incompleto: false }));
    return f;
  };
  for (const m of ordenados) if (m.lado === 'comprar') fila(m.item).comprado += m.cantidad;
  const porDia = new Map<string, number>();
  let hoy = 0;
  let dias7 = 0;
  let total = 0;
  const hoyClave = claveDia(ahoraMs);
  for (const v of ventas) {
    const f = fila(v.mov.item);
    f.vendido += v.mov.cantidad;
    f.netoTot += v.mov.cantidad * v.neto;
    f.costeVendido += v.mov.cantidad * v.coste;
    f.beneficio += v.beneficio;
    if (v.incompleto) f.incompleto = true;
    const t = new Date(v.mov.t).getTime();
    const k = claveDia(t);
    porDia.set(k, (porDia.get(k) ?? 0) + v.beneficio);
    total += v.beneficio;
    if (k === hoyClave) hoy += v.beneficio;
    if (t >= ahoraMs - 7 * 86400000 && t <= ahoraMs) dias7 += v.beneficio;
  }

  let invertido = 0;
  const filas: FilaObjeto[] = [];
  for (const [item, f] of filasMapa) {
    const cm = costeMedio(item);
    if (cm !== null) {
      const sinVender = f.comprado - f.vendido - (consumido.get(item) ?? 0);
      if (sinVender > 0) invertido += sinVender * cm;
    }
    filas.push({
      item,
      comprado: f.comprado,
      vendido: f.vendido,
      costeMedio: cm,
      ventaMediaNeta: f.vendido > 0 ? f.netoTot / f.vendido : null,
      beneficio: f.beneficio,
      margen: f.costeVendido > 0 ? f.beneficio / f.costeVendido : null,
      incompleto: f.incompleto,
    });
  }
  filas.sort((a, b) => b.beneficio - a.beneficio);
  return { ventas, filas, porDia, hoy, dias7, total, invertido };
}
