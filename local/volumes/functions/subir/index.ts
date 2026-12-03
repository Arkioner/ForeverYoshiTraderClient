// ForeverYoshiTrader - subida de escaneos del juego (Supabase Edge Function "subir")
// Recibe el fichero SavedVariables ForeverYoshiTrader_Subida.lua tal cual (texto Lua),
// lo lee y guarda cada envío en obs_resumen / obs_libro_cab / obs_libro. Lo repetido se ignora.
// Cabeceras: x-clave (secreto CLAVE_SUBIDA), x-usuario (nombre del amigo que sube).

const SB_URL = Deno.env.get("SUPABASE_URL")!;
const SR = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const H = { Authorization: `Bearer ${SR}`, apikey: SR, "Content-Type": "application/json" };

// ---------------------------------------------------------------- lector de Lua (formato SavedVariables)
function leerLua(src: string): Record<string, unknown> {
  let i = 0;
  const n = src.length;
  const espacios = () => {
    for (;;) {
      while (i < n && /\s/.test(src[i])) i++;
      if (src.startsWith("--", i)) {
        if (src.startsWith("--[[", i)) { const f = src.indexOf("]]", i); i = f < 0 ? n : f + 2; }
        else { const f = src.indexOf("\n", i); i = f < 0 ? n : f + 1; }
      } else return;
    }
  };
  const cadena = (): string => {
    const q = src[i++];
    let out = "";
    while (i < n && src[i] !== q) {
      if (src[i] === "\\") {
        i++;
        const c = src[i];
        if (c === "n") out += "\n"; else if (c === "t") out += "\t"; else if (c === "r") out += "\r";
        else if (/\d/.test(c)) { let d = ""; while (/\d/.test(src[i]) && d.length < 3) d += src[i++]; out += String.fromCharCode(Number(d)); continue; }
        else out += c;
        i++;
      } else out += src[i++];
    }
    i++;
    return out;
  };
  const valor = (): unknown => {
    espacios();
    const c = src[i];
    if (c === "{") return tabla();
    if (c === '"' || c === "'") return cadena();
    const m = /^(true|false|nil|-?(?:0x[0-9a-fA-F]+|\d+\.?\d*(?:[eE][-+]?\d+)?|\.\d+))/.exec(src.slice(i, i + 64));
    if (!m) throw new Error(`Lua inesperado en ${i}: ${src.slice(i, i + 20)}`);
    i += m[0].length;
    if (m[0] === "true") return true;
    if (m[0] === "false") return false;
    if (m[0] === "nil") return null;
    return Number(m[0]);
  };
  const tabla = (): unknown => {
    i++; // {
    const arr: unknown[] = [];
    const obj: Record<string, unknown> = {};
    let esObj = false;
    for (;;) {
      espacios();
      if (src[i] === "}") { i++; break; }
      if (src[i] === "[") {
        i++;
        const k = valor();
        espacios(); i++; // ]
        espacios(); i++; // =
        obj[String(k)] = valor();
        esObj = true;
      } else {
        const m = /^[A-Za-z_]\w*\s*=/.exec(src.slice(i, i + 80));
        if (m) { const k = m[0].replace(/\s*=$/, ""); i += m[0].length; obj[k] = valor(); esObj = true; }
        else arr.push(valor());
      }
      espacios();
      if (src[i] === "," || src[i] === ";") i++;
    }
    if (!esObj) return arr;
    arr.forEach((v, j) => { obj[String(j + 1)] = v; });
    return obj;
  };
  const res: Record<string, unknown> = {};
  for (;;) {
    espacios();
    if (i >= n) break;
    const m = /^[A-Za-z_]\w*/.exec(src.slice(i, i + 80));
    if (!m) throw new Error(`Lua: esperaba nombre en ${i}`);
    i += m[0].length;
    espacios(); i++; // =
    res[m[0]] = valor();
  }
  return res;
}
const lista = (x: unknown): any[] =>
  Array.isArray(x) ? x : x && typeof x === "object"
    ? Object.keys(x as object).filter((k) => /^\d+$/.test(k)).sort((a, b) => +a - +b).map((k) => (x as any)[k]) : [];

