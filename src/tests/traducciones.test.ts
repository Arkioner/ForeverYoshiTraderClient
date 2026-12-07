import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { EN } from '../en';
import { T, tr, trx } from '../i18n';

const SRC = fileURLToPath(new URL('..', import.meta.url));

function archivos(dir: string): string[] {
  const out: string[] = [];
  for (const n of readdirSync(dir)) {
    const p = join(dir, n);
    if (statSync(p).isDirectory()) {
      if (n !== 'tests') out.push(...archivos(p));
    } else if (/\.tsx?$/.test(n) && !/\.test\.tsx?$/.test(n) && n !== 'en.ts') out.push(p);
  }
  return out;
}

/** Literales pasados como primer argumento a tr(, T( o trx( (comillas simples, dobles o comillas invertidas sin ${}). */
const RE = /(?<![\w$.])(?:tr|T|trx)\(\s*(?:'((?:[^'\\\n]|\\.)*)'|"((?:[^"\\\n]|\\.)*)"|`((?:[^`\\$]|\\.|\$(?!\{))*)`)/g;

function desescapar(s: string, comilla: string): string {
  return s.replace(/\\(.)/g, (_m, c: string) => (c === 'n' ? '\n' : c === comilla || c === '\\' ? c : c === 't' ? '\t' : `\\${c}`));
}

function claves(): { clave: string; donde: string }[] {
  const out: { clave: string; donde: string }[] = [];
  for (const f of archivos(SRC)) {
    const txt = readFileSync(f, 'utf8');
    for (const m of txt.matchAll(RE)) {
      const [s, c] = m[1] !== undefined ? [m[1], "'"] : m[2] !== undefined ? [m[2], '"'] : [m[3], '`'];
      const linea = txt.slice(0, m.index).split('\n').length;
      out.push({ clave: desescapar(s, c), donde: `${relative(SRC, f)}:${linea}` });
    }
  }
  return out;
}

describe('traducciones al inglés', () => {
  const todas = claves();
  it('el escáner encuentra las llamadas (no está roto)', () => {
    expect(todas.length).toBeGreaterThan(300);
  });
  it('toda cadena de tr() / T() / trx() tiene su traducción en EN', () => {
    const faltan = todas.filter((x) => !(x.clave in EN)).map((x) => `${x.donde}  ${JSON.stringify(x.clave)}`);
    expect(faltan).toEqual([]);
  });
  it('las traducciones conservan los huecos {nombre} de la frase original', () => {
    const huecos = (s: string) => [...s.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort().join(',');
    const mal = Object.entries(EN).filter(([es, en]) => huecos(es) !== huecos(en)).map(([es]) => es);
    expect(mal).toEqual([]);
  });
  it('en español tr() devuelve la frase e interpola los huecos', () => {
    expect(tr('Hola {n}', { n: 3 })).toBe('Hola 3');
    expect(tr('Sin huecos')).toBe('Sin huecos');
    expect(tr('Falta {x}', {})).toBe('Falta {x}');
  });
  it('T() no cambia la cadena', () => {
    expect(T('lunes')).toBe('lunes');
  });
  it('trx() devuelve un nodo con los huecos', () => {
    expect(trx('a {x} b', { x: 'X' })).toBeTruthy();
  });
});
