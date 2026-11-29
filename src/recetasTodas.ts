import type { CasaId } from './tipos';
import { CASA_IDS } from './tipos';
import { costeMaterial, type CosteMat, type Mercado } from './fabricar';

/** Receta de cualquier profesión (src/recetas/todas.json, generado por herramientas/recetas_todas.mjs). */
export interface RecetaTodas {
  hechizo: number;
  linea: number;
  profesion: string;
  /** nivel de profesión requerido */
  skill: number;
  producto: number;
  /** unidades por fabricación (puede ser decimal) */
  cantidad: number;
  mats: [number, number][];
  /** objeto con el que se aprende la receta, 0 = no tiene */
  objetoReceta: number;
}

interface Crudo {
  lineas: Record<string, string>;
  recetas: [number, number, number, number, number, number[], number][];
  vendedor: Record<string, number>;
}

interface Indice {
  todas: RecetaTodas[];
  porProducto: Map<number, RecetaTodas[]>;
  porMaterial: Map<number, RecetaTodas[]>;
  /** precio de vendedor por objeto (ForeverRecipes, sin vendedores solo de Alianza) */
  vendedor: Record<string, number>;
}

let cache: Promise<Indice> | null = null;
let listo: Indice | null = null;

function construir(c: Crudo): Indice {
  const todas: RecetaTodas[] = c.recetas.map(([hechizo, linea, skill, producto, cantidad, m, objetoReceta]) => {
    const mats: [number, number][] = [];
    for (let i = 0; i + 1 < m.length; i += 2) mats.push([m[i], m[i + 1]]);
    return { hechizo, linea, profesion: c.lineas[String(linea)] ?? 'Otra', skill, producto, cantidad, mats, objetoReceta };
  });
  const porProducto = new Map<number, RecetaTodas[]>();
  const porMaterial = new Map<number, RecetaTodas[]>();
  for (const r of todas) {
    const a = porProducto.get(r.producto);
    if (a) a.push(r); else porProducto.set(r.producto, [r]);
    for (const [id] of r.mats) {
      const b = porMaterial.get(id);
      if (b) { if (b[b.length - 1] !== r) b.push(r); } else porMaterial.set(id, [r]);
    }
  }
  return { todas, porProducto, porMaterial, vendedor: c.vendedor ?? {} };
}

/** Carga el JSON (otro chunk) la primera vez y lo guarda. */
export function cargarRecetas(): Promise<Indice> {
  if (!cache) {
    cache = import('./recetas/todas.json').then((m) => {
      listo = construir((m.default ?? m) as unknown as Crudo);
      return listo;
    });
    cache.catch(() => { cache = null; });
  }
  return cache;
}

/** Precios de vendedor de todas las profesiones (vacío si aún no se han cargado). */
export function vendedorTodas(): Record<string, number> {
  return listo?.vendedor ?? {};
}

/** Recetas que producen el objeto (vacío si aún no se han cargado). */
export function recetasQueProducen(id: number): RecetaTodas[] {
  return listo?.porProducto.get(id) ?? [];
}

/** Recetas que usan el objeto como material (vacío si aún no se han cargado). */
export function recetasQueUsan(id: number): RecetaTodas[] {
  return listo?.porMaterial.get(id) ?? [];
}

export interface MatCoste {
  id: number;
  n: number;
  /** null = sin precio en ningún sitio */
  coste: CosteMat | null;
}

export interface CosteReceta {
  mats: MatCoste[];
  /** coste de una fabricación sumando solo los materiales con precio */
  total: number;
  /** algún material sin precio: el total es parcial */
  incompleto: boolean;
  /** coste por unidad (total / cantidad) */
  porUnidad: number;
  /** coste por unidad si se vende en cada casa (suma el correo de lo que viene de la otra) */
  porUnidadCasa: Partial<Record<CasaId, number>>;
}

/** Coste de fabricar una receta con los precios más baratos disponibles (subasta, vendedor). */
export function costeReceta(r: Pick<RecetaTodas, 'mats' | 'cantidad'>, m: Mercado, vendedor: Record<string, number>): CosteReceta {
  const mats: MatCoste[] = r.mats.map(([id, n]) => ({ id, n, coste: costeMaterial(id, n, null, m, vendedor) }));
  const incompleto = mats.some((x) => x.coste === null);
  const suma = (casa: CasaId | null) => r.mats.reduce((s, [id, n]) => {
    const c = costeMaterial(id, n, casa, m, vendedor);
    return s + (c ? n * c.coste : 0);
  }, 0);
  const total = suma(null);
  const porUnidadCasa: Partial<Record<CasaId, number>> = {};
  for (const c of CASA_IDS) porUnidadCasa[c] = suma(c) / r.cantidad;
  return { mats, total, incompleto, porUnidad: total / r.cantidad, porUnidadCasa };
}