async function insertar(tabla: string, filas: unknown[]) {
  for (let j = 0; j < filas.length; j += 5000) {
    const r = await fetch(`${SB_URL}/rest/v1/${tabla}`, {
      method: "POST", headers: { ...H, Prefer: "resolution=ignore-duplicates,return=minimal" },
      body: JSON.stringify(filas.slice(j, j + 5000)),
    });
    if (!r.ok) throw new Error(`${tabla}: ${r.status} ${await r.text()}`);
  }
}

// ---------------------------------------------------------------- buzón (movimientos de subasta)
// botin_oro, mision_oro, reparacion, entrenador, drop y recolecta los apunta Botin.lua (addon 0.10.15+)
const TIPOS_BUZON = new Set(["vendida", "comprada", "caducada", "cancelada", "vendedor_venta", "vendedor_compra",
  "botin_oro", "mision_oro", "reparacion", "entrenador", "drop", "recolecta"]);
const entero = (v: unknown, min: number, max: number): number | null =>
  typeof v === "number" && Number.isInteger(v) && v >= min && v <= max ? v : null;
const dinero = (v: unknown): number | null => entero(v, 0, 1e12);

// Cada fila viene como { t, tipo, id|false, nombre, n, dinero, precio|false, deposito|false, comision|false, casa|false, pj }
function filasBuzon(usuario: string, crudo: unknown[]) {
  const ahora = Date.now() / 1000;
  const filas: Record<string, unknown>[] = [];
  for (const m0 of crudo) {
    const m = lista(m0);
    const t = entero(m[0], 1.5e9, ahora + 86400);
    const tipo = typeof m[1] === "string" && TIPOS_BUZON.has(m[1]) ? m[1] : null;
    const nombre = typeof m[3] === "string" && m[3].length > 0 && m[3].length <= 200 ? m[3] : null;
    const n = entero(m[4], 1, 100000);
    const din = dinero(m[5]);
    const pj = typeof m[10] === "string" && m[10].length > 0 && m[10].length <= 100 ? m[10] : null;
    if (t === null || !tipo || !nombre || n === null || din === null || !pj) continue;
    filas.push({
      usuario, pj, t: new Date(t * 1000).toISOString(), tipo, nombre, n, dinero: din,
      item: entero(m[2], 1, 2147483646),
      precio: dinero(m[6]), deposito: dinero(m[7]), comision: dinero(m[8]),
      casa: m[9] === 113 || m[9] === 116 ? m[9] : null,
    });
  }
  return filas;
}

async function resolverUsuario(claveAddon: string): Promise<string> {
  const r = await fetch(`${SB_URL}/rest/v1/rpc/usuario_de_clave`, {
    method: "POST", headers: H, body: JSON.stringify({ p_clave: claveAddon }),
  });
  if (!r.ok) throw new Error(`usuario_de_clave: ${r.status}`);
  const uuid = await r.json();
  if (typeof uuid !== "string" || !uuid) throw new Error("clave sin usuario");
  return uuid;
}

async function guardarBuzon(uuid: string, crudo: unknown[]) {
  const filas = filasBuzon(uuid, crudo);
  let guardados = 0;
  for (let j = 0; j < filas.length; j += 1000) {
    const lote = filas.slice(j, j + 1000);
    const w = await fetch(`${SB_URL}/rest/v1/buzon?on_conflict=usuario,pj,t,tipo,nombre,n,dinero&select=t`, {
      method: "POST", headers: { ...H, Prefer: "resolution=ignore-duplicates,return=representation" },
      body: JSON.stringify(lote),
    });
    if (!w.ok) throw new Error(`buzon: ${w.status} ${await w.text()}`);
    guardados += ((await w.json()) as unknown[]).length;
  }
  return { recibidos: crudo.length, validas: filas.length, guardados };
}

// ---------------------------------------------------------------- existencias (bolsas, banco, correo de cada personaje)
const SITIOS = ["bolsas", "banco", "correo"] as const;
const MAX_PJ = 20, MAX_OBJETOS = 5000;

