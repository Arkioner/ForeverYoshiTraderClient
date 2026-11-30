import { RECETAS_ALQUIMIA, RECETAS_PELETERIA } from './fabricar';

export function leerLS(clave: string, defecto: string): string {
  try {
    return window.localStorage.getItem(clave) ?? defecto;
  } catch {
    return defecto;
  }
}
export function guardarLS(clave: string, valor: string) {
  try {
    window.localStorage.setItem(clave, valor);
  } catch {
    /* sin almacenamiento: no pasa nada */
  }
}

/** Preferencias de Fabricar guardadas en este navegador (nivel, presupuesto y "la tengo" por receta). */
export function leerPrefsFabricar(): { nivel: number; presupuesto: string; tengoOvr: Record<number, boolean> } {
  const tengoOvr: Record<number, boolean> = {};
  for (const r of [...RECETAS_ALQUIMIA.recetas, ...RECETAS_PELETERIA.recetas]) {
    const v = leerLS(`fyt.fab.tengo.${r.hechizo}`, '');
    if (v === '1' || v === '0') tengoOvr[r.hechizo] = v === '1';
  }
  return { nivel: Number(leerLS('fyt.fab.nivel', '300')) || 300, presupuesto: leerLS('fyt.fab.presupuesto', ''), tengoOvr };
}
