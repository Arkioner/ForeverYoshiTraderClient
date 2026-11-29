import { ventasDia } from './calculos';
import type { RecetaTodas } from './recetasTodas';
import type { Resumen } from './tipos';
import { tr } from './i18n';

/** Un producto que gasta el objeto como material, con cuánto se vende y cuánto material se va con ello. */
export interface UsoDemandado {
  producto: number;
  profesion: string;
  /** unidades del producto que se venden al día (suma de las dos casas) */
  ventasDia: number;
  /** unidades del material que se gastan al día fabricando lo que se vende */
  consumoDia: number;
}

export interface Demanda {
  /** recetas que usan el objeto (0 = no se usa en ninguna) */
  recetas: number;
  /** productos con ventas, de más a menos consumo de material al día */
  usos: UsoDemandado[];
}

/** Ventas/día de un objeto sumando las casas. */
export function ventasDiaTotal(id: number, porCasa: Map<number, Map<number, Resumen>>): number {
  let v = 0;
  for (const m of porCasa.values()) {
    const r = m.get(id);
    if (r) v += ventasDia(r);
  }
  return v;
}

/**
 * Para qué se compra un material: de las recetas que lo usan, los productos con ventas ordenados por el material
 * que consumen al día (ventas/día del producto × unidades de material por unidad de producto). Si un producto se
 * hace con varias recetas cuenta la que más consume (no se suman: se reparten las mismas ventas).
 */
export function calcularDemanda(item: number, usan: Pick<RecetaTodas, 'producto' | 'profesion' | 'cantidad' | 'mats'>[], ventasProducto: (id: number) => number): Demanda {
  const porProducto = new Map<number, UsoDemandado>();
  for (const r of usan) {
    const n = r.mats.filter(([id]) => id === item).reduce((s, [, k]) => s + k, 0);
    const v = ventasProducto(r.producto);
    if (n <= 0 || !(v > 0)) continue;
    const consumoDia = (v * n) / Math.max(r.cantidad, 1e-9);
    const prev = porProducto.get(r.producto);
    if (!prev || consumoDia > prev.consumoDia) porProducto.set(r.producto, { producto: r.producto, profesion: r.profesion, ventasDia: v, consumoDia });
  }
  return { recetas: usan.length, usos: [...porProducto.values()].sort((a, b) => b.consumoDia - a.consumoDia) };
}

const unas = (n: number) => (n >= 10 ? String(Math.round(n)) : String(Math.round(n * 10) / 10).replace('.', ','));

/** Frase llana en texto (para la columna del mercado y las pruebas). null = el objeto no se usa en ninguna receta. */
export function fraseDemanda(d: Demanda, nombre: (id: number) => string, max = 3): string | null {
  if (d.recetas === 0) return null;
  if (d.usos.length === 0) return d.recetas === 1 ? tr('Se usa en 1 receta, pero no se vende apenas.') : tr('Se usa en {n} recetas, pero ninguna se vende apenas.', { n: d.recetas });
  const top = d.usos.slice(0, max);
  const primero = tr('{nombre} ({prof}; se venden unas {n} al día)', { nombre: nombre(top[0].producto), prof: tr(top[0].profesion), n: unas(top[0].ventasDia) });
  const resto = top.slice(1).map((u) => nombre(u.producto));
  const lista = resto.length === 0 ? primero : resto.length === 1 ? tr('{a} y {b}', { a: primero, b: resto[0] }) : tr('{a}, {b} y {c}', { a: primero, b: resto[0], c: resto[1] });
  return tr('Se compra sobre todo para fabricar {lista}.', { lista });
}

/** Solo el primer producto ("Poción X (Alquimia)"), para la columna "Para qué". */
export function primerUso(d: Demanda, nombre: (id: number) => string): string | null {
  if (d.recetas === 0) return null;
  if (d.usos.length === 0) return tr('Casi nada');
  return `${nombre(d.usos[0].producto)} (${tr(d.usos[0].profesion)})`;
}
export { unas as unasTexto };