// inv[pj] = { bolsas = { t, i = { [itemID] = n } }, banco = {...}, correo = {...} }
// leerLua deja las claves numericas ([123] = 4) como claves string de un objeto; una tabla vacia llega como [].
function filasInventario(usuario: string, inv: unknown) {
  const ahora = Date.now() / 1000;
  const fotos: { pj: string; sitio: string; t: string; tms: number; filas: Record<string, unknown>[] }[] = [];
  if (!inv || typeof inv !== "object" || Array.isArray(inv)) return fotos;
  let pjs = 0;
  for (const [pj, datos] of Object.entries(inv as Record<string, unknown>)) {
    if (pj.length < 1 || pj.length > 100 || !datos || typeof datos !== "object") continue;
    if (++pjs > MAX_PJ) break;
    for (const sitio of SITIOS) {
      const foto = (datos as any)[sitio];
      if (!foto || typeof foto !== "object") continue;
      const t = entero(foto.t, 1.5e9, ahora + 86400);
      if (t === null) continue;
      const i = foto.i;
      const pares: [string, unknown][] = Array.isArray(i)
        ? i.map((v, j) => [String(j + 1), v] as [string, unknown])
        : i && typeof i === "object" ? Object.entries(i) : [];
      const tIso = new Date(t * 1000).toISOString();
      const filas: Record<string, unknown>[] = [];
      for (const [k, v] of pares) {
        if (filas.length >= MAX_OBJETOS) break;
        const item = /^\d+$/.test(k) ? entero(Number(k), 1, 2147483646) : null;
        const n = entero(v, 1, 10000000);
        if (item === null || n === null) continue;
        filas.push({ usuario, pj, sitio, item, n, t: tIso });
      }
      fotos.push({ pj, sitio, t: tIso, tms: t * 1000, filas });
    }
  }
  return fotos;
}

async function guardarInventario(uuid: string, inv: unknown) {
  const fotos = filasInventario(uuid, inv);
  const pjs = new Set<string>();
  let filas = 0, omitidas = 0;
  for (const f of fotos) {
    const filtro = `usuario=eq.${uuid}&pj=eq.${encodeURIComponent(f.pj)}&sitio=eq.${f.sitio}`;
    const q = await fetch(`${SB_URL}/rest/v1/inventario?select=t&${filtro}&order=t.desc&limit=1`, { headers: H });
    if (!q.ok) throw new Error(`inventario: ${q.status} ${await q.text()}`);
    const previa = (await q.json()) as { t: string }[];
    if (previa.length && new Date(previa[0].t).getTime() >= f.tms) { omitidas++; continue; }
    // la foto nueva sustituye a la anterior entera (tambien si esta vacia)
    const d = await fetch(`${SB_URL}/rest/v1/inventario?${filtro}`, { method: "DELETE", headers: { ...H, Prefer: "return=minimal" } });
    if (!d.ok) throw new Error(`inventario: ${d.status} ${await d.text()}`);
    for (let j = 0; j < f.filas.length; j += 1000) {
      const w = await fetch(`${SB_URL}/rest/v1/inventario`, {
        method: "POST", headers: { ...H, Prefer: "return=minimal" }, body: JSON.stringify(f.filas.slice(j, j + 1000)),
      });
      if (!w.ok) throw new Error(`inventario: ${w.status} ${await w.text()}`);
    }
    pjs.add(f.pj);
    filas += f.filas.length;
  }
  return { pjs: pjs.size, filas, ...(omitidas ? { sin_cambios: omitidas } : {}) };
}

// ---------------------------------------------------------------- recetas aprendidas
// rec[pj] = { t = epoch, r = { spellID, ... } }. Una lista mas nueva sustituye a la guardada del (usuario, pj).
// Una lista vacia se ignora (el addon nunca la manda): no borra nada.
const MAX_RECETAS = 5000;

function filasRecetas(usuario: string, rec: unknown) {
  const ahora = Date.now() / 1000;
  const out: { pj: string; t: string; tms: number; filas: Record<string, unknown>[] }[] = [];
  if (!rec || typeof rec !== "object" || Array.isArray(rec)) return out;
  let pjs = 0;
  for (const [pj, datos] of Object.entries(rec as Record<string, unknown>)) {
    if (pj.length < 1 || pj.length > 100 || !datos || typeof datos !== "object") continue;
    if (++pjs > MAX_PJ) break;
    const t = entero((datos as any).t, 1.5e9, ahora + 86400);
    if (t === null) continue;
    const tIso = new Date(t * 1000).toISOString();
    const vistos = new Set<number>();
    for (const v of lista((datos as any).r)) {
      if (vistos.size >= MAX_RECETAS) break;
      const h = entero(v, 1, 2147483646);
      if (h !== null) vistos.add(h);
    }
    if (!vistos.size) continue;
    out.push({ pj, t: tIso, tms: t * 1000, filas: [...vistos].map((hechizo) => ({ usuario, pj, hechizo, t: tIso })) });
  }
  return out;
}

