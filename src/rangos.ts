import raw from './rangos.json';
import { idioma } from './i18n';

/** Un instructor que enseña un rango de profesión. */
export interface InstructorRango {
  npc: number;
  nombre: string;
  /** título del NPC tal cual lo da el juego (en inglés) */
  titulo: string;
  mapa: number;
  zona: string;
  zonaEn: string;
  sitio: string | null;
  sitioEn: string | null;
  continente: number;
  wx: number;
  wy: number;
}

/** Un rango de profesión (Oficial, Experto, Artesano...). */
export interface Rango {
  /** tope de habilidad que da al aprenderlo (150, 225, 300) */
  max: number;
  rango: string;
  rangoEn: string;
  hechizo: number;
  /** habilidad necesaria para poder aprenderlo (50, 125, 200) */
  habilidad: number;
  /** nivel del personaje necesario */
  nivelPj: number;
  /** coste en cobre */
  coste: number;
  /** el primero es el preferido */
  instructores: InstructorRango[];
}

const LINEAS = (raw as { lineas: Record<string, Rango[]> }).lineas;
export const FUENTE_RANGOS = (raw as { fuente: string }).fuente;

/** El rango que viene después del tope actual (el de menor `max` por encima de `maximo`), sin mirar habilidad ni nivel. */
export function proximoRango(linea: number, maximo: number | null | undefined): Rango | null {
  const lista = LINEAS[String(linea)];
  if (!lista || typeof maximo !== 'number') return null;
  let mejor: Rango | null = null;
  for (const r of lista) if (r.max > maximo && (!mejor || r.max < mejor.max)) mejor = r;
  return mejor;
}

export type EstadoRango = 'puede' | 'falta_nivel';

/**
 * El rango que ya se puede aprender (la habilidad llega) y su estado: `puede` o `falta_nivel`
 * (el personaje tiene menos nivel que el exigido). null si no hay siguiente rango o aún falta habilidad.
 * Con `nivelPj` desconocido se da por cumplido.
 */
export function siguienteRango(
  linea: number, nivel: number | null | undefined, maximo: number | null | undefined, nivelPj: number | null | undefined,
): { rango: Rango; estado: EstadoRango } | null {
  const r = proximoRango(linea, maximo);
  if (!r || typeof nivel !== 'number' || nivel < r.habilidad) return null;
  if (typeof nivelPj === 'number' && nivelPj < r.nivelPj) return { rango: r, estado: 'falta_nivel' };
  return { rango: r, estado: 'puede' };
}

export const nombreRango = (r: Rango): string => (idioma() === 'en' ? r.rangoEn : r.rango);

/** "Campamento Mojache, Feralas" en el idioma activo (sitio solo si lo hay). */
export function lugarInstructor(i: InstructorRango): string {
  const en = idioma() === 'en';
  const sitio = en ? i.sitioEn : i.sitio;
  const zona = en ? i.zonaEn : i.zona;
  return sitio ? `${sitio}, ${zona}` : zona;
}
