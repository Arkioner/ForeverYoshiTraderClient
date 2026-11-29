import { correoUnidad, edadMs, fiabilidad, precioVentaMedio, ventasDia, type Nivel } from './calculos';
import { CASAS, CASA_IDS, type CasaId, type Objeto, type Resumen } from './tipos';
import rawRecetas from './recetas/alquimia.json';
import { tr } from './i18n';

export const FRACCION_VENTAS = 0.25; // parte de las ventas diarias que intentamos llevarnos
export const MARGEN_PRECIO_COMPRA = 1.05; // las órdenes de compra admiten un 5 % más que el precio visto
export const FACTOR_VENTA_MIN = 0.9; // precio mínimo de las órdenes de venta
export const EDAD_AVISO_MS = 3 * 3600000;
export const INVERSION_AVISO = 10_000_000; // 1000 oro en cobre

export interface Receta {
  hechizo: number;
  skill: number;
  producto: number;
  cantidad: number;
  mats: [number, number][];
  amarillo: number;
  gris: number;
  objetoReceta: number | false;
  costeInstructor: number | false;
  costeVendedor: number | false;
  seLiga: boolean;
  nombreEn: string;
  transmutacion: boolean;
}
export interface DatosRecetas {
  recetas: Receta[];
  vendedor: Record<string, number>;
}
export const RECETAS_ALQUIMIA = rawRecetas as unknown as DatosRecetas;

/** Lo mínimo que necesita el cálculo de los datos cargados (así se puede probar con datos falsos). */
export interface Mercado {
  porCasa: Map<number, Map<number, Resumen>>;
  objetos: Map<number, Objeto>;
}

export type OrigenMat = 'vendedor' | CasaId;

export interface CosteMat {
  id: number;
  n: number;
  origen: OrigenMat;
  /** precio por unidad en el sitio de compra (sin correo) */
  precio: number;
  /** precio por unidad contando el correo si hay que traerlo de la otra casa */
  coste: number;
  /** unidades disponibles a ese precio (vendedor: infinito) */
  profundidad: number;
  resumen: Resumen | null;
}

export interface OpcionVenta {
  casa: CasaId;
  mats: CosteMat[];
  costeUnidad: number;
  precioVenta: number;
  ventaNeta: number;
  beneficioUnidad: number;
  margen: number;
  ventasDia: number;
  maxDia: number;
  topeMat: number;
  unidades: number;
  oroDia: number;
  inversion: number;
  producto: Resumen;
  fiab: Nivel;
  /** algún dato (material o producto) tiene más de 3 h */
  viejo: boolean;
}

export interface ResultadoReceta {
  receta: Receta;
  opciones: OpcionVenta[];
  motivo: 'sin-datos' | 'sin-ventas' | null;
  /** materiales sin precio en ningún sitio */
  faltan: number[];
}

/** `venta`: casa donde se venderá (los materiales de la otra casa suman correo); null = sin contar correo. */
export function costeMaterial(id: number, n: number, venta: CasaId | null, m: Mercado, vendedor: Record<string, number>): CosteMat | null {
  let mejor: CosteMat | null = null;
  const pv = vendedor[String(id)];
  if (pv !== undefined) mejor = { id, n, origen: 'vendedor', precio: pv, coste: pv, profundidad: Infinity, resumen: null };
  for (const c of CASA_IDS) {
    const r = m.porCasa.get(c)?.get(id);
    if (!r || r.precio_min === null || r.precio_min <= 0 || r.listadas <= 0) continue;
    const apil = m.objetos.get(id)?.apilable ?? r.tipo === 'c';
    const coste = r.precio_min + (venta !== null && c !== venta ? correoUnidad(!!apil) : 0);
    if (!mejor || coste < mejor.coste) {
      mejor = { id, n, origen: c, precio: r.precio_min, coste, profundidad: r.profundidad, resumen: r };
    }
  }
  return mejor;
}

