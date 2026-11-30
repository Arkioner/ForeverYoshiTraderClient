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

/** Preferencias de Fabricar guardadas en este navegador (solo el presupuesto, que es un ajuste). */
export function leerPrefsFabricar(): { presupuesto: string } {
  return { presupuesto: leerLS('fyt.fab.presupuesto', '') };
}
