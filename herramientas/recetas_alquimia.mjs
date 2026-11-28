// Uso: node herramientas/recetas_alquimia.mjs [ruta/Alquimia.lua]
// Lee las recetas de alquimia del addon y genera src/recetas/alquimia.json.
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const aqui = dirname(fileURLToPath(import.meta.url));
const entrada = resolve(process.argv[2] ?? resolve(aqui, 'datos/Alquimia.lua'));
const salida = resolve(aqui, '../src/recetas/alquimia.json');
const texto = readFileSync(entrada, 'utf8');

function bloque(nombre) {
  const i = texto.indexOf(`local ${nombre} = {`);
  if (i < 0) throw new Error(`No encuentro la tabla ${nombre}`);
  const ini = texto.indexOf('{', i);
  const fin = texto.indexOf('\n}', ini);
  return texto.slice(ini, fin);
}

const valor = (s) => (s === 'false' ? false : s === 'true' ? true : Number(s));

const recetas = [];
for (const l of bloque('recetas').split('\n')) {
  const m = l.match(/^\[(\d+)\]=\{(\d+),(\d+),(\d+),\{([\d,]*)\},([^,]+),([^,]+),([^,]+),([^,]+),([^,]+),([^,}]+)\},?\s*(?:--\s*(.*))?$/);
  if (!m) continue;
  const n = m[5].split(',').filter(Boolean).map(Number);
  const mats = [];
  for (let i = 0; i < n.length; i += 2) mats.push([n[i], n[i + 1]]);
  recetas.push({
    hechizo: Number(m[1]), skill: Number(m[2]), producto: Number(m[3]), cantidad: Number(m[4]), mats,
    amarillo: valor(m[6]), gris: valor(m[7]), objetoReceta: valor(m[8]),
    costeInstructor: valor(m[9]), costeVendedor: valor(m[10]), seLiga: valor(m[11]),
    nombreEn: (m[12] ?? '').trim(), transmutacion: /^Transmute/.test((m[12] ?? '').trim()),
  });
}
const vendedor = {};
for (const l of bloque('vendedor').split('\n')) {
  const m = l.match(/^\[(\d+)\]=(\d+)/);
  if (m) vendedor[m[1]] = Number(m[2]);
}
mkdirSync(dirname(salida), { recursive: true });
writeFileSync(salida, JSON.stringify({ recetas, vendedor }, null, 1) + '\n');
console.log(`${recetas.length} recetas, ${Object.keys(vendedor).length} materiales de vendedor -> ${salida}`);
