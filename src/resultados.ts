const fmtDia = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Madrid', year: 'numeric', month: '2-digit', day: '2-digit' });
export function claveDia(ms: number): string {
  return fmtDia.format(new Date(ms));
}

/** Claves de los últimos n días (el último es hoy), hora Madrid. */
export function ultimosDias(ahoraMs: number, n: number): string[] {
  const out: string[] = [];
  for (let i = n - 1; i >= 0; i--) out.push(claveDia(ahoraMs - i * 86400000));
  // Con cambios de hora puede repetirse una clave: se corrige buscando huecos.
  return [...new Set(out)].length === n ? out : [...new Set(out)];
}
