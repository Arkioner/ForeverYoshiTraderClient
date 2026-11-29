import type { Receta } from './fabricar';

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
    pjs.add(f.pj.split('-')[0] || f.pj);
    const t = new Date(f.t).getTime();
    if (Number.isFinite(t) && (ultima === null || t > ultima)) ultima = t;
  }
  return { hechizos, personajes: [...pjs].sort(), ultima };
}

/**
 * ¿Tienes aprendida la receta? Manda el ajuste manual. Sin ajuste: si el addon ya ha leído recetas (`sabidas` con
 * algo), la tienes solo si algún personaje la sabe; si no hay lectura, se da por sabida la que no se aprende con objeto.
 */
export function tengoReceta(r: Receta, ovr: Record<number, boolean>, sabidas: Set<number> | null): boolean {
  const o = ovr[r.hechizo];
  if (o !== undefined) return o;
  if (sabidas && sabidas.size > 0) return sabidas.has(r.hechizo);
  return r.objetoReceta === false;
}
