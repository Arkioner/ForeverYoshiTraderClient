import { capacidadVentaDia, precioVentaMedio } from './calculos';
import type { Mercado, Receta } from './fabricar';
import { minimoLibro, precioVentaPrudente } from './libro';
import { CASAS, CASA_IDS, type CasaId, type Resumen } from './tipos';
import { tr } from './i18n';

export type Sitio = 'bolsas' | 'banco' | 'correo';

/** Fila de la tabla `inventario` (lo que el addon ve en cada personaje). */
export interface FilaInventario {
  pj: string;
  sitio: Sitio;
  item: number;
  n: number;
  t: string;
}

export interface DetalleExistencia {
  pj: string;
  sitio: Sitio;
  n: number;
  t: string;
}

export interface Existencias {
  /** unidades por objeto (suma de personajes y sitios) */
  total: Map<number, number>;
  detalle: Map<number, DetalleExistencia[]>;
  /** nº de filas del inventario */
  filas: number;
}

export function agruparExistencias(filas: FilaInventario[]): Existencias {
  const total = new Map<number, number>();
  const detalle = new Map<number, DetalleExistencia[]>();
  for (const f of filas) {
    if (!(f.n > 0)) continue;
    total.set(f.item, (total.get(f.item) ?? 0) + f.n);
    const d = detalle.get(f.item) ?? [];
    d.push({ pj: f.pj, sitio: f.sitio, n: f.n, t: f.t });
    detalle.set(f.item, d);
  }
  return { total, detalle, filas: filas.length };
}

/** Antigüedad (ms) de la lectura más vieja y de la más nueva del inventario; null si no hay filas. */
export function antiguedadExistencias(filas: FilaInventario[], ahora: number): { masVieja: number; masNueva: number } | null {
  if (!filas.length) return null;
  let min = Infinity;
  let max = -Infinity;
  for (const f of filas) {
    const t = new Date(f.t).getTime();
    if (t < min) min = t;
    if (t > max) max = t;
  }
  return { masVieja: ahora - min, masNueva: ahora - max };
}

const nombreSitio = (s: Sitio) => (s === 'bolsas' ? tr('bolsas') : s === 'banco' ? tr('banco') : tr('correo'));
const nombrePj = (pj: string) => pj.split('-')[0] || pj;

/** "Alatacita: bolsas 30, banco 10 · Otro: banco 5" */
export function textoDetalle(det: DetalleExistencia[]): string {
  const porPj = new Map<string, DetalleExistencia[]>();
  for (const d of det) porPj.set(d.pj, [...(porPj.get(d.pj) ?? []), d]);
  const multiples = new Set([...porPj.keys()].map(nombrePj)).size !== porPj.size;
  return [...porPj.entries()]
    .map(([pj, l]) => `${multiples ? pj : nombrePj(pj)}: ${l.map((d) => `${nombreSitio(d.sitio)} ${d.n}`).join(', ')}`)
    .join(' · ');
}

/** Precio por unidad con el que contar al vender: el menor entre el mínimo actual y el precio medio de venta. */
export function precioRealista(r: Resumen, m: Mercado, exigirVentas: boolean): number | null {
  const vm = precioVentaMedio(r);
  if (exigirVentas && vm === null) return null;
  const lib = m.libro ? minimoLibro(m.libro, r.item, r.casa) : null;
  const min = m.libro?.items.has(r.item) ? lib : r.precio_min !== null && r.precio_min > 0 && r.listadas > 0 ? r.precio_min : null;
  const p = precioVentaPrudente(vm, min);
  return p !== null && p > 0 ? p : null;
}

export interface Salida {
  /** casa, o 0 = vendedor */
  casa: CasaId | 0;
  /** lo que te queda por unidad tras la comisión */
  neto: number;
  /** unidades al día que aguanta el mercado (el 25 % de las ventas); null en el vendedor (ilimitado) */
  capacidad: number | null;
}

/** Dónde se saca más por una unidad del objeto (de más a menos neto). */
export function salidas(item: number, m: Mercado, exigirVentas: boolean): Salida[] {
  const out: Salida[] = [];
  for (const c of CASA_IDS) {
    const r = m.porCasa.get(c)?.get(item);
    if (!r) continue;
    const p = precioRealista(r, m, exigirVentas);
    if (p === null) continue;
    out.push({ casa: c, neto: p * (1 - CASAS[c].comision), capacidad: capacidadVentaDia(r) });
  }
  const v = m.objetos.get(item)?.vendedor;
  if (typeof v === 'number' && v > 0) out.push({ casa: 0, neto: v, capacidad: null });
  return out.sort((a, b) => b.neto - a.neto);
}

