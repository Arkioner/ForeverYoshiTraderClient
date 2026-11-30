import { createClient } from '@supabase/supabase-js';
import { SUPABASE_KEY, SUPABASE_URL } from './config';
import { parsearLibro, unirLibros, type Libro } from './libro';
import type { FilaInventario } from './existencias';
import type { CasaId, EstadoFila, FuenteFila, HistorialFila, Objeto, Perfil, PrecioJuego, Resumen, VendedorItem } from './tipos';

/** Hash con el que se cargó la página (antes de que supabase-js lo procese): puede traer la sesión del enlace mágico. */
export const HASH_INICIAL = window.location.hash;

export const supabase = createClient(SUPABASE_URL, SUPABASE_KEY, { auth: { persistSession: true, detectSessionInUrl: true } });

const PAGINA = 1000;
const TANDA = 4;
const MAX_CONCURRENTES = 4;
const ESPERAS_MS = [1000, 3000, 6000];

/** La petición fue rechazada por falta de permisos (sesión caducada o sin sesión). */
export class ErrorPermisos extends Error {}

function esPermisos(r: { status: number; error: { code?: string } | null }): boolean {
  return r.status === 401 || r.status === 403 || r.error?.code === '42501' || r.error?.code === 'PGRST301';
}

function comprobar(tabla: string, r: { status: number; error: { code?: string; message: string } | null }) {
  if (!r.error) return;
  const m = `${tabla}: ${r.error.message}`;
  if (esPermisos(r)) throw new ErrorPermisos(m);
  throw new Error(m);
}

/** Timeout de la base (57014), red, 5xx o error de conexión de PostgREST; nunca permisos. */
function esTransitorio(r: { status: number; error: { code?: string; message: string } | null }): boolean {
  if (!r.error || esPermisos(r)) return false;
  const c = r.error.code ?? '';
  return c === '57014' || r.status === 0 || r.status >= 500 || /^PGRST00[0-3]$/.test(c) || /statement timeout|failed to fetch|networkerror|network request failed|load failed/i.test(r.error.message);
}

// Cola con como mucho MAX_CONCURRENTES peticiones a la vez en total.
let activas = 0;
const cola: (() => void)[] = [];
function adquirir(): Promise<void> {
  if (activas < MAX_CONCURRENTES) {
    activas++;
    return Promise.resolve();
  }
  return new Promise((res) => cola.push(res));
}
function liberar() {
  const sig = cola.shift();
  if (sig) sig();
  else activas--;
}

let enEspera = 0;
let alReintentar: ((ocupada: boolean) => void) | null = null;
/** Avisa (true/false) mientras alguna petición espera para reintentar. */
export function alCambiarOcupada(f: ((ocupada: boolean) => void) | null) {
  alReintentar = f;
}

/** Ejecuta una petición de lectura con cola de concurrencia y hasta 3 reintentos (1 s, 3 s, 6 s). */
async function pedir<R extends { status: number; error: { code?: string; message: string } | null }>(fn: () => PromiseLike<R>): Promise<R> {
  for (let i = 0; ; i++) {
    await adquirir();
    let r: R;
    try {
      r = await fn();
    } catch (e) {
      r = { status: 0, error: { message: e instanceof Error ? e.message : String(e) } } as R;
    } finally {
      liberar();
    }
    if (!esTransitorio(r) || i >= ESPERAS_MS.length) return r;
    if (enEspera++ === 0) alReintentar?.(true);
    await new Promise((res) => setTimeout(res, ESPERAS_MS[i]));
    if (--enEspera === 0) alReintentar?.(false);
  }
}

/** Páginas de 1000 por rangos, en tandas de 4 en paralelo, hasta que una venga con menos de 1000 filas (sin conteo previo). */
async function cargarTabla<T>(tabla: string, orden: string[]): Promise<T[]> {
  const out: T[] = [];
  for (let tanda = 0; ; tanda++) {
    const paginas = await Promise.all(
      Array.from({ length: TANDA }, async (_, j) => {
        const a = (tanda * TANDA + j) * PAGINA;
        const r = await pedir(() => {
          let q = supabase.from(tabla).select('*');
          for (const o of orden) q = q.order(o, { ascending: true });
          return q.range(a, a + PAGINA - 1);
        });
        comprobar(tabla, r);
        return (r.data ?? []) as T[];
      }),
    );
    let fin = false;
    for (const p of paginas) {
      out.push(...p);
      if (p.length < PAGINA) {
        fin = true;
        break;
      }
    }
    if (fin) return out;
  }
}

export interface Datos {
  resumen: Resumen[];
  /** resumen tal como lo da la API, sin los precios del juego encima */
  resumenApi: Resumen[];
  objetos: Map<number, Objeto>;
  /** resumen indexado por casa y objeto */
  porCasa: Map<number, Map<number, Resumen>>;
  estado: EstadoFila[];
  /** fuentes de datos por casa; null si no se pudieron cargar */
  fuentes: FuenteFila[] | null;
  /** objetos que un vendedor vende de verdad (confirmados a mano) */
  vendedorItems: Map<number, VendedorItem>;
  cargadoEn: number;
}

