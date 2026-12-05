// Uso: node herramientas/recetas_profesion.mjs [<Seccion.lua> <salida.json> [--transmutaciones]]
// Lee las recetas de una profesión del addon (Secciones/*.lua) y genera el JSON de src/recetas/.
// Sin argumentos genera las cuatro: Alquimia.lua -> alquimia.json (con transmutaciones), Peleteria.lua -> peleteria.json, Cocina.lua -> cocina.json y PrimerosAuxilios.lua -> primeros_auxilios.json.
// El bloque `vendedor` es opcional (si no está, queda vacío).
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const aqui = dirname(fileURLToPath(import.meta.url));

function generar(entrada, salida, transmutaciones) {
  const texto = readFileSync(entrada, 'utf8');
  const bloque = (nombre, obligatorio) => {
    const i = texto.indexOf(`local ${nombre} = {`);
    if (i < 0) {
      if (obligatorio) throw new Error(`No encuentro la tabla ${nombre} en ${entrada}`);
      return '';
    }
    const ini = texto.indexOf('{', i);
    const fin = texto.indexOf('\n}', ini);
    return texto.slice(ini, fin);
  };
  const valor = (s) => (s === 'false' ? false : s === 'true' ? true : Number(s));
  const recetas = [];
  for (const l of bloque('recetas', true).split('\n')) {
    const m = l.match(/^\[(\d+)\]=\{(\d+),(\d+),(\d+),\{([\d,]*)\},([^,]+),([^,]+),([^,]+),([^,]+),([^,]+),([^,}]+)\},?\s*(?:--\s*(.*))?$/);
    if (!m) continue;
    const n = m[5].split(',').filter(Boolean).map(Number);
    const mats = [];
    for (let i = 0; i < n.length; i += 2) mats.push([n[i], n[i + 1]]);
    const nombreEn = (m[12] ?? '').trim();
    recetas.push({
      hechizo: Number(m[1]), skill: Number(m[2]), producto: Number(m[3]), cantidad: Number(m[4]), mats,
      amarillo: valor(m[6]), gris: valor(m[7]), objetoReceta: valor(m[8]),
      costeInstructor: valor(m[9]), costeVendedor: valor(m[10]), seLiga: valor(m[11]),
      nombreEn, transmutacion: transmutaciones && /^Transmute/.test(nombreEn),
    });
  }
  const vendedor = {};
  for (const l of bloque('vendedor', false).split('\n')) {
    const m = l.match(/^\[(\d+)\]=(\d+)/);
    if (m) vendedor[m[1]] = Number(m[2]);
  }
  mkdirSync(dirname(salida), { recursive: true });
  writeFileSync(salida, JSON.stringify({ recetas, vendedor }, null, 1) + '\n');
  console.log(`${recetas.length} recetas, ${Object.keys(vendedor).length} materiales de vendedor -> ${salida}`);
}

const args = process.argv.slice(2);
if (args.length === 0) {
  generar(resolve(aqui, 'datos/Alquimia.lua'), resolve(aqui, '../src/recetas/alquimia.json'), true);
  generar(resolve(aqui, 'datos/Peleteria.lua'), resolve(aqui, '../src/recetas/peleteria.json'), false);
  generar(resolve(aqui, 'datos/Cocina.lua'), resolve(aqui, '../src/recetas/cocina.json'), false);
  generar(resolve(aqui, 'datos/PrimerosAuxilios.lua'), resolve(aqui, '../src/recetas/primeros_auxilios.json'), false);
} else {
  const pos = args.filter((a) => !a.startsWith('--'));
  if (pos.length < 2) throw new Error('Uso: recetas_profesion.mjs <Seccion.lua> <salida.json> [--transmutaciones]');
  generar(resolve(pos[0]), resolve(pos[1]), args.includes('--transmutaciones'));
}