export interface FilaYaTienes {
  receta: Receta;
  /** fabricaciones posibles (con lo que tienes, o comprando lo que falta si `falta`) */
  crafts: number;
  unidades: number;
  /** el único material que te falta (y cuántas unidades comprar) */
  falta: { id: number; n: number; coste: number | null } | null;
  /** mejor sitio donde vender el producto, y su neto total */
  salida: Salida | null;
  netoFabricar: number | null;
  /** lo que sacarías vendiendo tal cual los materiales que gastaría (mejor sitio de cada uno) */
  netoMateriales: number;
  /** materiales sin ningún precio donde venderlos */
  materialesSinPrecio: number;
  mejor: 'fabricar' | 'vender' | null;
  diferencia: number;
}

/**
 * Recetas que puedes fabricar ya (o casi: te falta un solo material) con tus existencias, y qué deja más:
 * fabricar y vender el producto o vender los materiales tal cual (netos tras comisión).
 */
export function conLoQueTienes(recetas: Receta[], tiene: Map<number, number>, m: Mercado, precioCompra: (id: number) => number | null): FilaYaTienes[] {
  const out: FilaYaTienes[] = [];
  for (const receta of recetas) {
    const cortos = receta.mats.filter(([id, n]) => (tiene.get(id) ?? 0) < n);
    if (cortos.length > 1) continue;
    const completos = receta.mats.filter(([id, n]) => (tiene.get(id) ?? 0) >= n);
    if (completos.length === 0) continue;
    let crafts = Math.min(...completos.map(([id, n]) => Math.floor((tiene.get(id) ?? 0) / n)));
    if (crafts < 1) continue;
    if (receta.transmutacion) crafts = Math.min(crafts, 1);
    let falta: FilaYaTienes['falta'] = null;
    if (cortos.length === 1) {
      const [id, n] = cortos[0];
      const nf = n * crafts - (tiene.get(id) ?? 0);
      const p = precioCompra(id);
      falta = { id, n: nf, coste: p === null ? null : p * nf };
    }
    const unidades = crafts * receta.cantidad;
    const sal = salidas(receta.producto, m, true)[0] ?? null;
    const netoFabricar = sal ? sal.neto * unidades - (falta?.coste ?? 0) : null;
    let netoMateriales = 0;
    let sinPrecio = 0;
    for (const [id, n] of receta.mats) {
      const usa = n * crafts;
      const propios = Math.min(usa, tiene.get(id) ?? 0);
      if (propios <= 0) continue;
      const s = salidas(id, m, false)[0];
      if (s) netoMateriales += s.neto * propios;
      else sinPrecio++;
    }
    const mejor = netoFabricar === null ? (netoMateriales > 0 ? 'vender' : null) : netoFabricar >= netoMateriales ? 'fabricar' : 'vender';
    out.push({
      receta, crafts, unidades, falta, salida: sal, netoFabricar, netoMateriales, materialesSinPrecio: sinPrecio, mejor,
      diferencia: netoFabricar === null ? 0 : netoFabricar - netoMateriales,
    });
  }
  return out.sort((a, b) => (a.falta ? 1 : 0) - (b.falta ? 1 : 0) || b.diferencia - a.diferencia);
}

export interface ProductoTerminado {
  item: number;
  n: number;
  salidas: Salida[];
}

/** Productos de las recetas que tienes ya hechos en existencias, con dónde venderlos mejor. */
export function productosTerminados(recetas: Receta[], tiene: Map<number, number>, m: Mercado): ProductoTerminado[] {
  const productos = new Set(recetas.map((r) => r.producto));
  const out: ProductoTerminado[] = [];
  for (const [item, n] of tiene) {
    if (!productos.has(item) || n <= 0) continue;
    out.push({ item, n, salidas: salidas(item, m, true) });
  }
  return out.sort((a, b) => (b.salidas[0]?.neto ?? 0) * b.n - (a.salidas[0]?.neto ?? 0) * a.n);
}
