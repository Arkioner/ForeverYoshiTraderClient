import rawEncantamiento from './recetas/encantamiento.json';

/**
 * Servicios: recetas cuyo producto no es un objeto sino un efecto (los encantamientos). Su producto es `-hechizo`
 * (id negativo) y no existe en la subasta, ni en `objeto`, ni tiene página: no se consulta ni se enlaza.
 */
export const esServicio = (id: number): boolean => id < 0;

const NOMBRES = new Map<number, string>();
for (const r of (rawEncantamiento as { recetas: { producto: number; nombreEn: string }[] }).recetas) {
  if (r.producto < 0 && r.nombreEn) NOMBRES.set(r.producto, r.nombreEn);
}

/** Nombre (en inglés, como lo da el juego) de un servicio; null si el id no es un servicio conocido. */
export const nombreServicio = (id: number): string | null => NOMBRES.get(id) ?? null;
