import { capacidadVentaDia, correoUnidad, edadMs, fiabilidad, precioVentaMedio, ventasDia, type Nivel } from './calculos';
import {
  costeComprar, costesPorBloque, minimoLibro, ofertasMaterial, precioMaximoRentable, unidadesHasta,
  type Libro, type Oferta, type OrigenCompra, type ResultadoCompra, type Tramo,
} from './libro';
import { CASAS, CASA_IDS, type CasaId, type Objeto, type Resumen } from './tipos';
import rawRecetas from './recetas/alquimia.json';
import rawPeleteria from './recetas/peleteria.json';
import rawCocina from './recetas/cocina.json';
import rawPrimerosAuxilios from './recetas/primeros_auxilios.json';
import rawHerreria from './recetas/herreria.json';
import rawSastreria from './recetas/sastreria.json';
import rawIngenieria from './recetas/ingenieria.json';
import rawEncantamiento from './recetas/encantamiento.json';
import rawMineria from './recetas/mineria.json';
import rawHerboristeria from './recetas/herboristeria.json';
import rawDesuello from './recetas/desuello.json';
import rawPesca from './recetas/pesca.json';
import { esServicio } from './servicios';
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
export const RECETAS_PELETERIA = rawPeleteria as unknown as DatosRecetas;
export const RECETAS_COCINA = rawCocina as unknown as DatosRecetas;
export const RECETAS_PRIMEROS_AUXILIOS = rawPrimerosAuxilios as unknown as DatosRecetas;

export type Profesion =
  | 'alquimia' | 'peleteria' | 'cocina' | 'primeros_auxilios' | 'herreria' | 'sastreria' | 'ingenieria' | 'encantamiento'
  | 'mineria' | 'herboristeria' | 'desuello' | 'pesca';
export const PROFESIONES: Profesion[] = [
  'alquimia', 'peleteria', 'cocina', 'primeros_auxilios', 'herreria', 'sastreria', 'ingenieria', 'encantamiento',
  'mineria', 'herboristeria', 'desuello', 'pesca',
];
/** Líneas de habilidad del juego (tabla `habilidad`). */
export const LINEA_PROFESION: Record<Profesion, number> = {
  alquimia: 171, peleteria: 165, cocina: 185, primeros_auxilios: 129, herreria: 164, sastreria: 197, ingenieria: 202, encantamiento: 333,
  mineria: 186, herboristeria: 182, desuello: 393, pesca: 356,
};
export const RECETAS_PROFESION: Record<Profesion, DatosRecetas> = {
  alquimia: RECETAS_ALQUIMIA, peleteria: RECETAS_PELETERIA, cocina: RECETAS_COCINA, primeros_auxilios: RECETAS_PRIMEROS_AUXILIOS,
  herreria: rawHerreria as unknown as DatosRecetas, sastreria: rawSastreria as unknown as DatosRecetas,
  ingenieria: rawIngenieria as unknown as DatosRecetas, encantamiento: rawEncantamiento as unknown as DatosRecetas,
  mineria: rawMineria as unknown as DatosRecetas, herboristeria: rawHerboristeria as unknown as DatosRecetas,
  desuello: rawDesuello as unknown as DatosRecetas, pesca: rawPesca as unknown as DatosRecetas,
};
/** hechizo -> profesión, de todas las recetas */
const PROFESION_DE_HECHIZO = new Map<number, Profesion>();
for (const p of PROFESIONES) for (const r of RECETAS_PROFESION[p].recetas) if (!PROFESION_DE_HECHIZO.has(r.hechizo)) PROFESION_DE_HECHIZO.set(r.hechizo, p);
export const profesionDe = (r: Pick<Receta, 'hechizo'>): Profesion => PROFESION_DE_HECHIZO.get(r.hechizo) ?? 'alquimia';
export const nombreProfesion = (p: Profesion): string => {
  switch (p) {
    case 'alquimia': return tr('Alquimia');
    case 'peleteria': return tr('Peletería');
    case 'cocina': return tr('Cocina');
    case 'primeros_auxilios': return tr('Primeros auxilios');
    case 'herreria': return tr('Herrería');
    case 'sastreria': return tr('Sastrería');
    case 'ingenieria': return tr('Ingeniería');
    case 'encantamiento': return tr('Encantamiento');
    case 'mineria': return tr('Minería');
    case 'herboristeria': return tr('Herboristería');
    case 'desuello': return tr('Desuello');
    case 'pesca': return tr('Pesca');
  }
};
/** Profesiones cuyo producto es equipo (pocas ventas al día): alquimia, cocina, primeros auxilios y minería son consumibles apilables. */
const ES_EQUIPO: Record<Profesion, boolean> = {
  alquimia: false, peleteria: true, cocina: false, primeros_auxilios: false, herreria: true, sastreria: true, ingenieria: true,
  encantamiento: true, mineria: false, herboristeria: true, desuello: true, pesca: true,
};