async function guardarRecetas(uuid: string, rec: unknown) {
  const listas = filasRecetas(uuid, rec);
  const pjs = new Set<string>();
  let filas = 0, omitidas = 0;
  for (const f of listas) {
    const filtro = `usuario=eq.${uuid}&pj=eq.${encodeURIComponent(f.pj)}`;
    const q = await fetch(`${SB_URL}/rest/v1/receta_sabida?select=t&${filtro}&order=t.desc&limit=1`, { headers: H });
    if (!q.ok) throw new Error(`receta_sabida: ${q.status} ${await q.text()}`);
    const previa = (await q.json()) as { t: string }[];
    if (previa.length && new Date(previa[0].t).getTime() >= f.tms) { omitidas++; continue; }
    const d = await fetch(`${SB_URL}/rest/v1/receta_sabida?${filtro}`, { method: "DELETE", headers: { ...H, Prefer: "return=minimal" } });
    if (!d.ok) throw new Error(`receta_sabida: ${d.status} ${await d.text()}`);
    for (let j = 0; j < f.filas.length; j += 1000) {
      const w = await fetch(`${SB_URL}/rest/v1/receta_sabida`, {
        method: "POST", headers: { ...H, Prefer: "return=minimal" }, body: JSON.stringify(f.filas.slice(j, j + 1000)),
      });
      if (!w.ok) throw new Error(`receta_sabida: ${w.status} ${await w.text()}`);
    }
    pjs.add(f.pj);
    filas += f.filas.length;
  }
  return { pjs: pjs.size, filas, ...(omitidas ? { sin_cambios: omitidas } : {}) };
}

// ---------------------------------------------------------------- habilidad de profesion
// hab[pj] = { t = epoch, n = nivel del personaje (opcional), l = { {linea, nivel, maximo|false}, ... } }. Una lista mas nueva sustituye a la guardada del (usuario, pj).
// Una lista sin filas validas se ignora: no borra nada.
function filasHabilidad(usuario: string, hab: unknown) {
  const ahora = Date.now() / 1000;
  const out: { pj: string; t: string; tms: number; filas: Record<string, unknown>[] }[] = [];
  if (!hab || typeof hab !== "object" || Array.isArray(hab)) return out;
  let pjs = 0;
  for (const [pj, datos] of Object.entries(hab as Record<string, unknown>)) {
    if (pj.length < 1 || pj.length > 100 || !datos || typeof datos !== "object") continue;
    if (++pjs > MAX_PJ) break;
    const t = entero((datos as any).t, 1.5e9, ahora + 86400);
    if (t === null) continue;
    const tIso = new Date(t * 1000).toISOString();
    const nivelPj = entero((datos as any).n, 1, 200);
    const porLinea = new Map<number, Record<string, unknown>>();
    for (const v of lista((datos as any).l)) {
      const x = lista(v);
      const linea = entero(x[0], 1, 100000), nivel = entero(x[1], 0, 1000);
      if (linea === null || nivel === null) continue;
      porLinea.set(linea, { usuario, pj, linea, nivel, maximo: entero(x[2], 0, 1000), nivel_pj: nivelPj, t: tIso });
    }
    if (!porLinea.size) continue;
    out.push({ pj, t: tIso, tms: t * 1000, filas: [...porLinea.values()] });
  }
  return out;
}

async function guardarHabilidad(uuid: string, hab: unknown) {
  const listas = filasHabilidad(uuid, hab);
  const pjs = new Set<string>();
  let filas = 0, omitidas = 0;
  for (const f of listas) {
    const filtro = `usuario=eq.${uuid}&pj=eq.${encodeURIComponent(f.pj)}`;
    const q = await fetch(`${SB_URL}/rest/v1/habilidad?select=t&${filtro}&order=t.desc&limit=1`, { headers: H });
    if (!q.ok) throw new Error(`habilidad: ${q.status} ${await q.text()}`);
    const previa = (await q.json()) as { t: string }[];
    if (previa.length && new Date(previa[0].t).getTime() >= f.tms) { omitidas++; continue; }
    const d = await fetch(`${SB_URL}/rest/v1/habilidad?${filtro}`, { method: "DELETE", headers: { ...H, Prefer: "return=minimal" } });
    if (!d.ok) throw new Error(`habilidad: ${d.status} ${await d.text()}`);
    const w = await fetch(`${SB_URL}/rest/v1/habilidad`, {
      method: "POST", headers: { ...H, Prefer: "return=minimal" }, body: JSON.stringify(f.filas),
    });
    if (!w.ok) throw new Error(`habilidad: ${w.status} ${await w.text()}`);
    pjs.add(f.pj);
    filas += f.filas.length;
  }
  return { pjs: pjs.size, filas, ...(omitidas ? { sin_cambios: omitidas } : {}) };
}

