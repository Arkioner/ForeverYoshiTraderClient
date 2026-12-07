// Genera/actualiza src/rangos.json (rangos de profesión e instructores Horda/neutrales) desde CMaNGOS classic-db.
//
// Uso:
//   1) Descargar y descomprimir el volcado (GPL-3.0; carpeta nueva y vacía, p. ej. /tmp/cmdb):
//        curl -sO https://raw.githubusercontent.com/cmangos/classic-db/master/Full_DB/ClassicDB_1_12_1_z2815.sql.gz
//        gzip -dk ClassicDB_1_12_1_z2815.sql.gz
//      (los datos de los instructores están en las tablas npc_trainer / npc_trainer_template, creature_template,
//       creature y creature_spawn_entry de ese volcado; el repo trae además Updates/*.sql con cambios posteriores
//       que no hacen falta para estas profesiones).
//   2) node herramientas/rangos_extraer.mjs /tmp/cmdb/ClassicDB_1_12_1_z2815.sql [--verificar-existentes]
//      Añade (o rehace) las líneas de LINEAS_NUEVAS en src/rangos.json; las demás líneas no se tocan.
//      Con --verificar-existentes compara además lo que sale del volcado para 171/165/185/129 con lo ya guardado.
//
// Criterios (los mismos que las líneas ya existentes):
//  - rango = hechizo "Journeyman|Expert|Artisan <profesión>" enseñado en npc_trainer (por entrada del NPC o por plantilla
//    TrainerTemplateId) con reqskill = línea; habilidad = reqskillvalue, nivelPj = reqlevel, coste = spellcost.
//  - solo instructores Horda o neutrales (tabla FACCION: id de plantilla de facción de la criatura -> lado). El volcado no trae
//    FactionTemplate.dbc, así que la tabla está escrita a mano comprobando dónde está cada NPC.
//  - solo NPC con aparición en los continentes (mapa 0 y 1): se descartan los de mazmorra (p. ej. Annora, Uldaman).
//  - orden: capitales de la Horda (Orgrimmar, Cima del Trueno, Entrañas) primero, luego Horda antes que neutrales; dentro
//    de la misma ciudad primero el de título más alto (Artisan/Master > Expert > resto); el resto por nivel de zona.
//  - zona/mapa(uiMapID)/sitio: tabla UBICACION de abajo (zonas y sitios con el nombre esES de LibBabble-SubZone-3.0
//    salvo los ya usados en el JSON, que se reutilizan tal cual).
import { readFileSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { leerTabla, comoObjetos, cargarSql } from './cmangos_sql.mjs'

const aqui = dirname(fileURLToPath(import.meta.url))
const rutaJson = join(aqui, '..', 'src', 'rangos.json')
const rutaSql = process.argv[2]
if (!rutaSql) { console.error('Uso: node herramientas/rangos_extraer.mjs <ClassicDB_1_12_1_z2815.sql> [--verificar-existentes]'); process.exit(1) }
const verificar = process.argv.includes('--verificar-existentes')

const LINEAS_NUEVAS = [164, 197, 202, 333, 186, 182, 393, 356]
const LINEAS_EXISTENTES = [171, 165, 185, 129]
const RANGOS = { Journeyman: [150, 'Oficial', 'Journeyman'], Expert: [225, 'Experto', 'Expert'], Artisan: [300, 'Artesano', 'Artisan'] }

// Faccion de la criatura (creature_template.Faction) -> 'H' Horda, 'N' neutral, 'A' Alianza (excluida).
const FACCION = {
  29: 'H', 68: 'H', 104: 'H', 126: 'H', 1494: 'H', // Orcos/Orgrimmar, Renegados, Cima del Trueno, Lanza Negra, Sañadiente
  120: 'N', 474: 'N', 35: 'N', 994: 'N', 414: 'N', // Bahía del Botín, Gadgetzan, amistoso, Claro de la Luna, Fauces de Madera
  12: 'A', 55: 'A', 80: 'A', 875: 'A', 894: 'A', 694: 'A', // Ventormenta, Forjaz, Darnassus, Gnomeregan, Theramore, Colina de la Aguja del Nido
}

// Zonas: clave en inglés -> [esES, uiMapID, continente, orden por nivel de zona]
const ZONA = {
  'Orgrimmar': ['Orgrimmar', 1454, 1, -3], 'Thunder Bluff': ['Cima del Trueno', 1456, 1, -2], 'Undercity': ['Entrañas', 1458, 0, -1],
  'Durotar': ['Durotar', 1411, 1, 1], 'Mulgore': ['Mulgore', 1412, 1, 1], 'Tirisfal Glades': ['Claros de Tirisfal', 1420, 0, 1],
  'The Barrens': ['Los Baldíos', 1413, 1, 10], 'Silverpine Forest': ['Bosque de Argénteos', 1421, 0, 10],
  'Hillsbrad Foothills': ['Laderas de Trabalomas', 1424, 0, 20], 'Ashenvale': ['Vallefresno', 1440, 1, 20],
  'Stonetalon Mountains': ['Sierra Espolón', 1442, 1, 20], 'Desolace': ['Desolace', 1443, 1, 30], 'Feralas': ['Feralas', 1444, 1, 40],
  'Stranglethorn Vale': ['Vega de Tuercespina', 1434, 0, 30], 'Swamp of Sorrows': ['Pantano de las Penas', 1435, 0, 35],
  'Arathi Highlands': ['Tierras Altas de Arathi', 1417, 0, 30], 'Badlands': ['Tierras Inhóspitas', 1418, 0, 40],
  'The Hinterlands': ['Tierras del Interior', 1425, 0, 45], 'Tanaris': ['Tanaris', 1446, 1, 40], 'Felwood': ['Frondavil', 1448, 1, 48],
  'Moonglade': ['Claro de la Luna', 1450, 1, 55],
}
// Sitios: clave en inglés -> esES
const SITIO = {
  'Razor Hill': 'Cerrotajo', 'Bloodhoof Village': 'Aldea Sangrecascos', 'Brill': 'Rémol', 'Camp Taurajo': 'Campamento Taurajo',
  "Grom'gol Base Camp": "Grom'gol", 'Shadowprey Village': 'Aldea Cazasombras', 'Hammerfall': 'Sentencia', 'Kargath': 'Kargath',
  'Camp Mojache': 'Campamento Mojache', 'The Apothecarium': 'El Apothecarium', 'Tarren Mill': 'Molino Tarren', 'Stonard': 'Rocal',
  // nuevos (nombres de LibBabble-SubZone-3.0 esES)
  "Sen'jin Village": "Poblado Sen'jin", 'The Crossroads': 'El Cruce', "Zoram'gar Outpost": "Avanzada de Zoram'gar",
  'Sun Rock Retreat': 'Refugio Roca del Sol', 'The Sepulcher': 'El Sepulcro', 'Revantusk Village': 'Poblado Sañadiente',
  'Timbermaw Hold': 'Bastión Fauces de Madera', 'Booty Bay': 'Bahía del Botín', 'Gadgetzan': 'Gadgetzan', 'Nighthaven': 'Amparo de la Noche',
}
// NPC -> [zona, sitio|null]. Los ya presentes en el JSON se reutilizan; estos son los nuevos.
const UBICACION = {
  // Orgrimmar
  1383: ['Orgrimmar'], 3355: ['Orgrimmar'], 3363: ['Orgrimmar'], 3412: ['Orgrimmar'], 11017: ['Orgrimmar'], 3345: ['Orgrimmar'],
  3357: ['Orgrimmar'], 3332: ['Orgrimmar'], 3404: ['Orgrimmar'], 7088: ['Orgrimmar'],
  // Cima del Trueno
  2998: ['Thunder Bluff'], 3004: ['Thunder Bluff'], 3011: ['Thunder Bluff'], 3013: ['Thunder Bluff'], 3001: ['Thunder Bluff'],
  3028: ['Thunder Bluff'], 7089: ['Thunder Bluff'], 3704: ['The Barrens', 'Camp Taurajo'],
  // Entrañas
  4596: ['Undercity'], 4614: ['Undercity'], 4598: ['Undercity'], 4576: ['Undercity'], 11049: ['Undercity'], 11031: ['Undercity'],
  4616: ['Undercity'], 4573: ['Undercity'], 7087: ['Undercity'],
  // Durotar
  3175: ['Durotar', 'Razor Hill'], 3185: ['Durotar', "Sen'jin Village"], 5941: ['Durotar'],
  // Los Baldíos / Mulgore
  3478: ['The Barrens', 'The Crossroads'], 6387: ['The Barrens', 'Camp Taurajo'],
  6290: ['Mulgore', 'Bloodhoof Village'], 5938: ['Mulgore', 'Bloodhoof Village'],
  // Tirisfal / Argénteos / Trabalomas
  2114: ['Tirisfal Glades', 'Brill'], 5690: ['Tirisfal Glades'], 6289: ['Tirisfal Glades'],
  3555: ['Silverpine Forest', 'The Sepulcher'],
  2390: ['Hillsbrad Foothills', 'Tarren Mill'], 2399: ['Hillsbrad Foothills', 'Tarren Mill'],
  // Desolace, Vallefresno, Sierra Espolón, Feralas
  12032: ['Desolace', 'Shadowprey Village'], 12030: ['Desolace', 'Shadowprey Village'],
  12961: ['Ashenvale', "Zoram'gar Outpost"], 11074: ['Stonetalon Mountains', 'Sun Rock Retreat'],
  8144: ['Feralas', 'Camp Mojache'], 8146: ['Feralas', 'Camp Mojache'], 11098: ['Feralas', 'Camp Mojache'],
  // Vega de Tuercespina, Tierras del Interior
  2856: ['Stranglethorn Vale', "Grom'gol Base Camp"], 14740: ['The Hinterlands', 'Revantusk Village'],
  2836: ['Stranglethorn Vale', 'Booty Bay'], 908: ['Stranglethorn Vale', 'Booty Bay'], 2627: ['Stranglethorn Vale', 'Booty Bay'],
  2834: ['Stranglethorn Vale', 'Booty Bay'],
  // neutrales
  8128: ['Tanaris', 'Gadgetzan'], 8736: ['Tanaris', 'Gadgetzan'], 12025: ['Moonglade', 'Nighthaven'], 11557: ['Felwood', 'Timbermaw Hold'],
}

const sql = cargarSql(rutaSql)
const tabla = (n) => comoObjetos(leerTabla(sql, n))
const nt = tabla('npc_trainer'), tt = tabla('npc_trainer_template'), ct = tabla('creature_template')
const cr = tabla('creature'), se = tabla('creature_spawn_entry'), st = leerTabla(sql, 'spell_template')
const iNom = st.columnas.indexOf('SpellName')
const nombreHechizo = new Map(st.filas.map((f) => [f[0], f[iNom]]))
const porEntry = new Map(ct.map((c) => [c.Entry, c]))
const guidsDe = new Map()
for (const s of se) (guidsDe.get(s.entry) ?? guidsDe.set(s.entry, new Set()).get(s.entry)).add(s.guid)
const aparicion = (e) => {
  const g = guidsDe.get(e)
  const a = cr.filter((x) => x.id === e || (x.id === 0 && g?.has(x.guid)))
  return a.find((x) => x.map <= 1) ?? null
}
const moda = (v) => { const c = new Map(); for (const x of v) c.set(x, (c.get(x) ?? 0) + 1); return [...c].sort((a, b) => b[1] - a[1] || a[0] - b[0])[0][0] }
const r1 = (n) => Math.round(n * 10) / 10
const tier = (t) => (/Artisan|Master/.test(t ?? '') ? 0 : /Expert|Superior/.test(t ?? '') ? 1 : 2)

const jsonActual = JSON.parse(readFileSync(rutaJson, 'utf8'))
const ubicExistente = new Map()
for (const rs of Object.values(jsonActual.lineas)) for (const r of rs) for (const i of r.instructores) ubicExistente.set(i.npc, i)

function construirLinea(linea, avisos) {
  // hechizos de rango enseñados con reqskill = linea
  const filas = [...nt.map((r) => ({ ...r, plantilla: false })), ...tt.map((r) => ({ ...r, plantilla: true }))].filter((r) => r.reqskill === linea)
  const porHechizo = new Map()
  for (const r of filas) {
    const m = /^(Journeyman|Expert|Artisan) /.exec(nombreHechizo.get(r.spell) ?? '')
    if (m) (porHechizo.get(r.spell) ?? porHechizo.set(r.spell, { rango: m[1], filas: [] }).get(r.spell)).filas.push(r)
  }
  const rangos = []
  for (const [hechizo, { rango, filas: fs }] of porHechizo) {
    const [max, es, en] = RANGOS[rango]
    const instr = []
    for (const r of fs) {
      const cs = r.plantilla ? ct.filter((c) => c.TrainerTemplateId === r.entry) : [porEntry.get(r.entry)].filter(Boolean)
      for (const c of cs) {
        const lado = FACCION[c.Faction]
        if (lado === undefined) { avisos.push(`facción ${c.Faction} sin clasificar: ${c.Entry} ${c.Name}`); continue }
        if (lado === 'A') continue
        const ap = aparicion(c.Entry)
        if (!ap) { avisos.push(`sin aparición en continentes (descartado): ${c.Entry} ${c.Name}`); continue }
        instr.push({ c, lado, ap })
      }
    }
    const habs = [moda(fs.map((f) => f.reqskillvalue))], niveles = [moda(fs.map((f) => f.reqlevel))], costes = [moda(fs.map((f) => f.spellcost))]
    for (const f of fs) if (f.reqlevel !== niveles[0] || f.spellcost !== costes[0] || f.reqskillvalue !== habs[0]) avisos.push(`valores distintos en hechizo ${hechizo} (${nombreHechizo.get(hechizo)}) NPC ${f.entry}: ${f.reqskillvalue}/${f.reqlevel}/${f.spellcost}`)
    const instructores = instr.map(({ c, lado, ap }) => {
      const ex = ubicExistente.get(c.Entry)
      let u
      if (ex) u = { mapa: ex.mapa, zona: ex.zona, zonaEn: ex.zonaEn, sitio: ex.sitio, sitioEn: ex.sitioEn, continente: ex.continente, nivelZona: Object.values(ZONA).find((z) => z[1] === ex.mapa)?.[3] ?? 99 }
      else {
        const d = UBICACION[c.Entry]
        if (!d) throw new Error(`falta ubicación del NPC ${c.Entry} ${c.Name} (${ap.map}: ${ap.position_x}, ${ap.position_y})`)
        const z = ZONA[d[0]]
        if (!z) throw new Error(`zona desconocida ${d[0]}`)
        if (z[2] !== ap.map) throw new Error(`continente de ${c.Name} no cuadra con ${d[0]}`)
        if (d[1] && !SITIO[d[1]]) throw new Error(`sitio desconocido ${d[1]}`)
        u = { mapa: z[1], zona: z[0], zonaEn: d[0], sitio: d[1] ? SITIO[d[1]] : null, sitioEn: d[1] ?? null, continente: ap.map, nivelZona: z[3] }
      }
      return { lado, tier: tier(c.SubName), nivelZona: u.nivelZona, o: {
        npc: c.Entry, nombre: c.Name, titulo: c.SubName, mapa: u.mapa, zona: u.zona, zonaEn: u.zonaEn, sitio: u.sitio, sitioEn: u.sitioEn,
        continente: u.continente, wx: r1(ap.position_x), wy: r1(ap.position_y) } }
    })
    instructores.sort((a, b) => (a.nivelZona < 0 ? a.nivelZona : 0) - (b.nivelZona < 0 ? b.nivelZona : 0) || (a.lado === b.lado ? 0 : a.lado === 'H' ? -1 : 1) ||
      (a.nivelZona < 0 && b.nivelZona < 0 && a.nivelZona === b.nivelZona ? a.tier - b.tier : 0) || a.nivelZona - b.nivelZona || a.o.npc - b.o.npc)
    if (!instructores.length) { avisos.push(`rango ${es} (hechizo ${hechizo}) sin instructores en continentes: no se añade`); continue }
    rangos.push({ max, rango: es, rangoEn: en, hechizo, habilidad: habs[0], nivelPj: niveles[0], coste: costes[0], instructores: instructores.map((x) => x.o) })
  }
  return rangos.sort((a, b) => a.max - b.max)
}

const avisos = []
if (verificar) {
  for (const l of LINEAS_EXISTENTES) {
    const nuevo = construirLinea(l, avisos)
    const viejo = jsonActual.lineas[String(l)]
    for (const rn of nuevo) {
      const rv = viejo.find((x) => x.max === rn.max)
      if (!rv) { console.log(`[${l}] rango ${rn.max} existe en el volcado y no en el JSON`); continue }
      const a = rv.instructores.map((i) => i.npc).join(','), b = rn.instructores.map((i) => i.npc).join(',')
      const igualCampos = ['hechizo', 'habilidad', 'nivelPj', 'coste'].every((k) => rv[k] === rn[k])
      console.log(`[${l}] ${rn.max}: campos ${igualCampos ? 'iguales' : 'DISTINTOS'}; instructores JSON=${a} | volcado=${b}${a === b ? ' (iguales)' : ''}`)
    }
  }
}
// Se conserva el texto de las líneas que no se regeneran (mismo formato y orden) y se añaden al final las nuevas.
const textoActual = readFileSync(rutaJson, 'utf8')
const marcas = [...textoActual.matchAll(/^  "(\d+)": \[$/gm)].map((m) => ({ linea: Number(m[1]), ini: m.index }))
const finLineas = textoActual.lastIndexOf('\n }\n}')
const bloques = marcas.map((m, k) => ({ linea: m.linea, texto: textoActual.slice(m.ini, (marcas[k + 1]?.ini ?? finLineas + 1)).replace(/,?\n$/, '') }))
const nuevos = {}
for (const l of LINEAS_NUEVAS) nuevos[l] = construirLinea(l, avisos)
const bloqueNuevo = (l) => '  "' + l + '": ' + JSON.stringify(nuevos[l], null, 1).split('\n').map((x, i) => (i ? '  ' + x : x)).join('\n')
const todos = [...bloques.filter((b) => !LINEAS_NUEVAS.includes(b.linea)).map((b) => b.texto), ...LINEAS_NUEVAS.map(bloqueNuevo)]
const txt = textoActual.slice(0, marcas[0].ini) + todos.join(',\n') + textoActual.slice(finLineas)
JSON.parse(txt) // comprobación de sintaxis
if (!verificar || process.argv.includes('--escribir')) writeFileSync(rutaJson, txt)
const salida = JSON.parse(txt)
console.log(avisos.length ? 'AVISOS:\n' + avisos.join('\n') : 'sin avisos')
for (const l of LINEAS_NUEVAS) console.log(l, salida.lineas[String(l)].map((r) => `${r.rango}(${r.max}):${r.instructores.length}`).join(' '))
