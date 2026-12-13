import type { OpcionVenta, Receta } from './fabricar';
import { num, precioTexto } from './formato';
import { T, tr } from './i18n';
import { CASAS } from './tipos';

/** Trozo de la frase: texto suelto, un precio (en cobre) o el nombre de un objeto. */
export type Parte = string | { precio: number } | { objeto: number };

/** Rellena los `{hueco}` de una frase ya traducida con partes; lo que no es hueco queda como texto. */
function rellenar(tpl: string, vars: Record<string, Parte | Parte[]>): Parte[] {
  return tpl.split(/(\{\w+\})/).flatMap((p): Parte[] => {
    const m = /^\{(\w+)\}$/.exec(p);
    if (m && m[1] in vars) { const v = vars[m[1]]; return Array.isArray(v) ? v : [v]; }
    return p ? [p] : [];
  });
}

/** "a, b y c" / "a, b and c": comas y el conector del idioma antes del último. */
function unir(items: Parte[][]): Parte[] {
  const out: Parte[] = [];
  items.forEach((it, i) => {
    if (i > 0) out.push(i === items.length - 1 ? tr(T(' y ')) : ', ');
    out.push(...it);
  });
  return out;
}

/**
 * Frase en lenguaje llano de una receta: qué comprar, dónde y a qué precio, qué fabricar y dónde venderlo,
 * con el beneficio neto por unidad de producto. Usa la misma opción que muestra la tabla, así que cuadra con ella.
 * Compras: las de una fabricación (`receta.cantidad` unidades de producto).
 */
export function partesResumenReceta(receta: Receta, opcion: OpcionVenta): Parte[] {
  const varias = receta.cantidad > 1;
  const compras = opcion.mats.map((m) => {
    const sitio = m.origen === 'vendedor'
      ? tr(T('en el vendedor'))
      : tr(T('en {casa}'), { casa: CASAS[m.origen].nombre }) + (m.origen !== opcion.casa ? ' ' + tr(T('(por correo)')) : '');
    return rellenar(tr(T('{n} × {objeto} a {precio} {sitio}')), { n: String(m.n), objeto: { objeto: m.id }, precio: { precio: m.precio }, sitio });
  });
  const casa = CASAS[opcion.casa];
  const perdida = opcion.beneficioUnidad < 0;
  const signo = opcion.margen > 0 ? '+' : opcion.margen < 0 ? '-' : '';
  const margen = signo + num(Math.abs(opcion.margen) * 100);
  const fab = rellenar(
    tr(T(varias
      ? 'Fabrica {n} × {producto} (coste {coste} por unidad) y véndelas en {casa} a {precio}: cobras {neto} por unidad tras la comisión del {com} %.'
      : 'Fabrica {n} × {producto} (coste {coste}) y véndela en {casa} a {precio}: cobras {neto} tras la comisión del {com} %.')),
    { n: String(receta.cantidad), producto: { objeto: receta.producto }, coste: { precio: Math.round(opcion.costeUnidad) }, casa: casa.nombre, precio: { precio: opcion.precioVenta }, neto: { precio: Math.round(opcion.ventaNeta) }, com: num(casa.comision * 100) },
  );
  const res = rellenar(
    tr(T(perdida ? 'Pérdida neta: {ben} por unidad ({margen} %).' : 'Beneficio neto: {ben} por unidad ({margen} %).')),
    { ben: { precio: Math.round(Math.abs(opcion.beneficioUnidad)) }, margen },
  );
  const out: Parte[] = [
    ...rellenar(tr(T(varias ? 'Por cada fabricación, compra {lista}.' : 'Compra {lista}.')), { lista: unir(compras) }),
    ' ', ...fab, ' ', ...res,
  ];
  if (opcion.orientativo) out.push(' ', tr(T('(precios orientativos: precio mínimo, sin recorrer las ofertas)')));
  return out;
}

/** Mismo contenido que `ResumenReceta` en texto plano (tests, accesibilidad). `nombre` da el nombre de un objeto. */
export function textoResumenReceta(receta: Receta, opcion: OpcionVenta, nombre: (id: number) => string): string {
  return partesResumenReceta(receta, opcion)
    .map((p) => (typeof p === 'string' ? p : 'precio' in p ? precioTexto(p.precio) : nombre(p.objeto)))
    .join('');
}
