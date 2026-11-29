// Uso: node herramientas/recetas_todas.mjs [ruta/Recipes.lua]
// Lee las recetas de todas las profesiones (addon ForeverRecipes) y genera src/recetas/todas.json (compacto).
// Además añade "vendedor": precio mínimo por unidad de los vendedores no exclusivos de Alianza (herramientas/datos/Sources.lua).
// Cada receta: [hechizo, linea, skill, producto, cantidad, [mat, n, mat, n, ...], objetoReceta | 0]
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const aqui = dirname(fileURLToPath(import.meta.url));
const entrada = resolve(process.argv[2] ?? resolve(aqui, 'datos/Recipes.lua'));
const entradaSources = resolve(aqui, 'datos/Sources.lua');
const salida = resolve(aqui, '../src/recetas/todas.json');
const texto = readFileSync(entrada, 'utf8');

const ini = texto.indexOf('ns.Recipes = {');
if (ini < 0) throw new Error('No encuentro ns.Recipes');
const fin = texto.indexOf('\n}', ini);
const lineasTexto = texto.slice(ini, fin).split('\n');

const lineas = {
  171: 'Alquimia', 164: 'Herrería', 165: 'Peletería', 197: 'Sastrería', 202: 'Ingeniería', 185: 'Cocina',
  333: 'Encantamiento', 186: 'Minería', 129: 'Primeros auxilios', 182: 'Herboristería', 356: 'Pesca', 393: 'Desuello', 40: 'Venenos',
};
const re = /^\[(\d+)\]=\{(\d+),\{([\d.,]*)\},\{([\d.,]*)\},(false|\{([\d.]+),([\d.]+)\}),(false|\d+),[^}]*\},?\s*$/;
const recetas = [];
const descartadas = [];
for (const l of lineasTexto) {
  if (!/^\[\d+\]=/.test(l)) continue;
  const m = l.match(re);
  if (!m) { descartadas.push(l); continue; }
  if (m[5] === 'false') continue; // encantamientos: sin objeto de salida
  const linea = Number(m[2]);
  if (!lineas[linea]) lineas[linea] = 'Otra';
  const skill = Number((m[3].split(',')[0]) || 0);
  const n = m[4].split(',').filter(Boolean).map(Number);
  recetas.push([Number(m[1]), linea, skill, Number(m[6]), Number(m[7]), n, m[8] === 'false' ? 0 : Number(m[8])]);
}
const vendedor = {};
const src = readFileSync(entradaSources, 'utf8');
const si = src.indexOf('ns.VendorSellers = {');
if (si < 0) throw new Error('No encuentro ns.VendorSellers');
const sf = src.indexOf('\n}', si);
for (const l of src.slice(si, sf).split('\n')) {
  const m = l.match(/^\[(\d+)\]=\{(.*)\},?\s*$/);
  if (!m) continue;
  let min = Infinity;
  for (const e of m[2].split('},{')) {
    if (/\["faction"\]="A"/.test(e)) continue;
    const p = e.match(/\["price"\]=(\d+(?:\.\d+)?)/);
    if (p && Number(p[1]) > 0) min = Math.min(min, Number(p[1]));
  }
  if (isFinite(min)) vendedor[m[1]] = min;
}
mkdirSync(dirname(salida), { recursive: true });
writeFileSync(salida, JSON.stringify({ lineas, recetas, vendedor }) + '\n');
console.log(`precios 2320/2321/3371: ${vendedor[2320]} ${vendedor[2321]} ${vendedor[3371]}`);
console.log(`${recetas.length} recetas, ${Object.keys(vendedor).length} materiales de vendedor -> ${salida}; sin entender: ${descartadas.length}`);
for (const d of descartadas.slice(0, 5)) console.log('  ', d);