export function calcularReceta(receta: Receta, m: Mercado, ahora: number, vendedor: Record<string, number> = RECETAS_ALQUIMIA.vendedor): ResultadoReceta {
  const faltan = receta.mats
    .filter(([id]) => costeMaterial(id, 1, 113, m, vendedor) === null)
    .map(([id]) => id);
  if (faltan.length) return { receta, opciones: [], motivo: 'sin-datos', faltan };
  const opciones: OpcionVenta[] = [];
  for (const V of CASA_IDS) {
    const producto = m.porCasa.get(V)?.get(receta.producto);
    if (!producto) continue;
    const pv = precioVentaMedio(producto);
    if (pv === null || pv <= 0) continue;
    const mats = receta.mats.map(([id, n]) => costeMaterial(id, n, V, m, vendedor)!);
    const costeUnidad = mats.reduce((s, x) => s + x.n * x.coste, 0) / receta.cantidad;
    const ventaNeta = pv * (1 - CASAS[V].comision);
    const beneficioUnidad = ventaNeta - costeUnidad;
    const vd = ventasDia(producto);
    const maxDia = Math.floor(vd * FRACCION_VENTAS);
    const topeMat = Math.min(...mats.map((x) => Math.floor(x.profundidad / x.n) * receta.cantidad));
    // Las transmutaciones comparten tiempo de reutilización: una fabricación (1 × cantidad) al día.
    const tope = receta.transmutacion ? Math.min(maxDia, topeMat, receta.cantidad) : Math.min(maxDia, topeMat);
    const unidades = Math.max(0, Math.floor(tope / receta.cantidad) * receta.cantidad);
    const viejo = edadMs(producto, ahora) > EDAD_AVISO_MS || mats.some((x) => x.resumen !== null && edadMs(x.resumen, ahora) > EDAD_AVISO_MS);
    opciones.push({
      casa: V, mats, costeUnidad, precioVenta: pv, ventaNeta, beneficioUnidad,
      margen: costeUnidad > 0 ? beneficioUnidad / costeUnidad : 0,
      ventasDia: vd, maxDia, topeMat, unidades,
      oroDia: beneficioUnidad * unidades, inversion: costeUnidad * unidades,
      producto, fiab: fiabilidad(producto).nivel, viejo,
    });
  }
  return { receta, opciones, motivo: opciones.length ? null : 'sin-ventas', faltan: [] };
}

/** `vendedor`: precio de vendedor por id (recetas + confirmados a mano). */
export function calcularRecetas(m: Mercado, ahora: number, vendedor: Record<string, number> = RECETAS_ALQUIMIA.vendedor): ResultadoReceta[] {
  return RECETAS_ALQUIMIA.recetas.map((r) => calcularReceta(r, m, ahora, vendedor));
}

/** La mejor casa de venta (mayor oro/día; a igualdad, mayor beneficio por unidad). */
export function mejorOpcion(opciones: OpcionVenta[], soloFiable: boolean): OpcionVenta | null {
  let mejor: OpcionVenta | null = null;
  for (const o of opciones) {
    if (soloFiable && o.fiab === 'baja') continue;
    if (!mejor || o.oroDia > mejor.oroDia || (o.oroDia === mejor.oroDia && o.beneficioUnidad > mejor.beneficioUnidad)) mejor = o;
  }
  return mejor;
}

/** Cuánto hay que comprar de cada material para fabricar `unidades` de producto. */
export function materialesNecesarios(receta: Receta, op: OpcionVenta, unidades: number): { mat: CosteMat; cantidad: number }[] {
  const crafts = Math.ceil(unidades / receta.cantidad);
  return op.mats.map((mat) => ({ mat, cantidad: mat.n * crafts }));
}

export interface FilaPlan {
  receta: Receta;
  opcion: OpcionVenta;
  unidades: number;
}

