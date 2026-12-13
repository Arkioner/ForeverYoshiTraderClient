import { depositoDe, filasDelPeriodo, type Periodo } from './balance';
import type { Buzon } from './tipos';

/** De dónde sale el coste unitario de lo vendido. */
export type OrigenCoste = 'comprado' | 'fabricado' | 'botin' | 'desconocido';
/** De dónde sale el precio de un material. */
export type OrigenPrecioMat = 'compra' | 'mercado' | 'vendedor';

export interface RecetaCoste {
  cantidad: number;
  mats: [number, number][];
  transmutacion: boolean;
}

export interface PrecioActual {
  precio: number;
  origen: 'mercado' | 'vendedor';
}

export interface MatGanancia {
  id: number;
  n: number;
  /** cobre por unidad, null = sin precio */
  precio: number | null;
  origen: OrigenPrecioMat | null;
}

export interface FilaGanancia {
  clave: string;
  item: number | null;
  nombre: string;
  unidades: number;
  /** cobre cobrado (subasta ya sin comisión + vendedor) */
  ingresado: number;
  /** cobre por unidad, null si es desconocido */
  costeUnidad: number | null;
  origen: OrigenCoste;
  /** materiales de la receta usada (solo `fabricado`; también en `desconocido` si hay receta con huecos) */
  materiales: MatGanancia[] | null;
  /** unidades que salen de cada fabricación de esa receta */
  cantidadReceta: number | null;
  depositos: number;
  /** costeUnidad × unidades + depósitos; null si el coste es desconocido */
  invertido: number | null;
  /** ingresado - invertido */
  ganancia: number | null;
  /** ganancia / invertido; null sin inversión (botín) o con coste desconocido */
  rendimiento: number | null;
  gananciaUnidad: number | null;
  /** todas sus ventas del periodo se guardaron con 1 unidad siendo un objeto que se mueve en montones (addon anterior a
   * 0.10.22): se calcula con esos datos pero no son fiables; sale con aviso y no cuenta en el total */
  cantidadDudosa: boolean;
  /** ventas antiguas sin cantidad fiable que se han apartado (no cuentan en unidades ni ingresado si hay ventas fiables) */
  ventasDudosas: number;
  ingresadoDudoso: number;
}

export interface TotalGanancia {
  invertido: number;
  ganancia: number;
  /** ganancia / invertido, null si no hay inversión */
  rendimiento: number | null;
  /** filas que no entran en el total por no tener coste conocido */
  excluidas: number;
}

export interface EntradaGanancia {
  buzon: Buzon[];
  ahoraMs: number;
  periodo: Periodo;
  pj: string | null;
  /** recetas conocidas que producen el objeto */
  recetas: (item: number) => RecetaCoste[];
  /** precio actual más barato del objeto (mercado o vendedor), null si no hay */
  precioActual: (item: number) => PrecioActual | null;
  /** ¿se apila el objeto? null si no se sabe */
  apilable?: (item: number) => boolean | null;
  /** ignora las compras propias del objeto al decidir su coste (receta o botín); las compras de materiales sí cuentan */
  sinCompraPropia?: boolean;
}

/** Hasta aquí (subida a la nube) las ventas llegaban con n = 1 aunque fueran más: addon anterior a 0.10.22 */
export const CORTE_CANTIDAD_VENTA = Date.parse('2026-11-30T15:30:00Z');

const clave = (nombre: string) => nombre.trim().toLowerCase();

/**
 * Ganancia por objeto vendido en el periodo. Pura.
 * Coste unitario, primera fuente que aplica: compra propia (media ponderada de TODO el historial) ->
 * receta (materiales a tu precio de compra, o al más barato de ahora) -> botín (coste 0).
 */
