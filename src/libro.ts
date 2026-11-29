import { correoUnidad } from './calculos';
import type { CasaId } from './tipos';

/** Una subasta (o un tramo de precio) del libro de ofertas: cuántas unidades hay a ese precio por unidad. */
export type OrigenCompra = 'vendedor' | CasaId;

export interface OfertaLibro {
  casa: CasaId;
  /** precio por unidad en esa casa */
  precio: number;
  cantidad: number;
}

/** Libro de ofertas de la última foto de Blizzard: ofertas por objeto. Solo están los objetos que se pidieron. */
export interface Libro {
  /** hora de la última foto procesada de cada casa (ISO) */
  fotos: Partial<Record<CasaId, string>>;
  items: Map<number, OfertaLibro[]>;
}

/** Oferta lista para comparar: `coste` incluye el correo si hay que traerla de la otra casa. */
export interface Oferta {
  origen: OrigenCompra;
  precio: number;
  coste: number;
  cantidad: number;
}

export interface Tramo {
  origen: OrigenCompra;
  n: number;
  /** precio por unidad (en la casa, sin correo) de la unidad más barata y de la más cara de este tramo */
  desde: number;
  hasta: number;
  /** lo que cuestan esas unidades sin el correo */
  sinCorreo: number;
  /** lo que cuestan con el correo */
  total: number;
}

export interface ResultadoCompra {
  /** coste total de las unidades que se pueden comprar (con correo) */
  total: number;
  /** coste medio por unidad (con correo) */
  medio: number;
  /** coste por unidad (con correo) de la última unidad comprada: lo más caro que pagas */
  hastaPrecio: number;
  /** unidades que hay en total en las ofertas */
  disponibles: number;
  /** unidades pedidas que no se pueden comprar (no hay tantas) */
  falta: number;
  /** unidades que sí se compran */
  n: number;
  tramos: Tramo[];
  /** lo consumido de cada oferta (para descontarlo si otra receta usa el mismo material) */
  usadas: { origen: OrigenCompra; precio: number; q: number }[];
}

/** Datos crudos de `web_libro` → Libro. Tolera filas raras. */
export function parsearLibro(crudo: unknown, pedidos: number[]): Libro {
  const o = (crudo ?? {}) as { fotos?: Record<string, string>; libro?: unknown };
  const fotos: Partial<Record<CasaId, string>> = {};
  if (o.fotos) {
    if (typeof o.fotos['113'] === 'string') fotos[113] = o.fotos['113'];
    if (typeof o.fotos['116'] === 'string') fotos[116] = o.fotos['116'];
  }
  const items = new Map<number, OfertaLibro[]>();
  for (const id of pedidos) items.set(id, []);
  if (Array.isArray(o.libro)) {
    for (const f of o.libro) {
      if (!Array.isArray(f) || f.length < 4) continue;
      const [casa, item, precio, cantidad] = f.map(Number);
      if ((casa !== 113 && casa !== 116) || !(precio > 0) || !(cantidad > 0)) continue;
      let l = items.get(item);
      if (!l) items.set(item, (l = []));
      l.push({ casa: casa as CasaId, precio, cantidad });
    }
  }
  return { fotos, items };
}

/** Une varios libros (peticiones de 200 objetos). */
export function unirLibros(libros: Libro[]): Libro {
  const fotos: Partial<Record<CasaId, string>> = {};
  const items = new Map<number, OfertaLibro[]>();
  for (const l of libros) {
    for (const c of [113, 116] as CasaId[]) {
      const f = l.fotos[c];
      if (f && (!fotos[c] || f > fotos[c]!)) fotos[c] = f;
    }
    for (const [id, o] of l.items) items.set(id, o);
  }
  return { fotos, items };
}

/**
 * Ofertas efectivas de un objeto, de la más barata a la más cara (contando el correo si hay que traerla
 * desde la casa que no es `venta`). Con `vendedor`, añade el vendedor con unidades ilimitadas.
 * Devuelve null si el objeto no se pidió al libro (no sabemos).
 */
export function ofertasMaterial(libro: Libro, id: number, venta: CasaId | null, apilable: boolean, vendedor?: number): Oferta[] | null {
  const l = libro.items.get(id);
  if (!l) return null;
  const out: Oferta[] = l.map((o) => ({
    origen: o.casa, precio: o.precio, cantidad: o.cantidad,
    coste: o.precio + (venta !== null && o.casa !== venta ? correoUnidad(apilable) : 0),
  }));
  if (vendedor !== undefined && vendedor > 0) out.push({ origen: 'vendedor', precio: vendedor, coste: vendedor, cantidad: Infinity });
  return out.sort((a, b) => a.coste - b.coste || a.precio - b.precio);
}