/** Sustituye el precio mínimo por el del último escaneo del juego (si lo hay). Los objetos solo presentes en precio_juego se ignoran. */
export function aplicarPrecioJuego(resumen: Resumen[], juego: PrecioJuego[]): Resumen[] {
  const mapa = new Map<string, PrecioJuego>();
  for (const j of juego) mapa.set(`${j.casa}:${j.item}`, j);
  return resumen.map((r) => {
    const j = mapa.get(`${r.casa}:${r.item}`);
    if (!j || !(j.precio_min > 0)) return r;
    const mediana = r.mediana !== null && r.mediana >= j.precio_min ? r.mediana : j.precio_min;
    return {
      ...r,
      precio_min: j.precio_min,
      listadas: j.cantidad,
      ofertas: j.ofertas,
      t_foto: j.t,
      mediana,
      profundidad: Math.min(r.profundidad, j.cantidad),
      fuentePrecio: 'juego' as const,
      quienPrecio: j.usuario ?? undefined,
      precioApi: r.precio_min,
    };
  });
}

function indexar(resumen: Resumen[]): Map<number, Map<number, Resumen>> {
  const porCasa = new Map<number, Map<number, Resumen>>();
  for (const r of resumen) {
    let m = porCasa.get(r.casa);
    if (!m) porCasa.set(r.casa, (m = new Map()));
    m.set(r.item, r);
  }
  return porCasa;
}

/** Vuelve a leer los precios del juego (`precio_juego`) y los pone encima del resumen ya cargado. */
export async function recargarPrecioJuego(datos: Datos): Promise<Datos> {
  const juego = await cargarTabla<PrecioJuego>('precio_juego', ['casa', 'item']);
  const resumen = aplicarPrecioJuego(datos.resumenApi, juego);
  return { ...datos, resumen, porCasa: indexar(resumen), cargadoEn: Date.now() };
}

/** Pide al servidor que recalcule los precios del juego ya. Devuelve 'ok', 'reciente' o 'en curso'. */
export async function refrescarPreciosJuego(): Promise<string> {
  const r = await pedir(() => supabase.rpc('web_refrescar_precios'));
  comprobar('web_refrescar_precios', r);
  return String(r.data ?? 'ok');
}

const LIBRO_MAX = 200;

/** Libro de ofertas (última foto de Blizzard) de los objetos pedidos, en tandas de 200. */
export async function cargarLibro(items: number[]): Promise<Libro> {
  const ids = [...new Set(items)];
  const partes: Libro[] = [];
  for (let i = 0; i < ids.length; i += LIBRO_MAX) {
    const trozo = ids.slice(i, i + LIBRO_MAX);
    const r = await pedir(() => supabase.rpc('web_libro', { p_items: trozo }));
    comprobar('web_libro', r);
    partes.push(parsearLibro(r.data, trozo));
  }
  return unirLibros(partes);
}

let cacheInventario: { uid: string; promesa: Promise<FilaInventario[]> } | null = null;

/** Existencias del usuario (tabla `inventario`). Se lee una vez y se guarda; `forzar` la vuelve a pedir. */
export function cargarInventario(uid: string, forzar = false): Promise<FilaInventario[]> {
  if (!forzar && cacheInventario && cacheInventario.uid === uid) return cacheInventario.promesa;
  const promesa = pedir(() => supabase.from('inventario').select('*').limit(10000)).then((r) => {
    comprobar('inventario', r);
    return (r.data ?? []) as FilaInventario[];
  });
  cacheInventario = { uid, promesa };
  promesa.catch(() => { if (cacheInventario?.promesa === promesa) cacheInventario = null; });
  return promesa;
}

export function olvidarInventario() {
  cacheInventario = null;
  cacheSabidas = null;
  cacheHabilidad = null;
}

/** Receta aprendida por un personaje (tabla `receta_sabida`, la rellena el addon). */
export interface RecetaSabida {
  pj: string;
  hechizo: number;
  t: string;
}
let cacheSabidas: { uid: string; promesa: Promise<RecetaSabida[]> } | null = null;

/** Recetas aprendidas de tus personajes. Si la tabla aún no existe o falla, se trata como vacía. */
export function cargarRecetasSabidas(uid: string, forzar = false): Promise<RecetaSabida[]> {
  if (!forzar && cacheSabidas && cacheSabidas.uid === uid) return cacheSabidas.promesa;
  const promesa = pedir(() => supabase.from('receta_sabida').select('pj,hechizo,t').limit(20000))
    .then((r) => (r.error ? [] : ((r.data ?? []) as RecetaSabida[])))
    .catch(() => [] as RecetaSabida[]);
  cacheSabidas = { uid, promesa };
  return promesa;
}

/** Nivel de una profesión de un personaje (tabla `habilidad`, la rellena el addon). `linea`: 171 alquimia, 165 peletería. */
export interface Habilidad {
  pj: string;
  linea: number;
  nivel: number;
  maximo: number | null;
  t: string;
}
let cacheHabilidad: { uid: string; promesa: Promise<Habilidad[]> } | null = null;