// ---------------------------------------------------------------- lo que venden los vendedores NPC
// raiz.vend[itemID] = { p = precio por unidad (cobre), l = limitado, t, npc, z }. Va a public.vendedor_item (item pk):
// se actualizan precio y limitado; `nota` no se toca. Solo con la clave personal (usuario = quien sube).
const MAX_VEND = 3000;

function filasVendedor(usuario: string, vend: unknown) {
  const filas: Record<string, unknown>[] = [];
  if (!vend || typeof vend !== "object" || Array.isArray(vend)) return filas;
  for (const [k, v] of Object.entries(vend as Record<string, unknown>)) {
    if (filas.length >= MAX_VEND) break;
    if (!/^\d+$/.test(k) || !v || typeof v !== "object") continue;
    const item = entero(Number(k), 1, 2147483646);
    const x = v as Record<string, unknown>;
    const precio = entero(x.p, 1, 1e10);
    if (item === null || precio === null || typeof x.l !== "boolean") continue;
    filas.push({ item, precio, limitado: x.l, usuario });
  }
  return filas;
}

async function guardarVendedor(uuid: string, vend: unknown) {
  const filas = filasVendedor(uuid, vend);
  for (let j = 0; j < filas.length; j += 1000) {
    const w = await fetch(`${SB_URL}/rest/v1/vendedor_item?on_conflict=item`, {
      method: "POST", headers: { ...H, Prefer: "resolution=merge-duplicates,return=minimal" },
      body: JSON.stringify(filas.slice(j, j + 1000)),
    });
    if (!w.ok) throw new Error(`vendedor_item: ${w.status} ${await w.text()}`);
  }
  return { filas: filas.length };
}

// ---------------------------------------------------------------- objetos nuevos del juego (catálogo compartido)
// raiz.obj[id] = { n, q, il, ml, st, tx, sp, c, sc, sub } y raiz.objLoc (idioma del cliente). Son datos del catálogo,
// no de la cuenta: valen con clave común o personal. La RPC objetos_del_juego solo rellena lo que falta y no pisa
// las fichas buenas de Blizzard (estado 200).
const CALIDAD_OBJ: Record<number, string> = { 0: "POOR", 1: "COMMON", 2: "UNCOMMON", 3: "RARE", 4: "EPIC", 5: "LEGENDARY", 6: "ARTIFACT", 7: "HEIRLOOM" };
const CLASE_OBJ: Record<number, string> = {
  0: "Consumible", 1: "Contenedor", 2: "Arma", 3: "Gema", 4: "Armadura", 5: "Componente", 6: "Proyectil",
  7: "Objeto comerciable", 9: "Receta", 11: "Carcaj", 12: "Misión", 13: "Llave", 15: "Misceláneas", 16: "Glifo",
};
const MAX_OBJ_SUBIDA = 2000;

function filasObjetos(obj: unknown, loc: unknown): Record<string, unknown>[] {
  if (!obj || typeof obj !== "object") return [];
  const idioma = typeof loc === "string" ? loc : "";
  const es = idioma.startsWith("es");
  const en = idioma === "enUS" || idioma === "enGB";
  const filas: Record<string, unknown>[] = [];
  for (const [k, v] of Object.entries(obj as Record<string, unknown>)) {
    if (filas.length >= MAX_OBJ_SUBIDA) break;
    if (!/^\d+$/.test(k) || !v || typeof v !== "object") continue;
    const id = entero(Number(k), 1, 2147483647);
    const x = v as Record<string, unknown>;
    const n = typeof x.n === "string" && x.n.trim().length > 0 && x.n.length <= 120 ? x.n.trim() : null;
    if (id === null || n === null) continue;
    const q = entero(x.q, 0, 7), c = entero(x.c, 0, 100), il = entero(x.il, 0, 10000), ml = entero(x.ml, 0, 200);
    const st = entero(x.st, 0, 1000000), sp = dinero(x.sp), tx = entero(x.tx, 1, 2147483647);
    const sub = typeof x.sub === "string" && x.sub.length > 0 && x.sub.length <= 60 ? x.sub : null;
    filas.push({
      id,
      nombre: es ? n : null,
      nombre_en: en ? n : null,
      calidad: q !== null ? CALIDAD_OBJ[q] ?? null : null,
      clase: c !== null ? CLASE_OBJ[c] ?? null : null,
      subclase: es ? sub : null,
      nivel: il,
      nivel_req: ml,
      vendedor: sp,
      apilable: st !== null ? st > 1 : null,
      icono: tx !== null ? `https://render.worldofwarcraft.com/forever-eu/icons/56/${tx}.jpg` : null,
    });
  }
  return filas;
}

