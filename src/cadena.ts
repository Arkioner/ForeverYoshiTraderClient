import { capacidadVentaDia, fiabilidad, precioVentaMedio, ventasDia, type Nivel } from './calculos';
import { costeMaterial, RECETAS_ALQUIMIA, type Mercado } from './fabricar';
import { costeReceta, type RecetaTodas } from './recetasTodas';
import { CASAS, CASA_IDS, type CasaId, type Resumen } from './tipos';

/** Niveles de fabricación anidados: un material (1) puede hacerse con materiales (2) que se hacen con otros (3) que se hacen con otros (4, que ya solo se compran). */
export const PROF_MAX = 3;

/** Hechizos de transmutación de alquimia (tiempo de reutilización): todas.json no lo marca, alquimia.json sí. */
export const TRANSMUTACIONES: Set<number> = new Set(RECETAS_ALQUIMIA.recetas.filter((r) => r.transmutacion).map((r) => r.hechizo));

export interface ContextoCadena {
  mercado: Mercado;
  vendedor: Record<string, number>;
  /** recetas que producen un objeto */
  producen: (id: number) => RecetaTodas[];
  /** por defecto, las transmutaciones de alquimia.json */
  esTransmutacion?: (hechizo: number) => boolean;
}

const esTransm = (c: ContextoCadena, h: number) => (c.esTransmutacion ?? ((x: number) => TRANSMUTACIONES.has(x)))(h);

export interface Fabricacion {
  /** cobre por unidad fabricando (con la cadena optimizada por debajo) */
  coste: number;
  receta: RecetaTodas;
}

export interface OpcionMaterial {
  id: number;
  /** cobre por unidad comprándolo (null = sin precio) */
  comprar: number | null;
  /** la fabricación más barata (null = no se puede fabricar o faltan precios) */
  fabricar: Fabricacion | null;
  /** lo más barato de las dos (null = ninguna) */
  mejor: number | null;
}

/**
 * Compra o fabricación más barata de un material. `enCurso` son los objetos que ya se están fabricando más arriba
 * (corta los ciclos, p. ej. transmutaciones que se deshacen entre sí). Las transmutaciones nunca cuentan.
 */
export function opcionMaterial(id: number, ctx: ContextoCadena, prof = 1, enCurso: ReadonlySet<number> = new Set()): OpcionMaterial {
  const c = costeMaterial(id, 1, null, ctx.mercado, ctx.vendedor);
  const comprar = c ? c.coste : null;
  let fabricar: Fabricacion | null = null;
  if (prof <= PROF_MAX && !enCurso.has(id)) {
    const sig = new Set(enCurso).add(id);
    for (const r of ctx.producen(id)) {
      if (esTransm(ctx, r.hechizo) || r.mats.length === 0) continue;
      let total = 0;
      let ok = true;
      for (const [mid, n] of r.mats) {
        const o = opcionMaterial(mid, ctx, prof + 1, sig);
        if (o.mejor === null) { ok = false; break; }
        total += n * o.mejor;
      }
      if (!ok) continue;
      const coste = total / r.cantidad;
      if (!fabricar || coste < fabricar.coste) fabricar = { coste, receta: r };
    }
  }
  const mejor = comprar === null ? (fabricar?.coste ?? null) : fabricar ? Math.min(comprar, fabricar.coste) : comprar;
  return { id, comprar, fabricar, mejor };
}

export interface MatCadena {
  id: number;
  n: number;
  comprar: number | null;
  fabricar: Fabricacion | null;
  /** fabricarlo sale más barato que comprarlo (los dos con precio) */
  compensa: boolean;
  /** cobre ahorrados por unidad del material si compensa */
  ahorro: number;
}

export interface CadenaReceta {
  mats: MatCadena[];
  /** coste por unidad de la receta comprando todos los materiales */
  porUnidadComprando: number;
  /** coste por unidad fabricando los materiales que compensan */
  porUnidadOptimo: number;
  /** algún material sin precio de compra: los costes son parciales */
  incompleto: boolean;
  /** algún material compensa fabricarlo */
  hayAhorro: boolean;
}

/** Analiza cada material de una receta: ¿mejor comprarlo o fabricarlo? Sin precio de compra no se opina. */
export function costeCadena(r: Pick<RecetaTodas, 'mats' | 'cantidad' | 'producto'>, ctx: ContextoCadena): CadenaReceta {
  const enCurso = new Set([r.producto]);
  let comprando = 0;
  let optimo = 0;
  let incompleto = false;
  const mats: MatCadena[] = r.mats.map(([id, n]) => {
    const o = ctx.producen(id).length ? opcionMaterial(id, ctx, 1, enCurso) : { id, comprar: costeMaterial(id, 1, null, ctx.mercado, ctx.vendedor)?.coste ?? null, fabricar: null, mejor: null };
    const compensa = o.comprar !== null && o.fabricar !== null && o.fabricar.coste < o.comprar;
    if (o.comprar === null) incompleto = true;
    else {
      comprando += n * o.comprar;
      optimo += n * (compensa ? o.fabricar!.coste : o.comprar);
    }
    return { id, n, comprar: o.comprar, fabricar: o.fabricar, compensa, ahorro: compensa ? o.comprar! - o.fabricar!.coste : 0 };
  });
  return {
    mats,
    porUnidadComprando: comprando / r.cantidad,
    porUnidadOptimo: optimo / r.cantidad,
    incompleto,
    hayAhorro: mats.some((m) => m.compensa),
  };
}

