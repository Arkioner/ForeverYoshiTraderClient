// Utilidades para leer el volcado Full_DB de CMaNGOS classic-db (ClassicDB_1_12_1_z2815.sql) sin MySQL.
// Descarga: https://raw.githubusercontent.com/cmangos/classic-db/master/Full_DB/ClassicDB_1_12_1_z2815.sql.gz (descomprimir con gzip -dk).
import { readFileSync } from 'node:fs'

// Devuelve { columnas: [...], filas: [[...], ...] } de una tabla (todas sus sentencias INSERT).
export function leerTabla(sql, tabla) {
  const ini = sql.indexOf(`CREATE TABLE \`${tabla}\``)
  if (ini < 0) throw new Error(`no hay tabla ${tabla}`)
  const finDef = sql.indexOf('\n) ENGINE', ini)
  const columnas = []
  for (const l of sql.slice(ini, finDef).split('\n')) {
    const m = l.match(/^\s+`(\w+)`\s/)
    if (m) columnas.push(m[1])
  }
  const filas = []
  const marca = `INSERT INTO \`${tabla}\` VALUES `
  let pos = sql.indexOf(marca, finDef)
  while (pos >= 0) {
    let i = pos + marca.length
    const fin = sql.indexOf(';\n', i)
    // recorre tuplas (a,b,'c'),(...)
    while (i < fin) {
      if (sql[i] === '(') {
        i++
        const fila = []
        for (;;) {
          let v
          if (sql[i] === "'") {
            i++
            let s = ''
            for (;;) {
              const c = sql[i++]
              if (c === '\\') {
                const d = sql[i++]
                s += d === 'n' ? '\n' : d === 'r' ? '\r' : d === '0' ? '\0' : d
              } else if (c === "'") {
                if (sql[i] === "'") { s += "'"; i++ } else break
              } else s += c
            }
            v = s
          } else {
            let j = i
            while (sql[j] !== ',' && sql[j] !== ')') j++
            const t = sql.slice(i, j)
            v = t === 'NULL' ? null : Number(t)
            i = j
          }
          fila.push(v)
          if (sql[i] === ',') i++
          else { i++; break } // ')'
        }
        filas.push(fila)
      } else i++
    }
    pos = sql.indexOf(marca, fin)
  }
  return { columnas, filas }
}

export function comoObjetos({ columnas, filas }) {
  return filas.map((f) => Object.fromEntries(columnas.map((c, k) => [c, f[k]])))
}

export const cargarSql = (ruta) => readFileSync(ruta, 'utf8')