/** Mínimo actual del libro en una casa (precio por unidad), o null si no hay ofertas o no se cargó. */
export function minimoLibro(libro: Libro | null | undefined, id: number, casa: CasaId): number | null {
  const l = libro?.items.get(id);
  if (!l) return null;
  let m: number | null = null;
  for (const o of l) if (o.casa === casa && (m === null || o.precio < m)) m = o.precio;
  return m;
}

/**
 * Cuesta comprar `n` unidades recorriendo las ofertas de la más barata a la más cara.
 * `ofertas` puede venir sin ordenar. Si no hay tantas, compra las que hay y `falta` dice las que sobran.
 */
export function costeComprar(ofertas: Oferta[], n: number): ResultadoCompra {
  const orden = [...ofertas].sort((a, b) => a.coste - b.coste || a.precio - b.precio);
  let disponibles = 0;
  for (const o of orden) disponibles += o.cantidad;
  let resto = Math.max(0, n);
  let total = 0;
  let hastaPrecio = 0;
  let comprado = 0;
  const tramos: Tramo[] = [];
  const usadas: ResultadoCompra['usadas'] = [];
  for (const o of orden) {
    if (resto <= 0) break;
    const q = Math.min(resto, o.cantidad);
    if (q <= 0) continue;
    resto -= q;
    comprado += q;
    total += q * o.coste;
    hastaPrecio = o.coste;
    usadas.push({ origen: o.origen, precio: o.precio, q });
    const t = tramos.find((x) => x.origen === o.origen);
    if (t) {
      t.n += q; t.hasta = Math.max(t.hasta, o.precio); t.desde = Math.min(t.desde, o.precio);
      t.sinCorreo += q * o.precio; t.total += q * o.coste;
    } else tramos.push({ origen: o.origen, n: q, desde: o.precio, hasta: o.precio, sinCorreo: q * o.precio, total: q * o.coste });
  }
  return { total, medio: comprado > 0 ? total / comprado : 0, hastaPrecio, disponibles, falta: Math.max(0, n) - comprado, n: comprado, tramos, usadas };
}

/**
 * Coste de cada bloque consecutivo de `bloque` unidades (p. ej. las de una fabricación), de las más baratas
 * a las más caras, hasta `max` bloques o hasta que se acaben las ofertas.
 */
export function costesPorBloque(ofertas: Oferta[], bloque: number, max: number): number[] {
  const out: number[] = [];
  const orden = [...ofertas].sort((a, b) => a.coste - b.coste || a.precio - b.precio);
  let i = 0;
  let restoOferta = orden.length ? orden[0].cantidad : 0;
  while (out.length < max && i < orden.length) {
    let faltan = bloque;
    let coste = 0;
    while (faltan > 0 && i < orden.length) {
      const q = Math.min(faltan, restoOferta);
      coste += q * orden[i].coste;
      faltan -= q;
      restoOferta -= q;
      if (restoOferta <= 0) {
        i++;
        restoOferta = i < orden.length ? orden[i].cantidad : 0;
      }
    }
    if (faltan > 0) break; // bloque incompleto: no hay unidades suficientes
    out.push(coste);
  }
  return out;
}

/** Unidades que hay a `precio` (coste efectivo por unidad) o menos. */
export function unidadesHasta(ofertas: Oferta[], precio: number): number {
  let s = 0;
  for (const o of ofertas) if (o.coste <= precio) s += o.cantidad;
  return s;
}

/**
 * "No pagues más de": precio por unidad del material con el que la receta deja de dar beneficio, con los demás
 * materiales a su coste. `ventaNetaCraft` = lo que te queda al vender lo que sale de una fabricación (tras comisión);
 * `otrosPorCraft` = lo que cuestan los demás materiales de esa fabricación; `n` = unidades de este material por fabricación.
 */
export function precioMaximoRentable(ventaNetaCraft: number, otrosPorCraft: number, n: number): number {
  return n > 0 ? (ventaNetaCraft - otrosPorCraft) / n : 0;
}

/** Menor entre el mínimo actual y el precio de venta medio, si existen los dos; si no, el que haya. */
export function precioVentaPrudente(medio: number | null, minimo: number | null): number | null {
  if (medio !== null && minimo !== null) return Math.min(medio, minimo);
  return medio ?? minimo;
}
