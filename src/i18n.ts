import { createElement, Fragment, useSyncExternalStore, type ReactNode } from 'react';
import { EN } from './en';

/** Idiomas de la interfaz. El español es el de origen: las claves de `EN` son las frases en español. */
export type Idioma = 'es' | 'en';

const CLAVE_LS = 'fyt.idioma';

function leerInicial(): Idioma {
  try {
    return window.localStorage.getItem(CLAVE_LS) === 'en' ? 'en' : 'es';
  } catch {
    return 'es';
  }
}

let actual: Idioma = leerInicial();
const suscriptores = new Set<() => void>();

if (typeof document !== 'undefined') document.documentElement.lang = actual;

export function idioma(): Idioma {
  return actual;
}

export function setIdioma(i: Idioma): void {
  if (i === actual) return;
  actual = i;
  try {
    window.localStorage.setItem(CLAVE_LS, i);
  } catch {
    /* sin almacenamiento: el cambio vale solo para esta sesión */
  }
  if (typeof document !== 'undefined') document.documentElement.lang = i;
  for (const f of [...suscriptores]) f();
}

function suscribir(f: () => void): () => void {
  suscriptores.add(f);
  return () => { suscriptores.delete(f); };
}

/** Idioma actual como hook: el componente se vuelve a pintar al cambiarlo. */
export function useIdioma(): Idioma {
  return useSyncExternalStore(suscribir, idioma, () => 'es' as Idioma);
}

/** Configuración regional de números, fechas y ordenación según el idioma. */
export function locale(): string {
  return actual === 'en' ? 'en-GB' : 'es-ES';
}

/** Compara textos con las reglas del idioma actual (para ordenar nombres). */
export function comparar(a: string, b: string): number {
  return a.localeCompare(b, actual === 'en' ? 'en' : 'es');
}

const faltan = new Set<string>();

function interpolar(s: string, vars?: Record<string, string | number>): string {
  if (!vars) return s;
  return s.replace(/\{(\w+)\}/g, (m, k: string) => (k in vars ? String(vars[k]) : m));
}

/**
 * Traduce una frase escrita en español. En español la devuelve tal cual; en inglés busca su traducción en `EN`
 * y, si no la hay, deja el español. `{nombre}` se sustituye por `vars.nombre` en ambos idiomas.
 */
export function tr(es: string, vars?: Record<string, string | number>): string {
  if (actual === 'es') return interpolar(es, vars);
  const en = EN[es];
  if (en === undefined) {
    if (import.meta.env.DEV && !faltan.has(es)) {
      faltan.add(es);
      console.warn(`[i18n] sin traducción al inglés: ${JSON.stringify(es)}`);
    }
    return interpolar(es, vars);
  }
  return interpolar(en, vars);
}

/** Marca una cadena española para que el script de claves la compruebe; se traduce al mostrarla con `tr()`. No hace nada más. */
export function T(es: string): string {
  return es;
}

/**
 * Como `tr` pero los huecos `{nombre}` se rellenan con nodos de React (precios, enlaces, negritas...).
 * El orden de las palabras puede cambiar entre idiomas porque el hueco viaja dentro de la frase.
 */
export function trx(es: string, vars: Record<string, ReactNode>): ReactNode {
  const texto = tr(es);
  const partes = texto.split(/(\{\w+\})/);
  return createElement(
    Fragment,
    null,
    ...partes.map((p, i) => {
      const m = /^\{(\w+)\}$/.exec(p);
      return m && m[1] in vars ? createElement(Fragment, { key: i }, vars[m[1]]) : p;
    }),
  );
}

/** Nombre del objeto en el idioma actual: el inglés si hay y se pide, si no el español. */
export function nombreObjeto(o: { nombre: string | null; nombre_en?: string | null } | null | undefined): string | null {
  if (!o) return null;
  if (actual === 'en' && o.nombre_en) return o.nombre_en;
  return o.nombre ?? o.nombre_en ?? null;
}