/** Lo mínimo que necesita el cálculo de los datos cargados (así se puede probar con datos falsos). */
export interface Mercado {
  porCasa: Map<number, Map<number, Resumen>>;
  objetos: Map<number, Objeto>;
  /** ofertas reales de la última foto (si ya se cargaron): con ellas el coste de comprar N unidades es exacto */
  libro?: Libro | null;
}

export type OrigenMat = OrigenCompra;

export function esApilable(m: Mercado, id: number): boolean {
  const r = m.porCasa.get(113)?.get(id) ?? m.porCasa.get(116)?.get(id);
  return !!(m.objetos.get(id)?.apilable ?? (r ? r.tipo === 'c' : true));
}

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
  /** coste real de comprar las unidades de la opción recorriendo el libro; ausente = precio orientativo */
  real?: ResultadoCompra | null;
  /** "no pagues más de": coste por unidad (con correo) con el que la receta deja de dar beneficio; ausente si lo da el vendedor */
  noPagues?: number | null;
  /** precio de vendedor de este material, si lo vende un vendedor */
  vendedorPrecio?: number;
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
  /** true = el coste sale del precio mínimo (resumen), no de recorrer las ofertas reales */
  orientativo: boolean;
}

export interface ResultadoReceta {
  receta: Receta;
  opciones: OpcionVenta[];
  /** `servicio`: el producto no es un objeto (encantamiento): no se vende, solo tiene coste de materiales */
  motivo: 'sin-datos' | 'sin-ventas' | 'servicio' | null;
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

/**
 * `capMin1`: con pocas ventas al día (equipo, 1 a 3) se permite fabricar al menos 1 al día (capacidadVentaDia); sin
 * esto, el 25 % de menos de 4 ventas diarias da 0 unidades. Alquimia, cocina y primeros auxilios (consumibles) lo dejan desactivado.
 */
export function calcularReceta(receta: Receta, m: Mercado, ahora: number, vendedor: Record<string, number> = RECETAS_ALQUIMIA.vendedor, capMin1 = false): ResultadoReceta {
  const faltan = receta.mats
    .filter(([id]) => costeMaterial(id, 1, 113, m, vendedor) === null)
    .map(([id]) => id);
  if (faltan.length) return { receta, opciones: [], motivo: 'sin-datos', faltan };
  if (esServicio(receta.producto)) return { receta, opciones: [], motivo: 'servicio', faltan: [] };
  const opciones: OpcionVenta[] = [];
  for (const V of CASA_IDS) {
    const producto = m.porCasa.get(V)?.get(receta.producto);
    if (!producto) continue;
    const vm = precioVentaMedio(producto);
    if (vm === null || vm <= 0) continue;
    // Precio de venta prudente: el menor entre el mínimo actual del libro y el precio medio de venta.
    const minLib = m.libro?.items.has(receta.producto) ? minimoLibro(m.libro, receta.producto, V) : null;
    const pv = minLib !== null ? Math.min(vm, minLib) : vm;
    let mats = receta.mats.map(([id, n]) => costeMaterial(id, n, V, m, vendedor)!);
    const ofs = m.libro ? receta.mats.map(([id]) => ofertasMaterial(m.libro!, id, V, esApilable(m, id), vendedor[String(id)])) : null;
    const real = ofs !== null && ofs.every((o) => o !== null);
    const ventaNeta = pv * (1 - CASAS[V].comision);
    const vd = ventasDia(producto);
    const maxDia = capMin1 ? capacidadVentaDia(producto) : Math.floor(vd * FRACCION_VENTAS);
    let unidades: number;
    let topeMat: number;
    if (real) {
      // Recorremos el libro fabricación a fabricación: seguimos mientras la siguiente deje beneficio.
      const lista = ofs as Oferta[][];
      const topeMercado = receta.transmutacion ? Math.min(maxDia, receta.cantidad) : maxDia;
      const cmax = Math.floor(topeMercado / receta.cantidad);
      const bloques = lista.map((o, i) => costesPorBloque(o, receta.mats[i][1], cmax));
      const posibles = Math.min(...bloques.map((b) => b.length));
      let crafts = 0;
      for (let c = 0; c < posibles; c++) {
        const coste = bloques.reduce((s, b) => s + b[c], 0);
        if (ventaNeta * receta.cantidad - coste <= 0) break;
        crafts++;
      }
      unidades = crafts * receta.cantidad;
      topeMat = Math.min(...lista.map((o, i) => Math.floor(o.reduce((s, x) => s + x.cantidad, 0) / receta.mats[i][1]) * receta.cantidad));
      mats = mats.map((b, i) => {
        const n = receta.mats[i][1];
        const res = costeComprar(lista[i], n * crafts);
        const principal = [...res.tramos].sort((x, y) => y.n - x.n)[0];
        const primera = lista[i][0];
        const origen = principal?.origen ?? primera?.origen ?? b.origen;
        const precio = principal?.desde ?? primera?.precio ?? b.precio;
        const coste = crafts > 0 ? res.total / (n * crafts) : (primera?.coste ?? b.coste);
        const disp = lista[i].reduce((s, x) => s + x.cantidad, 0);
        const resumen = origen === 'vendedor' ? null : (m.porCasa.get(origen)?.get(b.id) ?? b.resumen);
        return { ...b, origen, precio, coste, profundidad: disp, resumen, real: res, vendedorPrecio: vendedor[String(b.id)] };
      });
    } else {
      topeMat = Math.min(...mats.map((x) => Math.floor(x.profundidad / x.n) * receta.cantidad));
      // Las transmutaciones comparten tiempo de reutilización: una fabricación (1 × cantidad) al día.
      const tope = receta.transmutacion ? Math.min(maxDia, topeMat, receta.cantidad) : Math.min(maxDia, topeMat);
      unidades = Math.max(0, Math.floor(tope / receta.cantidad) * receta.cantidad);
    }
    const costeCraft = mats.reduce((s, x) => s + x.n * x.coste, 0);
    mats = mats.map((x, i) => {
      if (x.origen === 'vendedor') return { ...x, noPagues: null };
      const otros = costeCraft - x.n * x.coste;
      return { ...x, noPagues: precioMaximoRentable(ventaNeta * receta.cantidad, otros, receta.mats[i][1]) };
    });
    const costeUnidad = costeCraft / receta.cantidad;
    const beneficioUnidad = ventaNeta - costeUnidad;
    const viejo = edadMs(producto, ahora) > EDAD_AVISO_MS || mats.some((x) => x.resumen !== null && edadMs(x.resumen, ahora) > EDAD_AVISO_MS);
    opciones.push({
      casa: V, mats, costeUnidad, precioVenta: pv, ventaNeta, beneficioUnidad,
      margen: costeUnidad > 0 ? beneficioUnidad / costeUnidad : 0,
      ventasDia: vd, maxDia, topeMat, unidades,
      oroDia: beneficioUnidad * unidades, inversion: costeUnidad * unidades,
      producto, fiab: fiabilidad(producto).nivel, viejo, orientativo: !real,
    });
  }
  return { receta, opciones, motivo: opciones.length ? null : 'sin-ventas', faltan: [] };
}

/** `vendedor`: precio de vendedor por id (recetas + los que el addon vio en un vendedor). */
export function calcularRecetas(m: Mercado, ahora: number, vendedor: Record<string, number> = RECETAS_ALQUIMIA.vendedor, profesion: Profesion = 'alquimia'): ResultadoReceta[] {
  return RECETAS_PROFESION[profesion].recetas.map((r) => calcularReceta(r, m, ahora, vendedor, ES_EQUIPO[profesion]));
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

/** Para cada material, lo que hay que hacer: cuánto necesitas, cuánto tienes, cuánto comprar y a qué precio. */
export interface LineaMaterial {
  id: number;
  necesaria: number;
  /** unidades que cubres con tus existencias */
  tienes: number;
  comprar: number;
  usos: { producto: number; cantidad: number }[];
  /** compra de las unidades que faltan, recorriendo el libro (tramos por casa); null si no hay que comprar */
  compra: ResultadoCompra;
  /** true = sin libro: el precio sale del mínimo y es orientativo */
  orientativo: boolean;
  /** de dónde sale la mayor parte */
  origen: OrigenMat;
  /** "no pagues más de" por unidad, en el sitio de compra principal; null si compra al vendedor o no hay cálculo */
  noPagues: number | null;
  /** unidades a ese precio o menos (con correo si hay que moverlas) */
  hayHasta: number | null;
  /** valor (a precio de mercado) de lo que ya tienes y usas */
  valorTenido: number;
  /** ha subido mucho respecto a lo que enseñaba la web antes */
  suba: { origen: CasaId; de: number; a: number } | null;
}

export interface Plan {
  filas: FilaPlan[];
  /** oro a gastar hoy en comprar lo que falta (no cuenta lo que ya tienes) */
  inversion: number;
  beneficio: number;
  compra: LineaMaterial[];
  /** valor a precio de mercado de los materiales que ya tienes y gasta el plan */
  yaTienes: number;
}

/** Con qué datos se calcula la compra del plan. Todo opcional: sin nada, se usan los precios mínimos. */
export interface CtxCompra {
  mercado?: Mercado;
  /** lo que la web enseñaba antes de actualizar (para avisar si un material ha subido mucho) */
  anterior?: Mercado;
  /** unidades que tienes de cada objeto (null = no contar existencias) */
  existencias?: Map<number, number> | null;
}

export const SUBA_AVISO = 0.3; // un material que sube más de un 30 % respecto a lo que decía el resumen

export function precioMaxCompra(precio: number): number {
  return Math.ceil(precio * MARGEN_PRECIO_COMPRA - 1e-9);
}

/**
 * Lista de la compra del plan por material. Recorre el libro de ofertas fila a fila (lo que compra una receta ya
 * no está disponible para la siguiente) y descuenta primero lo que ya tienes.
 */
export function lineasCompra(filas: FilaPlan[], ctx: CtxCompra = {}): LineaMaterial[] {
  const m = ctx.mercado;
  const tieneRest = new Map(ctx.existencias ?? []);
  const consumido = new Map<number, Map<string, number>>();
  const lineas = new Map<number, LineaMaterial>();
  for (const f of filas) {
    if (f.unidades <= 0) continue;
    const crafts = Math.ceil(f.unidades / f.receta.cantidad);
    const venta = f.opcion.casa;
    for (const mat of f.opcion.mats) {
      const necesaria = mat.n * crafts;
      const tiene = tieneRest.get(mat.id) ?? 0;
      const usa = Math.min(tiene, necesaria);
      tieneRest.set(mat.id, tiene - usa);
      const comprar = necesaria - usa;
      let res: ResultadoCompra;
      let orientativo = true;
      let ofertas: Oferta[] | null = null;
      if (m?.libro && mat.real) {
        ofertas = ofertasMaterial(m.libro, mat.id, venta, esApilable(m, mat.id), mat.vendedorPrecio);
      }
      if (ofertas) {
        orientativo = false;
        const gastado = consumido.get(mat.id) ?? new Map<string, number>();
        const restantes = ofertas
          .map((o) => ({ ...o, cantidad: o.cantidad - (gastado.get(`${o.origen}|${o.precio}`) ?? 0) }))
          .filter((o) => o.cantidad > 0);
        res = costeComprar(restantes, comprar);
        for (const u of res.usadas) {
          const k = `${u.origen}|${u.precio}`;
          gastado.set(k, (gastado.get(k) ?? 0) + u.q);
        }
        consumido.set(mat.id, gastado);
      } else {
        const t: Tramo[] = comprar > 0
          ? [{ origen: mat.origen, n: comprar, desde: mat.precio, hasta: mat.precio, sinCorreo: mat.precio * comprar, total: mat.coste * comprar }]
          : [];
        res = { total: mat.coste * comprar, medio: comprar > 0 ? mat.coste : 0, hastaPrecio: mat.coste, disponibles: mat.profundidad, falta: 0, n: comprar, tramos: t, usadas: [] };
      }
      let l = lineas.get(mat.id);
      if (!l) {
        l = { id: mat.id, necesaria: 0, tienes: 0, comprar: 0, usos: [], compra: { total: 0, medio: 0, hastaPrecio: 0, disponibles: res.disponibles, falta: 0, n: 0, tramos: [], usadas: [] }, orientativo, origen: mat.origen, noPagues: null, hayHasta: null, valorTenido: 0, suba: null };
        lineas.set(mat.id, l);
      }
      l.necesaria += necesaria;
      l.tienes += usa;
      l.comprar += comprar;
      l.orientativo = l.orientativo && orientativo;
      l.valorTenido += usa * mat.coste;
      const u = l.usos.find((x) => x.producto === f.receta.producto);
      if (u) u.cantidad += necesaria;
      else l.usos.push({ producto: f.receta.producto, cantidad: necesaria });
      const c = l.compra;
      c.total += res.total;
      c.n += res.n;
      c.falta += res.falta;
      c.disponibles = res.disponibles;
      c.hastaPrecio = Math.max(c.hastaPrecio, res.hastaPrecio);
      for (const t of res.tramos) {
        const e = c.tramos.find((x) => x.origen === t.origen);
        if (e) { e.n += t.n; e.desde = Math.min(e.desde, t.desde); e.hasta = Math.max(e.hasta, t.hasta); e.sinCorreo += t.sinCorreo; e.total += t.total; }
        else c.tramos.push({ ...t });
      }
      // "No pagues más de": el más estricto de las recetas que lo usan (en el sitio de compra principal).
      if (mat.noPagues !== null && mat.noPagues !== undefined) {
        const principal = [...c.tramos].sort((x, y) => y.n - x.n)[0]?.origen ?? mat.origen;
        const correo = principal !== 'vendedor' && principal !== venta && m ? correoUnidad(esApilable(m, mat.id)) : 0;
        const enCasa = mat.noPagues - correo;
        if (l.noPagues === null || enCasa < l.noPagues) {
          l.noPagues = enCasa;
          l.hayHasta = ofertas ? unidadesHasta(ofertas, mat.noPagues) : null;
        }
      }
    }
  }
  for (const l of lineas.values()) {
    l.compra.medio = l.compra.n > 0 ? l.compra.total / l.compra.n : 0;
    const principal = [...l.compra.tramos].sort((x, y) => y.n - x.n)[0];
    if (principal) l.origen = principal.origen;
    if (principal && principal.origen !== 'vendedor' && !l.orientativo) {
      const antes = ctx.anterior?.porCasa.get(principal.origen)?.get(l.id)?.precio_min;
      if (typeof antes === 'number' && antes > 0 && principal.desde > antes * (1 + SUBA_AVISO)) {
        l.suba = { origen: principal.origen, de: antes, a: principal.desde };
      }
    }
  }
  return [...lineas.values()];
}

/** Resumen del plan de unas filas ya elegidas (sirve también para un plan fijado). */
export function planDeFilas(filas: FilaPlan[], ctx: CtxCompra = {}): Plan {
  const compra = lineasCompra(filas, ctx);
  return {
    filas,
    inversion: compra.reduce((s, l) => s + l.compra.total, 0),
    beneficio: filas.reduce((s, f) => s + f.opcion.beneficioUnidad * f.unidades, 0),
    compra,
    yaTienes: compra.reduce((s, l) => s + l.valorTenido, 0),
  };
}

/**
 * Reparto voraz por margen descendente. Las recetas comparten materiales: se descuenta de cada
 * material lo ya asignado, y primero se usa lo que ya tienes (`ctx.existencias`).
 */
export function planificar(candidatas: { receta: Receta; opcion: OpcionVenta }[], presupuesto: number, ctx: CtxCompra = {}): Plan {
  const validas = candidatas.filter((c) => c.opcion.beneficioUnidad > 0 && c.opcion.unidades > 0);
  // Como mucho una transmutación en total: la de mayor beneficio por unidad.
  let mejorT: (typeof validas)[number] | null = null;
  for (const c of validas) if (c.receta.transmutacion && (!mejorT || c.opcion.beneficioUnidad > mejorT.opcion.beneficioUnidad)) mejorT = c;
  const orden = validas
    .filter((c) => !c.receta.transmutacion || c === mejorT)
    .sort((a, b) => b.opcion.margen - a.opcion.margen);
  const restante = new Map<string, number>();
  const tieneRest = new Map(ctx.existencias ?? []);
  let dinero = presupuesto;
  const filas: FilaPlan[] = [];
  for (const { receta, opcion } of orden) {
    let crafts = Math.floor(opcion.unidades / receta.cantidad);
    const clave = (mat: CosteMat) => (mat.real ? `${mat.id}` : `${mat.id}:${mat.origen}`);
    for (const mat of opcion.mats) {
      const rest = restante.get(clave(mat)) ?? mat.profundidad;
      crafts = Math.min(crafts, Math.floor((rest + (tieneRest.get(mat.id) ?? 0)) / mat.n));
    }
    // Lo que cuesta de verdad: solo lo que falta por comprar.
    const gasto = (c: number) => opcion.mats.reduce((s, mat) => s + Math.max(0, mat.n * c - (tieneRest.get(mat.id) ?? 0)) * mat.coste, 0);
    if (Number.isFinite(dinero) && gasto(crafts) > dinero) {
      let lo = 0;
      let hi = crafts;
      while (lo < hi) {
        const mid = Math.ceil((lo + hi) / 2);
        if (gasto(mid) <= dinero) lo = mid;
        else hi = mid - 1;
      }
      crafts = lo;
    }
    if (crafts <= 0) continue;
    const pagado = gasto(crafts);
    for (const mat of opcion.mats) {
      const tiene = tieneRest.get(mat.id) ?? 0;
      const comprar = Math.max(0, mat.n * crafts - tiene);
      tieneRest.set(mat.id, Math.max(0, tiene - mat.n * crafts));
      restante.set(clave(mat), (restante.get(clave(mat)) ?? mat.profundidad) - comprar);
    }
    dinero -= pagado;
    filas.push({ receta, opcion, unidades: crafts * receta.cantidad });
  }
  return planDeFilas(filas, ctx);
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

/** Órdenes de las filas: una de compra por material y casa (según el libro) y una de venta por poción. */
export function construirOrdenes(filas: FilaPlan[], nombre: (id: number) => string, ahoraMs: number, ctx: CtxCompra = {}): { ordenes: OrdenNueva[]; alVendedor: { id: number; cantidad: number; precio: number }[] } {
  const caduca = new Date(ahoraMs + 24 * 3600000).toISOString();
  const ordenes: OrdenNueva[] = [];
  const vend = new Map<number, { id: number; cantidad: number; precio: number }>();
  const activas = filas.filter((f) => f.unidades > 0);
  for (const l of lineasCompra(activas, ctx)) {
    const para = l.usos.map((u) => nombre(u.producto)).join(', ');
    for (const t of l.compra.tramos) {
      if (t.n <= 0) continue;
      if (t.origen === 'vendedor') {
        const v = vend.get(l.id);
        if (v) v.cantidad += t.n;
        else vend.set(l.id, { id: l.id, cantidad: t.n, precio: t.desde });
        continue;
      }
      const tope = l.noPagues !== null ? Math.max(t.hasta, Math.floor(l.noPagues)) : Infinity;
      const precio = Math.min(precioMaxCompra(t.hasta), tope);
      ordenes.push({
        item: l.id, casa: t.origen, lado: 'comprar', precio, cantidad: t.n, oro_max: precio * t.n,
        caduca, nota: tr('Para {nom}', { nom: para }).slice(0, 200), precio_ref: t.desde,
        t_ref: ctx.mercado?.libro?.fotos[t.origen] ?? ctx.mercado?.porCasa.get(t.origen)?.get(l.id)?.t_foto ?? null,
      });
    }
  }
  for (const f of activas) {
    ordenes.push({
      item: f.receta.producto, casa: f.opcion.casa, lado: 'vender', precio: Math.max(1, Math.round(f.opcion.precioVenta * FACTOR_VENTA_MIN)),
      cantidad: f.unidades, oro_max: null, caduca, nota: tr('Fabricada'),
      precio_ref: f.opcion.producto.precio_min, t_ref: f.opcion.producto.t_foto,
    });
  }
  return { ordenes, alVendedor: [...vend.values()] };
}

/** Precio de vendedor por id: el de las recetas más lo que el addon vio en un vendedor. */
export function vendedorConfirmado(items: Iterable<{ item: number; precio: number }>): Record<string, number> {
  const vendedor: Record<string, number> = {};
  for (const p of PROFESIONES) Object.assign(vendedor, RECETAS_PROFESION[p].vendedor);
  for (const v of items) vendedor[String(v.item)] = v.precio;
  return vendedor;
}

/** Recetas rentables que el usuario puede fabricar (nivel, recetas sabidas, fiabilidad y margen), de más a menos oro/día. */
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
