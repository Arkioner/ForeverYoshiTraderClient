import type { Datos } from './datos';
import { gananciaPorObjeto, type FilaGanancia, type RecetaCoste } from './gananciaObjeto';
import { RECETAS_PROFESION, costeMaterial, vendedorConfirmado, type Receta } from './fabricar';
import { vendedorTodas } from './recetasTodas';
import type { Buzon } from './tipos';

let cacheRecetas: Map<number, RecetaCoste[]> | null = null;
/** Recetas conocidas por objeto producido (todas las profesiones). */
export function recetasPorProducto(): Map<number, RecetaCoste[]> {
  if (cacheRecetas) return cacheRecetas;
  const m = new Map<number, RecetaCoste[]>();
  for (const prof of Object.values(RECETAS_PROFESION)) for (const r of prof.recetas as Receta[]) {
    const rc = { cantidad: r.cantidad, mats: r.mats, transmutacion: r.transmutacion };
    const a = m.get(r.producto);
    if (a) a.push(rc); else m.set(r.producto, [rc]);
  }
  return (cacheRecetas = m);
}

/**
 * Cómo se valora cada objeto vendido sin haberlo comprado (fabricado: materiales; botín: 0), por objeto vendido.
 * Reutiliza `gananciaPorObjeto` ignorando las compras propias del objeto; las compras de sus materiales sí cuentan
 * (a tu precio medio de compra; si no los compraste, al más barato de ahora en mercado o vendedor).
 */
export function fuentesSinCompra(buzon: Buzon[], datos: Datos | null, ahoraMs: number, pj: string | null): (item: number) => FilaGanancia | null {
  const porProducto = recetasPorProducto();
  const vendedor = datos ? { ...vendedorTodas(), ...vendedorConfirmado(datos.vendedorItems.values()) } : vendedorTodas();
  const { filas } = gananciaPorObjeto({
    buzon, ahoraMs, periodo: 'todo', pj, sinCompraPropia: true,
    recetas: (id) => porProducto.get(id) ?? [],
    apilable: (id) => datos?.objetos.get(id)?.apilable ?? null,
    precioActual: (id) => {
      const c = datos ? costeMaterial(id, 1, null, datos, vendedor) : null;
      return c ? { precio: c.coste, origen: c.origen === 'vendedor' ? 'vendedor' : 'mercado' } : null;
    },
  });
  const m = new Map<number, FilaGanancia>();
  for (const f of filas) if (f.item !== null) m.set(f.item, f);
  return (item) => m.get(item) ?? null;
}

/** Coste por unidad de lo que vendes sin haberlo comprado. Sin dato (material sin precio) no sale. */
export function costesSinCompra(buzon: Buzon[], datos: Datos | null, ahoraMs: number, pj: string | null): (item: number) => number | null {
  const fuente = fuentesSinCompra(buzon, datos, ahoraMs, pj);
  return (item) => {
    const f = fuente(item);
    return f && f.costeUnidad !== null && f.origen !== 'desconocido' ? f.costeUnidad : null;
  };
}

/**
 * Receta con la que se fabricó un objeto vendido sin comprarlo: la misma que eligió el cálculo de coste;
 * si ese objeto no se vendió (material intermedio), la primera que no sea transmutación (o la primera).
 */
export function recetasFabricacion(fuente: (item: number) => FilaGanancia | null): (item: number) => RecetaCoste | null {
  const porProducto = recetasPorProducto();
  return (item) => {
    const f = fuente(item);
    if (f && f.materiales && f.cantidadReceta) return { cantidad: f.cantidadReceta, mats: f.materiales.map((m) => [m.id, m.n]), transmutacion: false };
    if (f && f.origen === 'botin') return null;
    const rs = porProducto.get(item);
    if (!rs?.length) return null;
    return rs.find((r) => !r.transmutacion) ?? rs[0];
  };
}

/** Ids de los objetos cuyo buzón hace falta para valorar `id`: sus materiales (si se fabrica), y los productos que lo usan y sus materiales. */
export function objetosRelacionados(id: number): number[] {
  const ids = new Set<number>([id]);
  const porProducto = recetasPorProducto();
  for (const r of porProducto.get(id) ?? []) for (const [m] of r.mats) ids.add(m);
  for (const [prod, rs] of porProducto) {
    for (const r of rs) {
      if (!r.mats.some(([m]) => m === id)) continue;
      ids.add(prod);
      for (const [m] of r.mats) ids.add(m);
    }
  }
  return [...ids];
}
