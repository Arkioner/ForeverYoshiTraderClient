import { createClient } from '@supabase/supabase-js';
import { SUPABASE_KEY, SUPABASE_URL } from './config';
import type { EstadoFila, FuenteFila, HistorialFila, Objeto, Resumen, VendedorItem } from './tipos';

/** Hash con el que se cargó la página (antes de que supabase-js lo procese): puede traer la sesión del enlace mágico. */
export const HASH_INICIAL = window.location.hash;

export const supabase = createClient(SUPABASE_URL, SUPABASE_KEY, { auth: { persistSession: true, detectSessionInUrl: true } });

const PAGINA = 1000;

/** La petición fue rechazada por falta de permisos (sesión caducada o sin sesión). */
export class ErrorPermisos extends Error {}

function comprobar(tabla: string, r: { status: number; error: { code?: string; message: string } | null }) {
  if (!r.error) return;
  const m = `${tabla}: ${r.error.message}`;
  if (r.status === 401 || r.status === 403 || r.error.code === '42501' || r.error.code === 'PGRST301') throw new ErrorPermisos(m);
  throw new Error(m);
}

async function cargarTabla<T>(tabla: string, orden: string[]): Promise<T[]> {
  const c = await supabase.from(tabla).select('*', { count: 'exact', head: true });
  comprobar(tabla, c);
  const total = c.count ?? 0;
  const peticiones: Promise<T[]>[] = [];
  for (let a = 0; a < total; a += PAGINA) {
    peticiones.push(
      (async () => {
        let q = supabase.from(tabla).select('*');
        for (const o of orden) q = q.order(o, { ascending: true });
        const r = await q.range(a, a + PAGINA - 1);
        comprobar(tabla, r);
        return (r.data ?? []) as T[];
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
  /** fuentes de datos por casa; null si no se pudieron cargar */
  fuentes: FuenteFila[] | null;
  /** objetos que un vendedor vende de verdad (confirmados a mano) */
  vendedorItems: Map<number, VendedorItem>;
  cargadoEn: number;
}

export async function cargarDatos(): Promise<Datos> {
  const [resumen, objetos, vendedorFilas, estadoRes, fuentesRes] = await Promise.all([
    cargarTabla<Resumen>('resumen', ['casa', 'item']),
    cargarTabla<Objeto>('objeto', ['id']),
    cargarTabla<VendedorItem>('vendedor_item', ['item']),
    supabase.rpc('web_estado'),
    supabase.rpc('web_fuentes').then((r) => r, () => null),
  ]);
  comprobar('web_estado', estadoRes);
  const mapaObj = new Map<number, Objeto>();
  for (const o of objetos) mapaObj.set(o.id, o);
  const porCasa = new Map<number, Map<number, Resumen>>();
  for (const r of resumen) {
    let m = porCasa.get(r.casa);
    if (!m) porCasa.set(r.casa, (m = new Map()));
    m.set(r.item, r);
  }
  return { resumen, objetos: mapaObj, porCasa, estado: (estadoRes.data ?? []) as EstadoFila[], fuentes: fuentesRes && !fuentesRes.error ? ((fuentesRes.data ?? []) as FuenteFila[]) : null, vendedorItems: new Map(vendedorFilas.map((v) => [v.item, v])), cargadoEn: Date.now() };
}

export async function cargarHistorial(item: number, dias = 30): Promise<HistorialFila[]> {
  const { data, error } = await supabase.rpc('web_historial', { p_item: item, p_dias: dias });
  if (error) throw new Error(`web_historial: ${error.message}`);
  return (data ?? []) as HistorialFila[];
}
