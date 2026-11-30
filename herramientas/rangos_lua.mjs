// Genera Rangos.lua (datos de rangos de profesión e instructores) para el addon desde src/rangos.json.
// Uso: node herramientas/rangos_lua.mjs [carpeta-del-addon]
//   por defecto: /mnt/project-files/forever-yoshi-trader/ForeverYoshiTrader
import { readFileSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const aqui = dirname(fileURLToPath(import.meta.url))
const datos = JSON.parse(readFileSync(join(aqui, '..', 'src', 'rangos.json'), 'utf8'))
const destino = join(process.argv[2] ?? '/mnt/project-files/forever-yoshi-trader/ForeverYoshiTrader', 'Rangos.lua')

const s = (v) => (v == null ? 'nil' : JSON.stringify(String(v))) // JSON es un literal de texto válido en Lua para este contenido
const n = (v) => String(v)

function instructor(i) {
  const c = [`npc=${n(i.npc)}`, `nombre=${s(i.nombre)}`, `titulo=${s(i.titulo)}`, `mapa=${n(i.mapa)}`, `zona=${s(i.zona)}`, `zonaEn=${s(i.zonaEn)}`]
  if (i.sitio != null) c.push(`sitio=${s(i.sitio)}`, `sitioEn=${s(i.sitioEn)}`)
  c.push(`continente=${n(i.continente)}`, `wx=${n(i.wx)}`, `wy=${n(i.wy)}`)
  return `{${c.join(',')}}`
}

function rango(r) {
  return `{max=${n(r.max)},rango=${s(r.rango)},rangoEn=${s(r.rangoEn)},hechizo=${n(r.hechizo)},habilidad=${n(r.habilidad)},nivelPj=${n(r.nivelPj)},coste=${n(r.coste)},instructores={\n    ${r.instructores.map(instructor).join(',\n    ')}}}`
}

const lineas = Object.keys(datos.lineas).sort((a, b) => Number(a) - Number(b))
const cuerpo = lineas.map((l) => `[${l}]={\n  ${datos.lineas[l].map(rango).join(',\n  ')}}`).join(',\n')
const salida = `local _, ns = ...
-- GENERADO por herramientas/rangos_lua.mjs (repo web) desde src/rangos.json. No editar a mano.
-- Fuente: ${datos.fuente}
-- ns.Rangos[linea] = { {max, rango, rangoEn, hechizo, habilidad (necesaria), nivelPj (del personaje), coste (cobre),
--   instructores = { {npc, nombre, titulo, mapa (uiMapID), zona, zonaEn, sitio, sitioEn, continente, wx, wy} } } }
-- El primer instructor de cada rango es el preferido. wx, wy: coordenadas de mundo del servidor.
ns.Rangos = {
${cuerpo}}
`
writeFileSync(destino, salida)
console.log(`escrito ${destino} (${salida.length} bytes)`)
