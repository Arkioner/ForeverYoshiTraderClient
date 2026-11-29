import { supabase, type Datos } from './datos';
import { RECETAS_ALQUIMIA, calcularRecetas, planDeFilas, vendedorConfirmado, type Mercado } from './fabricar';
import { guardarFijado, leerFijado, restaurarFilas, type PlanFijado } from './planFijado';
import { nombrePorDefecto, planATanda, planVacio, type PlanTanda, type Tanda } from './tandas';
import { nombreObjeto as nombreEn } from './i18n';

const msg = (e: { message: string }) => e.message;

export async function cargarTandas(): Promise<Tanda[]> {
  const r = await supabase.from('tanda').select('*').order('creada', { ascending: false }).limit(500);
  if (r.error) throw new Error(msg(r.error));
  return (r.data ?? []) as Tanda[];
}

export async function cargarManuales(): Promise<Map<number, number | null>> {
  const r = await supabase.from('buzon_tanda').select('buzon_id,tanda').limit(10000);
  if (r.error) throw new Error(msg(r.error));
  return new Map((r.data ?? []).map((x: { buzon_id: number; tanda: number | null }) => [x.buzon_id, x.tanda]));
}

export async function crearTanda(nombre: string, plan: PlanTanda, creadaMs: number): Promise<Tanda> {
  const r = await supabase.from('tanda').insert({ nombre, plan, creada: new Date(creadaMs).toISOString() }).select().single();
  if (r.error) throw new Error(msg(r.error));
  return r.data as Tanda;
}

export async function crearTandaVacia(nombre: string, creadaMs: number): Promise<Tanda> {
  return crearTanda(nombre, planVacio(creadaMs), creadaMs);
}

export async function renombrarTanda(id: number, nombre: string): Promise<void> {
  const r = await supabase.from('tanda').update({ nombre }).eq('id', id);
  if (r.error) throw new Error(msg(r.error));
}

/** `cerrada`: ISO de cuándo se cierra, o null para reabrirla. */
export async function cerrarTanda(id: number, cerrada: string | null): Promise<void> {
  const r = await supabase.from('tanda').update({ cerrada }).eq('id', id);
  if (r.error) throw new Error(msg(r.error));
}

export async function borrarTanda(id: number): Promise<void> {
  const r = await supabase.from('tanda').delete().eq('id', id);
  if (r.error) throw new Error(msg(r.error));
}

/** 'auto' borra la asignación manual; 'ninguna' guarda tanda = null; un número la asigna a esa tanda. */
export async function asignarManual(uid: string, buzonId: number, v: 'auto' | 'ninguna' | number): Promise<void> {
  if (v === 'auto') {
    const r = await supabase.from('buzon_tanda').delete().eq('buzon_id', buzonId);
    if (r.error) throw new Error(msg(r.error));
    return;
  }
  const r = await supabase.from('buzon_tanda').upsert({ usuario: uid, buzon_id: buzonId, tanda: v === 'ninguna' ? null : v }, { onConflict: 'usuario,buzon_id' });
  if (r.error) throw new Error(msg(r.error));
}

// Planes fijados cuya tanda se está creando ahora mismo o ya falló en esta sesión (para no duplicar ni reintentar sin parar).
const enCurso = new Set<number>();
const fallidos = new Set<number>();

/**
 * Crea la tanda de un plan fijado (creada = cuándo se fijó) y guarda su id en el plan fijado local.
 * Devuelve el id, o null si ya tenía o se está creando. Lanza si el insert falla.
 */
export async function registrarTanda(f: PlanFijado, plan: PlanTanda): Promise<number | null> {
  if (f.tanda !== undefined || enCurso.has(f.t)) return null;
  enCurso.add(f.t);
  try {
    const t = await crearTanda(nombrePorDefecto(f.t), plan, f.t);
    const actual = leerFijado();
    if (actual && actual.t === f.t) guardarFijado({ ...actual, tanda: t.id });
    return t.id;
  } catch (e) {
    fallidos.add(f.t);
    throw e;
  } finally {
    enCurso.delete(f.t);
  }
}

/** Reconstruye la previsión de un plan fijado antiguo con los datos actuales (se marca `aproximado`). */
export function reconstruirPlan(f: PlanFijado, datos: Datos, ahora: number): PlanTanda | null {
  const mercado: Mercado = { porCasa: datos.porCasa, objetos: datos.objetos };
  const resultados = calcularRecetas(mercado, ahora, vendedorConfirmado(datos.vendedorItems.values()));
  const filas = restaurarFilas(f, resultados);
  if (filas.length === 0) return null;
  const plan = planATanda(planDeFilas(filas, { mercado, existencias: null }), f.t, (id) => nombreEn(datos.objetos.get(id)) ?? String(id), true);
  // de lo fijado se conserva lo que sí se guardó: unidades necesarias y precio de referencia
  for (const m of plan.mats) {
    const fm = f.mats.find((x) => x.id === m.item);
    if (!fm) continue;
    m.necesaria = fm.necesaria; m.yaTenias = 0; m.comprar = fm.necesaria;
    if (fm.precioRef !== null) { m.precioMedio = fm.precioRef; m.coste = fm.precioRef * fm.necesaria; }
    m.noPagues = fm.noPagues === null ? null : Math.floor(fm.noPagues);
  }
  plan.inversion = plan.mats.reduce((s, m) => s + m.coste, 0);
  return plan;
}

/** Si hay un plan fijado sin tanda (fijado antes de que existieran), crea su tanda. Devuelve true si la creó. */
export async function enlazarFijadoAntiguo(datos: Datos, ahora: number): Promise<boolean> {
  const f = leerFijado();
  if (!f || f.tanda !== undefined || enCurso.has(f.t) || fallidos.has(f.t)) return false;
  if (RECETAS_ALQUIMIA.recetas.length === 0) return false;
  const plan = reconstruirPlan(f, datos, ahora);
  if (!plan) return false;
  try {
    return (await registrarTanda(f, plan)) !== null;
  } catch {
    return false;
  }
}