export interface LineaCompra {
  id: number;
  origen: OrigenMat;
  cantidad: number;
  /** precio máximo por unidad (precio usado × 1,05; vendedor: su precio) */
  precioMax: number;
}

/** Para cada material (clave `id:origen`), cuántas unidades consume cada receta del plan. */
export function desgloseCompra(filas: FilaPlan[]): Map<string, { producto: number; cantidad: number }[]> {
  const mapa = new Map<string, { producto: number; cantidad: number }[]>();
  for (const f of filas) {
    for (const { mat, cantidad } of materialesNecesarios(f.receta, f.opcion, f.unidades)) {
      const k = `${mat.id}:${mat.origen}`;
      const l = mapa.get(k) ?? [];
      const e = l.find((x) => x.producto === f.receta.producto);
      if (e) e.cantidad += cantidad;
      else l.push({ producto: f.receta.producto, cantidad });
      mapa.set(k, l);
    }
  }
  return mapa;
}

export interface Plan {
  filas: FilaPlan[];
  inversion: number;
  beneficio: number;
  compra: LineaCompra[];
}

export function precioMaxCompra(precio: number): number {
  return Math.ceil(precio * MARGEN_PRECIO_COMPRA - 1e-9);
}

/** Lista de la compra agregada por material y lugar. */
export function listaCompra(filas: FilaPlan[]): LineaCompra[] {
  const mapa = new Map<string, LineaCompra>();
  for (const f of filas) {
    for (const { mat, cantidad } of materialesNecesarios(f.receta, f.opcion, f.unidades)) {
      const k = `${mat.id}:${mat.origen}`;
      const pmax = mat.origen === 'vendedor' ? mat.precio : precioMaxCompra(mat.precio);
      const l = mapa.get(k);
      if (l) {
        l.cantidad += cantidad;
        l.precioMax = Math.max(l.precioMax, pmax);
      } else mapa.set(k, { id: mat.id, origen: mat.origen, cantidad, precioMax: pmax });
    }
  }
  return [...mapa.values()];
}

/**
 * Reparto voraz por margen descendente. Las recetas comparten materiales: se descuenta de cada
 * material y casa lo ya asignado. No modela precios escalonados (si se acaba lo barato, esa receta para).
 */
export function planificar(candidatas: { receta: Receta; opcion: OpcionVenta }[], presupuesto: number): Plan {
  const validas = candidatas.filter((c) => c.opcion.beneficioUnidad > 0 && c.opcion.unidades > 0);
  // Como mucho una transmutación en total: la de mayor beneficio por unidad.
  let mejorT: (typeof validas)[number] | null = null;
  for (const c of validas) if (c.receta.transmutacion && (!mejorT || c.opcion.beneficioUnidad > mejorT.opcion.beneficioUnidad)) mejorT = c;
  const orden = validas
    .filter((c) => !c.receta.transmutacion || c === mejorT)
    .sort((a, b) => b.opcion.margen - a.opcion.margen);
  const restante = new Map<string, number>();
  let dinero = presupuesto;
  const filas: FilaPlan[] = [];
  for (const { receta, opcion } of orden) {
    const porCraft = opcion.costeUnidad * receta.cantidad;
    let crafts = Math.floor(opcion.unidades / receta.cantidad);
    if (porCraft > 0) crafts = Math.min(crafts, Math.floor(dinero / porCraft));
    for (const mat of opcion.mats) {
      if (mat.origen === 'vendedor') continue;
      const k = `${mat.id}:${mat.origen}`;
      const rest = restante.get(k) ?? mat.profundidad;
      crafts = Math.min(crafts, Math.floor(rest / mat.n));
    }
    if (crafts <= 0) continue;
    for (const mat of opcion.mats) {
      if (mat.origen === 'vendedor') continue;
      const k = `${mat.id}:${mat.origen}`;
      restante.set(k, (restante.get(k) ?? mat.profundidad) - mat.n * crafts);
    }
    dinero -= porCraft * crafts;
    filas.push({ receta, opcion, unidades: crafts * receta.cantidad });
  }
  return {
    filas,
    inversion: filas.reduce((s, f) => s + f.opcion.costeUnidad * f.unidades, 0),
    beneficio: filas.reduce((s, f) => s + f.opcion.beneficioUnidad * f.unidades, 0),
    compra: listaCompra(filas),
  };
}

