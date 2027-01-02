/**
 * Los personajes llegan del addon como "Nombre Apellido-Reino" (el reino puede venir vacío: "Ana Uno-"). Los datos
 * anteriores al addon 0.10.36 llevaban solo el nombre: "Ana-Reino".
 */

/** Nombre y apellido, sin el reino (lo que va tras el último guion). */
export function nombrePj(pj: string): string {
  const i = pj.lastIndexOf('-');
  return i > 0 ? pj.slice(0, i) : pj;
}

/** ¿El mismo personaje? Una clave antigua sin apellido vale por cualquiera con ese nombre. */
export function mismoPj(a: string, b: string): boolean {
  if (a === b) return true;
  const corta = (pj: string) => pj.replace(/^(\S+)\s.*(-[^-]*)$/, '$1$2');
  return corta(a) === b || a === corta(b);
}

/** Texto para listas: el reino solo si viene relleno. */
export const textoPj = (pj: string) => pj.replace(/-$/, '');
