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

/** Topes de habilidad de los tres rangos (Oficial, Experto, Artesano). */
const TOPES = [150, 225, 300];
const topeSiguiente = (maximo: number): number | null => TOPES.find((t) => t > maximo) ?? null;

/**
 * El rango que viene justo después del tope actual (150, 225 o 300), sin mirar habilidad ni nivel.
 * Si ese siguiente rango no se aprende de instructor (no está en la lista) devuelve null, nunca salta al siguiente:
 * `rangoSinInstructor` dice cuál es.
 */
export function proximoRango(linea: number, maximo: number | null | undefined): Rango | null {
  const lista = LINEAS[String(linea)];
  if (!lista || typeof maximo !== 'number') return null;
  const tope = topeSiguiente(maximo);
  return tope === null ? null : (lista.find((r) => r.max === tope) ?? null);
}

/** Un rango que no se aprende de un instructor normal: libro de vendedor o NPC dentro de una mazmorra. */
export interface RangoSinInstructor {
  max: number;
  rango: string;
  rangoEn: string;
  /** habilidad necesaria para poder aprenderlo */
  habilidad: number;
  /** libro (en inglés, tal cual en el juego) que se compra a un vendedor */
  libro?: string;
  /** NPC que lo enseña y dónde (en dentro de una mazmorra) */
  npc?: string;
  sitio?: string;
}

/**
 * Rangos que faltan en `rangos.json` por no enseñarlos un instructor, por línea de habilidad. Cocina y primeros auxilios
 * (Experto por libro, Artesano por misión) no tienen aviso y no están aquí.
 */
const SIN_INSTRUCTOR: Record<number, RangoSinInstructor[]> = {
  356: [{ max: 225, rango: 'Experto', rangoEn: 'Expert', habilidad: 150, libro: 'Expert Fishing - The Bass and You' }],
  333: [{ max: 300, rango: 'Artesano', rangoEn: 'Artisan', habilidad: 225, npc: 'Annora', sitio: 'Uldaman' }],
};

/** El siguiente rango (el que toca tras `maximo`) cuando no se aprende de instructor; null si sí o si no hay. */
export function rangoSinInstructor(linea: number, maximo: number | null | undefined): RangoSinInstructor | null {
  if (typeof maximo !== 'number') return null;
  const tope = topeSiguiente(maximo);
  return SIN_INSTRUCTOR[linea]?.find((r) => r.max === tope) ?? null;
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