export interface OrdenNueva {
  item: number;
  casa: CasaId;
  lado: 'comprar' | 'vender';
  precio: number;
  cantidad: number;
  oro_max: number | null;
  caduca: string;
  nota: string;
  precio_ref: number | null;
  t_ref: string | null;
}

/** Órdenes de las filas: una de compra por material de subasta y una de venta por poción. */
export function construirOrdenes(filas: FilaPlan[], nombre: (id: number) => string, ahoraMs: number): { ordenes: OrdenNueva[]; alVendedor: { id: number; cantidad: number; precio: number }[] } {
  const caduca = new Date(ahoraMs + 24 * 3600000).toISOString();
  const ordenes: OrdenNueva[] = [];
  const vend = new Map<number, { id: number; cantidad: number; precio: number }>();
  for (const f of filas) {
    if (f.unidades <= 0) continue;
    const nom = nombre(f.receta.producto);
    for (const { mat, cantidad } of materialesNecesarios(f.receta, f.opcion, f.unidades)) {
      if (mat.origen === 'vendedor') {
        const v = vend.get(mat.id);
        if (v) v.cantidad += cantidad;
        else vend.set(mat.id, { id: mat.id, cantidad, precio: mat.precio });
        continue;
      }
      const precio = precioMaxCompra(mat.precio);
      ordenes.push({
        item: mat.id, casa: mat.origen, lado: 'comprar', precio, cantidad, oro_max: precio * cantidad,
        caduca, nota: tr('Para {nom}', { nom }).slice(0, 200), precio_ref: mat.resumen?.precio_min ?? null, t_ref: mat.resumen?.t_foto ?? null,
      });
    }
    ordenes.push({
      item: f.receta.producto, casa: f.opcion.casa, lado: 'vender', precio: Math.max(1, Math.round(f.opcion.precioVenta * FACTOR_VENTA_MIN)),
      cantidad: f.unidades, oro_max: null, caduca, nota: tr('Fabricada'),
      precio_ref: f.opcion.producto.precio_min, t_ref: f.opcion.producto.t_foto,
    });
  }
  return { ordenes, alVendedor: [...vend.values()] };
}

/** Precio de vendedor por id: el de las recetas más lo confirmado a mano. */
export function vendedorConfirmado(items: Iterable<{ item: number; precio: number }>): Record<string, number> {
  const vendedor: Record<string, number> = { ...RECETAS_ALQUIMIA.vendedor };
  for (const v of items) vendedor[String(v.item)] = v.precio;
  return vendedor;
}

/** Recetas rentables que el usuario puede fabricar (nivel, "la tengo", fiabilidad y margen), de más a menos oro/día. */
export function seleccionarCandidatas(
  resultados: ResultadoReceta[],
  nivel: number,
  tengo: (r: Receta) => boolean,
  soloFiable: boolean,
  margenMin: number,
): { receta: Receta; opcion: OpcionVenta; otra: OpcionVenta | undefined }[] {
  const out: { receta: Receta; opcion: OpcionVenta; otra: OpcionVenta | undefined }[] = [];
  for (const r of resultados) {
    if (r.receta.skill > nivel || !tengo(r.receta)) continue;
    const opcion = mejorOpcion(r.opciones, soloFiable);
    if (!opcion || opcion.beneficioUnidad <= 0 || opcion.margen * 100 < margenMin) continue;
    out.push({ receta: r.receta, opcion, otra: r.opciones.find((o) => o.casa !== opcion.casa) });
  }
  return out.sort((a, b) => b.opcion.oroDia - a.opcion.oroDia);
}