/** Niveles de profesión de tus personajes. Si la tabla aún no existe o falla, se trata como vacía. */
export function cargarHabilidad(uid: string, forzar = false): Promise<Habilidad[]> {
  if (!forzar && cacheHabilidad && cacheHabilidad.uid === uid) return cacheHabilidad.promesa;
  const promesa = pedir(() => supabase.from('habilidad').select('pj,linea,nivel,maximo,t').limit(2000))
    .then((r) => (r.error ? [] : ((r.data ?? []) as Habilidad[])))
    .catch(() => [] as Habilidad[]);
  cacheHabilidad = { uid, promesa };
  return promesa;
}

/** Oculta un personaje: borra su buzón e inventario y no vuelve a guardarse. */
export async function ocultarPersonaje(pj: string): Promise<number> {
  const r = await supabase.rpc('web_ocultar_pj', { p_pj: pj });
  if (r.error) throw new Error(`web_ocultar_pj: ${r.error.message}`);
  olvidarInventario();
  return Number(r.data ?? 0);
}

export async function cargarDatos(): Promise<Datos> {
  const [resumenApi, objetos, vendedorFilas, juego, estadoRes, fuentesRes] = await Promise.all([
    cargarTabla<Resumen>('resumen', ['casa', 'item']),
    cargarTabla<Objeto>('objeto', ['id']),
    cargarTabla<VendedorItem>('vendedor_item', ['item']),
    // Puede estar vacía o no existir todavía: sin ella simplemente se usa la API.
    cargarTabla<PrecioJuego>('precio_juego', ['casa', 'item']).catch((e: unknown) => {
      if (e instanceof ErrorPermisos) throw e;
      return [] as PrecioJuego[];
    }),
    pedir(() => supabase.rpc('web_estado')),
    pedir(() => supabase.rpc('web_fuentes')).then((r) => r, () => null),
  ]);
  comprobar('web_estado', estadoRes);
  const resumen = aplicarPrecioJuego(resumenApi, juego);
  const mapaObj = new Map<number, Objeto>();
  for (const o of objetos) mapaObj.set(o.id, o);
  const porCasa = indexar(resumen);
  return { resumen, resumenApi: resumenApi, objetos: mapaObj, porCasa, estado: (estadoRes.data ?? []) as EstadoFila[], fuentes: fuentesRes && !fuentesRes.error ? ((fuentesRes.data ?? []) as FuenteFila[]) : null, vendedorItems: new Map(vendedorFilas.map((v) => [v.item, v])), cargadoEn: Date.now() };
}

export async function cargarHistorial(item: number, dias = 30): Promise<HistorialFila[]> {
  const r = await pedir(() => supabase.rpc('web_historial', { p_item: item, p_dias: dias }));
  if (r.error) throw new Error(`web_historial: ${r.error.message}`);
  return (r.data ?? []) as HistorialFila[];
}

/** Perfil acumulado de ventas por hora y día de la semana (lo que ya no está en el historial por horas). */
export async function cargarPerfil(item: number): Promise<Perfil> {
  const r = await pedir(() => supabase.rpc('web_perfil', { p_item: item }));
  if (r.error) throw new Error(`web_perfil: ${r.error.message}`);
  const d = (r.data ?? {}) as { horas?: number[][]; dias?: number[][]; obs?: number[][] };
  const n = (x: number | undefined) => Number(x) || 0;
  return {
    horas: (d.horas ?? []).map((a) => ({ casa: a[0] as CasaId, hora: n(a[1]), vend: n(a[2]), oro: n(a[3]) })),
    dias: (d.dias ?? []).map((a) => ({ casa: a[0] as CasaId, dow: n(a[1]), vend: n(a[2]) })),
    obs: (d.obs ?? []).map((a) => ({ casa: a[0] as CasaId, hora: n(a[1]), dow: n(a[2]), n: n(a[3]) })),
  };
}

// ---------------------------------------------------------------- notas de objetos (tabla `nota_item`, compartida)

/** Todas las notas (si la tabla no existe o falla, vacío). */
export async function cargarNotas(): Promise<Map<number, { nota: string; t: string }>> {
  const r = await pedir(() => supabase.from('nota_item').select('item,nota,t').limit(5000));
  const m = new Map<number, { nota: string; t: string }>();
  if (r.error) return m;
  for (const f of (r.data ?? []) as { item: number; nota: string; t: string }[]) m.set(f.item, { nota: f.nota, t: f.t });
  return m;
}

/** Crea o cambia la nota de un objeto (el autor lo pone la base por defecto). */
export async function guardarNota(item: number, nota: string, t: string): Promise<void> {
  const r = await supabase.from('nota_item').upsert({ item, nota, t }, { onConflict: 'item' });
  if (r.error) throw new Error(r.error.message);
}

export async function borrarNota(item: number): Promise<void> {
  const r = await supabase.from('nota_item').delete().eq('item', item);
  if (r.error) throw new Error(r.error.message);
}