export function gananciaPorObjeto(e: EntradaGanancia): { filas: FilaGanancia[]; total: TotalGanancia } {
  const { delPj, filas, estimar } = filasDelPeriodo(e.buzon, e.ahoraMs, e.periodo, e.pj);
  // el id del objeto solo viene en algunos correos: se reparte a todos los del mismo nombre
  const idDe = new Map<string, number>();
  for (const f of delPj) if (f.item !== null && !idDe.has(clave(f.nombre))) idDe.set(clave(f.nombre), f.item);
  const idFila = (f: Buzon) => f.item ?? idDe.get(clave(f.nombre)) ?? null;
  const llave = (f: Buzon) => { const id = idFila(f); return id !== null ? `#${id}` : clave(f.nombre); };

  // compras de todo el historial: cobre y unidades por objeto
  const compras = new Map<string, { dinero: number; n: number }>();
  for (const f of delPj) {
    if ((f.tipo !== 'comprada' && f.tipo !== 'vendedor_compra') || f.n <= 0) continue;
    const k = llave(f);
    const c = compras.get(k) ?? compras.set(k, { dinero: 0, n: 0 }).get(k)!;
    c.dinero += f.dinero; c.n += f.n;
  }
  const precioCompra = (id: number | null, k?: string): number | null => {
    const c = compras.get(id !== null ? `#${id}` : k ?? '');
    return c && c.n > 0 ? c.dinero / c.n : null;
  };

  // objetos que se mueven en montones: se apilan, o alguna fila de 20 o más unidades en todo el historial
  const enMontones = new Set<string>();
  for (const f of delPj) {
    const id = idFila(f);
    if (f.n >= 20 || (id !== null && e.apilable?.(id) === true)) enMontones.add(llave(f));
  }

  const mapa = new Map<string, FilaGanancia>();
  const depositos = new Map<string, number>();
  for (const f of filas) {
    const k = llave(f);
    if (f.tipo === 'vendida') {   // solo ventas en subasta: lo vendido al vendedor no entra (petición del usuario)
      let r = mapa.get(k);
      if (!r) mapa.set(k, (r = { clave: k, item: idFila(f), nombre: f.nombre, unidades: 0, ingresado: 0, costeUnidad: null, origen: 'desconocido', materiales: null, cantidadReceta: null, depositos: 0, invertido: null, ganancia: null, rendimiento: null, gananciaUnidad: null, cantidadDudosa: false, ventasDudosas: 0, ingresadoDudoso: 0 }));
      // venta antigua de un objeto apilable guardada con 1 unidad: no se sabe cuántas fueron, se aparta
      if (f.n === 1 && enMontones.has(k) && Date.parse(f.subido ?? f.t) < CORTE_CANTIDAD_VENTA) { r.ventasDudosas++; r.ingresadoDudoso += f.dinero; }
      else { r.unidades += f.n; r.ingresado += f.dinero; }
    } else if (f.tipo === 'caducada' || f.tipo === 'cancelada') {
      depositos.set(k, (depositos.get(k) ?? 0) + (depositoDe(f, estimar) ?? 0));
    }
  }

  const matPrecio = (id: number, n: number): MatGanancia => {
    const c = precioCompra(id);
    if (c !== null) return { id, n, precio: c, origen: 'compra' };
    const a = e.precioActual(id);
    return a ? { id, n, precio: a.precio, origen: a.origen } : { id, n, precio: null, origen: null };
  };

  for (const r of mapa.values()) {
    r.depositos = depositos.get(r.clave) ?? 0;
    // solo dudosa si no queda ninguna venta fiable: entonces se enseña lo dudoso, marcado y fuera del total
    r.cantidadDudosa = r.unidades === 0 && r.ventasDudosas > 0;
    if (r.cantidadDudosa) { r.unidades = r.ventasDudosas; r.ingresado = r.ingresadoDudoso; }
    const comprado = e.sinCompraPropia ? null : precioCompra(r.item, r.clave);
    if (comprado !== null) {
      r.origen = 'comprado'; r.costeUnidad = comprado;
    } else {
      const recetas = r.item !== null ? e.recetas(r.item) : [];
      if (recetas.length === 0) {
        r.origen = 'botin'; r.costeUnidad = 0;
      } else {
        // preferimos las que no son transmutación; entre ellas, la más barata con todos los materiales con precio
        const base = recetas.some((x) => !x.transmutacion) ? recetas.filter((x) => !x.transmutacion) : recetas;
        let mejor: { mats: MatGanancia[]; cant: number; coste: number } | null = null;
        let hueco: { mats: MatGanancia[]; cant: number } | null = null;
        for (const rc of base) {
          const mats = rc.mats.map(([id, n]) => matPrecio(id, n));
          if (mats.some((m) => m.precio === null)) { hueco ??= { mats, cant: rc.cantidad }; continue; }
          const coste = mats.reduce((s, m) => s + m.n * m.precio!, 0) / rc.cantidad;
          if (!mejor || coste < mejor.coste) mejor = { mats, cant: rc.cantidad, coste };
        }
        if (mejor) { r.origen = 'fabricado'; r.costeUnidad = mejor.coste; r.materiales = mejor.mats; r.cantidadReceta = mejor.cant; }
        else if (hueco) { r.origen = 'desconocido'; r.materiales = hueco.mats; r.cantidadReceta = hueco.cant; }
      }
    }
    if (r.costeUnidad !== null) {
      r.invertido = r.costeUnidad * r.unidades + r.depositos;
      r.ganancia = r.ingresado - r.invertido;
      // El botín no tiene inversión: aunque pierdas algún depósito, su rendimiento no es comparable (va en el grupo sin coste)
      r.rendimiento = r.origen !== 'botin' && r.invertido > 0 ? r.ganancia / r.invertido : null;
      r.gananciaUnidad = r.unidades > 0 ? r.ganancia / r.unidades : null;
    }
  }

  const lista = [...mapa.values()];
  const total: TotalGanancia = { invertido: 0, ganancia: 0, rendimiento: null, excluidas: 0 };
  for (const r of lista) {
    if (r.invertido === null || r.ganancia === null || r.cantidadDudosa) { total.excluidas++; continue; }
    total.invertido += r.invertido; total.ganancia += r.ganancia;
  }
  total.rendimiento = total.invertido > 0 ? total.ganancia / total.invertido : null;
  return { filas: lista, total };
}

/** Grupo de orden: con rendimiento finito (0), sin inversión (1), coste desconocido (2). */
export const grupoGanancia = (r: FilaGanancia): number => (r.invertido === null ? 2 : r.rendimiento === null ? 1 : 0);
