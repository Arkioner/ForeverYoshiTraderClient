import type { Receta } from './fabricar';
import { mismoPj, nombrePj } from './personajes';

/** Resumen de las recetas aprendidas leídas del juego (filas de `receta_sabida`). */
export interface Sabidas {
  hechizos: Set<number>;
  personajes: string[];
  /** lectura más reciente (ms), null si no hay filas */
  ultima: number | null;
}

export function resumirSabidas(filas: { pj: string; hechizo: number; t: string }[]): Sabidas {
  const hechizos = new Set<number>();
  const pjs = new Set<string>();
  let ultima: number | null = null;
  for (const f of filas) {
    hechizos.add(f.hechizo);
    pjs.add(nombrePj(f.pj));
    const t = new Date(f.t).getTime();
    if (Number.isFinite(t) && (ultima === null || t > ultima)) ultima = t;
  }
  return { hechizos, personajes: [...pjs].sort(), ultima };
}

/**
 * ¿Tienes aprendida la receta? Si el addon ya ha leído recetas (`sabidas` con algo), la tienes solo si el
 * personaje la sabe; si no hay lectura, se da por sabida la que no se aprende con objeto.
 */
export function tengoReceta(r: Receta, sabidas: Set<number> | null): boolean {
  if (sabidas && sabidas.size > 0) return sabidas.has(r.hechizo);
  return r.objetoReceta === false;
}

/** Un personaje con la línea de habilidad pedida. */
export interface PjProfesion {
  /** "Nombre Apellido-Reino" tal cual lo guarda el addon */
  pj: string;
  nivel: number;
  /** tope actual de habilidad; null = desconocido */
  maximo: number | null;
  /** nivel del personaje; null = desconocido */
  nivelPj: number | null;
  t: string;
}

/** Personajes con esa línea (una fila por personaje, la más reciente), del mayor nivel al menor. */
export function personajesDeLinea(filas: { pj: string; linea: number; nivel: number; maximo: number | null; nivel_pj?: number | null; t: string }[], linea: number): PjProfesion[] {
  const por = new Map<string, PjProfesion>();
  for (const f of filas) {
    if (f.linea !== linea || !(f.nivel >= 0)) continue;
    const ya = por.get(f.pj);
    if (ya && new Date(ya.t).getTime() >= new Date(f.t).getTime()) continue;
    por.set(f.pj, { pj: f.pj, nivel: f.nivel, maximo: f.maximo && f.maximo > 0 ? f.maximo : null, nivelPj: f.nivel_pj && f.nivel_pj > 0 ? f.nivel_pj : null, t: f.t });
  }
  return [...por.values()].sort((a, b) => b.nivel - a.nivel || a.pj.localeCompare(b.pj));
}

/** El personaje guardado si sigue en la lista; si no, el de mayor nivel (la lista ya viene ordenada). */
export function elegirPersonaje(lista: PjProfesion[], guardado: string): PjProfesion | null {
  return lista.find((p) => p.pj === guardado) ?? lista.find((p) => guardado !== '' && mismoPj(p.pj, guardado)) ?? lista[0] ?? null;
}

/**
 * Recetas aprendidas de un personaje (`pj`) entre las `hechizosProfesion` de la profesión pedida. Si ese personaje
 * no tiene ninguna de esa profesión leída (o no hay personaje), devuelve un conjunto vacío: se usa el supuesto de siempre.
 */
export function sabidasDePj(filas: { pj: string; hechizo: number; t: string }[], pj: string | null, hechizosProfesion: Set<number>): Sabidas {
  const propias = pj === null ? [] : filas.filter((f) => f.pj === pj && hechizosProfesion.has(f.hechizo));
  return resumirSabidas(propias);
}