async function guardarObjetos(obj: unknown, loc: unknown): Promise<number> {
  const filas = filasObjetos(obj, loc);
  if (!filas.length) return 0;
  let total = 0;
  for (let j = 0; j < filas.length; j += 500) {
    const r = await fetch(`${SB_URL}/rest/v1/rpc/objetos_del_juego`, {
      method: "POST", headers: H, body: JSON.stringify({ p: filas.slice(j, j + 500) }),
    });
    if (!r.ok) throw new Error(`objetos_del_juego: ${r.status} ${await r.text()}`);
    const v = await r.json();
    if (typeof v === "number") total += v;
  }
  return total;
}

Deno.serve(async (req) => {
  const secreto = Deno.env.get("CLAVE_SUBIDA");
  const claveComun = !!secreto && req.headers.get("x-clave") === secreto;
  let cuenta: string | null = null;
  const claveAddon = req.headers.get("x-clave-addon");
  if (claveAddon) {
    try {
      const r = await fetch(`${SB_URL}/rest/v1/rpc/cuenta_de_clave`, {
        method: "POST", headers: H, body: JSON.stringify({ p_clave: claveAddon }),
      });
      if (r.ok) {
        const v = await r.json();
        if (typeof v === "string" && v) cuenta = v;
      }
    } catch (e) {
      console.error(e);
    }
  }
  if (!claveComun && !cuenta) return new Response("no", { status: 401 });
  const usuario = (req.headers.get("x-usuario") || (cuenta ? cuenta.split("@")[0] : "") || "anonimo").slice(0, 40);
  try {
    const sv = leerLua(await req.text());
    const raiz = (sv.ForeverYoshiTraderSubida ?? {}) as any;
    const envios = lista(raiz.envios);
    const resumen: any[] = [], cab: any[] = [], libro: any[] = [];
    for (const e of envios) {
      const casa = Number(e.c), t = new Date(Number(e.t) * 1000).toISOString();
      if (casa !== 113 && casa !== 116) continue;
      if (e.f === "total" || e.f === "paginas") {
        for (const [item, v] of Object.entries(e.r ?? {})) {
          const x = lista(v);
          resumen.push({ usuario, casa, fuente: e.f, t, item: Number(item), precio_min: x[0], cantidad: x[1], ofertas: x[2] });
        }
      } else if (e.f === "libro") {
        const l = lista(e.l);
        cab.push({ usuario, casa, tipo: e.k, item: Number(e.i), t, completo: !!e.completo, n: l.length });
        for (const x0 of l) {
          const x = lista(x0);
          libro.push({ usuario, casa, tipo: e.k, item: Number(e.i), t, aid: x[0] || null, q: x[1], pu: x[2],
            segs: typeof x[3] === "number" && x[3] >= 0 && x[3] < 2147483647 ? Math.round(x[3]) : null, banda: x[4] ?? null });
        }
      }
    }
    // los detalles se guardan una sola vez: solo los que aún no estaban
    let nuevosCab = cab;
    if (cab.length) {
      const r = await fetch(`${SB_URL}/rest/v1/obs_libro_cab?usuario=eq.${encodeURIComponent(usuario)}&t=gte.${
        cab.reduce((m, c) => c.t < m ? c.t : m, cab[0].t)}&select=casa,item,t`, { headers: H });
      const ya = new Set(((await r.json()) as any[]).map((c) => `${c.casa}|${c.item}|${new Date(c.t).toISOString()}`));
      nuevosCab = cab.filter((c) => !ya.has(`${c.casa}|${c.item}|${c.t}`));
      const claves = new Set(nuevosCab.map((c) => `${c.casa}|${c.item}|${c.t}`));
      await insertar("obs_libro_cab", nuevosCab);
      await insertar("obs_libro", libro.filter((l) => claves.has(`${l.casa}|${l.item}|${l.t}`)));
    }
    await insertar("obs_resumen", resumen);
    // El buzón, las existencias, las recetas y la habilidad no deben tumbar la subida de escaneos: si fallan, se cuenta en la respuesta
    let buzon: Record<string, unknown> | null = null;
    let inventario: Record<string, unknown> | null = null;
    let recetas: Record<string, unknown> | null = null;
    let habilidad: Record<string, unknown> | null = null;
    let vend: Record<string, unknown> | null = null;
    const mov = lista(raiz.mov);
    const hayInv = !!raiz.inv && typeof raiz.inv === "object" && Object.keys(raiz.inv).length > 0;
    const hayRec = !!raiz.rec && typeof raiz.rec === "object" && Object.keys(raiz.rec).length > 0;
    const hayHab = !!raiz.hab && typeof raiz.hab === "object" && Object.keys(raiz.hab).length > 0;
    const hayVend = !!raiz.vend && typeof raiz.vend === "object" && Object.keys(raiz.vend).length > 0;
    if (mov.length || hayInv || hayRec || hayHab || hayVend) {
      let uuid: string | null = null;
      let fallo: string | null = null;
      if (!claveAddon || !cuenta) fallo = "falta la clave personal";
      else {
        try { uuid = await resolverUsuario(claveAddon); }
        catch (e) { console.error(e); fallo = String(e); }
      }
      const sin = (): Record<string, unknown> => !claveAddon || !cuenta ? { omitido: fallo } : { error: fallo };
      if (mov.length) {
        if (!uuid) buzon = sin();
        else {
          try { buzon = await guardarBuzon(uuid, mov); }
          catch (e) { console.error(e); buzon = { error: String(e) }; }
        }
      }
      if (hayInv) {
        if (!uuid) inventario = sin();
        else {
          try { inventario = await guardarInventario(uuid, raiz.inv); }
          catch (e) { console.error(e); inventario = { error: String(e) }; }
        }
      }
      if (hayRec) {
        if (!uuid) recetas = sin();
        else {
          try { recetas = await guardarRecetas(uuid, raiz.rec); }
          catch (e) { console.error(e); recetas = { error: String(e) }; }
        }
      }
      if (hayHab) {
        if (!uuid) habilidad = sin();
        else {
          try { habilidad = await guardarHabilidad(uuid, raiz.hab); }
          catch (e) { console.error(e); habilidad = { error: String(e) }; }
        }
      }
      if (hayVend) {
        if (!uuid) vend = sin();
        else {
          try { vend = await guardarVendedor(uuid, raiz.vend); }
          catch (e) { console.error(e); vend = { error: String(e) }; }
        }
      }
    }
    // Objetos nuevos: catálogo compartido, vale con cualquier clave. No debe tumbar la subida.
    let objetos: number | { error: string } | null = null;
    if (raiz.obj && typeof raiz.obj === "object" && Object.keys(raiz.obj).length > 0) {
      try { objetos = await guardarObjetos(raiz.obj, raiz.objLoc); }
      catch (e) { console.error(e); objetos = { error: String(e) }; }
    }
    const ap = await fetch(`${SB_URL}/rest/v1/rpc/fyt_aplicar_libros`, { method: "POST", headers: H, body: "{}" });
    const aplicado = ap.ok ? await ap.json() : { error: ap.status };
    const info = { envios: envios.length, resumen: resumen.length, libros: nuevosCab.length, aplicado, ...(buzon ? { buzon } : {}), ...(inventario ? { inv: inventario } : {}), ...(recetas ? { rec: recetas } : {}), ...(habilidad ? { hab: habilidad } : {}), ...(vend ? { vend } : {}), ...(objetos !== null ? { objetos } : {}) };
    await insertar("subidas", [{ usuario, cuenta, reino: raiz.reino ?? null, envios: envios.length, nuevos: nuevosCab.length, info }]);
    return Response.json(info);
  } catch (e) {
    console.error(e);
    return Response.json({ error: String(e) }, { status: 500 });
  }
});