/** Coste por unidad de fabricar un objeto con su receta más barata (sin transmutaciones); null si no hay receta con todos los precios. */
export function costeFabricarObjeto(item: number, ctx: ContextoCadena): number | null {
  let mejor: number | null = null;
  for (const r of ctx.producen(item)) {
    if (esTransm(ctx, r.hechizo) || r.mats.length === 0) continue;
    const c = costeCadena(r, ctx);
    if (c.incompleto) continue;
    if (mejor === null || c.porUnidadOptimo < mejor) mejor = c.porUnidadOptimo;
  }
  return mejor;
}

export interface FilaTodas {
  receta: RecetaTodas;
  transmutacion: boolean;
  /** coste por unidad comprando los materiales (suma el correo de lo que viene de la otra casa) */
  costeUnidad: number;
  incompleto: boolean;
  casa: CasaId;
  producto: Resumen;
  /** precio de venta usado (prudente): el menor entre el mínimo actual y el precio de venta medio, si ambos existen */
  precioVenta: number;
  neto: number;
  beneficio: number;
  ventasDia: number;
  /** unidades al día que se pueden vender sin hundir el precio (25 %); las transmutaciones, como mucho una fabricación */
  unidadesDia: number;
  /** beneficio × unidadesDia */
  oroDia: number;
  fiab: Nivel;
}

/** Todas las recetas con datos de mercado: la mejor casa de venta de cada una (mayor oro/día prudente; si no, mayor beneficio). */
export function rentabilidadTodas(recetas: RecetaTodas[], m: Mercado, vendedor: Record<string, number>): FilaTodas[] {
  const out: FilaTodas[] = [];
  for (const r of recetas) {
    if (r.mats.length === 0 || !(r.cantidad > 0)) continue;
    let c: ReturnType<typeof costeReceta> | null = null;
    let mejor: FilaTodas | null = null;
    for (const V of CASA_IDS) {
      const producto = m.porCasa.get(V)?.get(r.producto);
      if (!producto || producto.precio_min === null || producto.precio_min <= 0 || producto.listadas <= 0) continue;
      c ??= costeReceta(r, m, vendedor);
      const costeUnidad = c.porUnidadCasa[V] ?? c.porUnidad;
      // Prudente: si lo que se paga de media en las ventas es menos que el mínimo de ahora, se usa ese.
      const medio = precioVentaMedio(producto);
      const precioVenta = medio !== null && medio > 0 ? Math.min(producto.precio_min, medio) : producto.precio_min;
      const neto = precioVenta * (1 - CASAS[V].comision);
      const beneficio = neto - costeUnidad;
      const transmutacion = TRANSMUTACIONES.has(r.hechizo);
      const cap = capacidadVentaDia(producto);
      const unidadesDia = transmutacion ? Math.min(cap, r.cantidad) : cap;
      const fila: FilaTodas = {
        receta: r, transmutacion, costeUnidad, incompleto: c.incompleto, casa: V, producto,
        precioVenta, neto, beneficio, ventasDia: ventasDia(producto), unidadesDia,
        oroDia: beneficio * unidadesDia, fiab: fiabilidad(producto).nivel,
      };
      if (!mejor || fila.oroDia > mejor.oroDia || (fila.oroDia === mejor.oroDia && fila.beneficio > mejor.beneficio)) mejor = fila;
    }
    if (mejor) out.push(mejor);
  }
  return out;
}

export interface ResumenProfesion {
  profesion: string;
  recetas: number;
  /** oro/día prudente de la mejor receta */
  mejorOroDia: number;
}

/** Por profesión: cuántas recetas rentables hay y lo que da la mejor. Orden: de más a menos oro/día. */
export function resumenPorProfesion(filas: FilaTodas[]): ResumenProfesion[] {
  const m = new Map<string, ResumenProfesion>();
  for (const f of filas) {
    const p = f.receta.profesion;
    const x = m.get(p) ?? { profesion: p, recetas: 0, mejorOroDia: 0 };
    x.recetas++;
    x.mejorOroDia = Math.max(x.mejorOroDia, f.oroDia);
    m.set(p, x);
  }
  return [...m.values()].sort((a, b) => b.mejorOroDia - a.mejorOroDia);
}

/** Recetas rentables con los filtros de la pestaña. */
export function filtrarTodas(
  filas: FilaTodas[],
  opc: { profesion: string; ventasMin: number; ocultarIncompletas: boolean; soloFiable: boolean },
): FilaTodas[] {
  return filas.filter((f) =>
    f.beneficio > 0 && f.oroDia > 0 &&
    (opc.profesion === '' || f.receta.profesion === opc.profesion) &&
    f.ventasDia >= opc.ventasMin &&
    (!opc.ocultarIncompletas || !f.incompleto) &&
    (!opc.soloFiable || f.fiab !== 'baja'));
}
