import type { Datos } from './datos';
import { gananciaPorObjeto, type RecetaCoste } from './gananciaObjeto';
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
 * Coste por unidad de lo que vendes sin haberlo comprado (fabricado: materiales; botín: 0), por objeto vendido.
 * Reutiliza `gananciaPorObjeto` ignorando las compras propias del objeto. Sin dato (material sin precio) no sale.
 */
export function costesSinCompra(buzon: Buzon[], datos: Datos | null, ahoraMs: number, pj: string | null): (item: number) => number | null {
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
  const m = new Map<number, number>();
  for (const f of filas) if (f.item !== null && f.costeUnidad !== null && f.origen !== 'desconocido') m.set(f.item, f.costeUnidad);
  return (item) => m.get(item) ?? null;
}
