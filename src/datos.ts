import { createClient } from '@supabase/supabase-js';
import { SUPABASE_KEY, SUPABASE_URL } from './config';
import type { EstadoFila, HistorialFila, Objeto, Resumen } from './tipos';

/** Hash con el que se cargó la página (antes de que supabase-js lo procese): puede traer la sesión del enlace mágico. */
export const HASH_INICIAL = window.location.hash;

export const supabase = createClient(SUPABASE_URL, SUPABASE_KEY, { auth: { persistSession: true, detectSessionInUrl: true } });

const PAGINA = 1000;

async function cargarTabla<T>(tabla: string, orden: string[]): Promise<T[]> {
  const { count, error } = await supabase.from(tabla).select('*', { count: 'exact', head: true });
  if (error) throw new Error(`${tabla}: ${error.message}`);
  const total = count ?? 0;
  const peticiones: Promise<T[]>[] = [];
  for (let a = 0; a < total; a += PAGINA) {
    peticiones.push(
      (async () => {
        let q = supabase.from(tabla).select('*');
        for (const o of orden) q = q.order(o, { ascending: true });
        const { data, error: e } = await q.range(a, a + PAGINA - 1);
        if (e) throw new Error(`${tabla}: ${e.message}`);
        return (data ?? []) as T[];
      })(),
    );
  }
  return (await Promise.all(peticiones)).flat();
}

export interface Datos {
  resumen: Resumen[];
  objetos: Map<number, Objeto>;
  /** resumen indexado por casa y objeto */
  porCasa: Map<number, Map<number, Resumen>>;
  estado: EstadoFila[];
  cargadoEn: number;
}

export async function cargarDatos(): Promise<Datos> {
  const [resumen, objetos, estadoRes] = await Promise.all([
    cargarTabla<Resumen>('resumen', ['casa', 'item']),
    cargarTabla<Objeto>('objeto', ['id']),
    supabase.rpc('web_estado'),
  ]);
  if (estadoRes.error) throw new Error(`web_estado: ${estadoRes.error.message}`);
  const mapaObj = new Map<number, Objeto>();
  for (const o of objetos) mapaObj.set(o.id, o);
  const porCasa = new Map<number, Map<number, Resumen>>();
  for (const r of resumen) {
    let m = porCasa.get(r.casa);
    if (!m) porCasa.set(r.casa, (m = new Map()));
    m.set(r.item, r);
  }
  return { resumen, objetos: mapaObj, porCasa, estado: (estadoRes.data ?? []) as EstadoFila[], cargadoEn: Date.now() };
}

export async function cargarHistorial(item: number, dias = 30): Promise<HistorialFila[]> {
  const { data, error } = await supabase.rpc('web_historial', { p_item: item, p_dias: dias });
  if (error) throw new Error(`web_historial: ${error.message}`);
  return (data ?? []) as HistorialFila[];
}
