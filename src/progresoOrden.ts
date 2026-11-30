import { MARGEN_CREADA_MS } from './tandas';
import type { Buzon, Orden } from './tipos';
import type { Datos } from './datos';

const COMPRAS = new Set<Buzon['tipo']>(['comprada', 'vendedor_compra']);
const VENTAS = new Set<Buzon['tipo']>(['vendida', 'vendedor_venta']);
const clave = (n: string) => n.trim().toLowerCase();

/** Precio por unidad de una fila del buzón (cobre; venta: antes de comisión). */
function precioUnidad(f: Buzon): number {
  if (f.n <= 0) return 0;
  if (f.tipo === 'vendida') return (f.precio ?? f.dinero - (f.deposito ?? 0) + (f.comision ?? 0)) / f.n;
  return f.dinero / f.n;
}

/**
 * Unidades hechas de cada orden según el buzón del usuario (id de orden -> unidades, tope = cantidad).
 * Cuenta compras (órdenes de compra) o ventas (órdenes de venta) del mismo objeto desde que se creó la orden
 * (con el margen de las tandas, porque la hora del correo es aproximada) hasta que caducó, dentro del precio
 * límite y de la casa de la orden (las operaciones con vendedor no tienen casa). Una fila del buzón solo
 * cubre una orden: se reparte de la orden más antigua a la más nueva.
 */
export function progresoOrdenes(ordenes: Orden[], buzon: Buzon[], datos: Datos | null): Map<number, number> {
  const nombres = (item: number) => {
    const o = datos?.objetos.get(item);
    return new Set([o?.nombre, o?.nombre_en].filter((x): x is string => !!x).map(clave));
  };
  const filas = buzon
    .filter((f) => (COMPRAS.has(f.tipo) || VENTAS.has(f.tipo)) && f.n > 0)
    .map((f) => ({ f, t: new Date(f.t).getTime(), libres: f.n }))
    .sort((a, b) => a.t - b.t);
  const res = new Map<number, number>();
  const nombresDe = new Map<number, Set<string>>();
  for (const o of [...ordenes].sort((a, b) => new Date(a.creada).getTime() - new Date(b.creada).getTime() || a.id - b.id)) {
    const desde = new Date(o.creada).getTime() - MARGEN_CREADA_MS;
    const hasta = new Date(o.caduca).getTime() + MARGEN_CREADA_MS;
    const tipos = o.lado === 'comprar' ? COMPRAS : VENTAS;
    let ns = nombresDe.get(o.item);
    if (!ns) nombresDe.set(o.item, (ns = nombres(o.item)));
    let hechas = 0;
    for (const r of filas) {
      if (hechas >= o.cantidad) break;
      if (r.libres <= 0 || r.t < desde || r.t > hasta || !tipos.has(r.f.tipo)) continue;
      if (r.f.item !== null ? r.f.item !== o.item : !ns.has(clave(r.f.nombre))) continue;
      if (r.f.casa !== null && r.f.casa !== o.casa) continue;
      const p = precioUnidad(r.f);
      if (o.lado === 'comprar' ? p > o.precio : p < o.precio) continue;
      const toma = Math.min(r.libres, o.cantidad - hechas);
      r.libres -= toma;
      hechas += toma;
    }
    res.set(o.id, hechas);
  }
  return res;
}
