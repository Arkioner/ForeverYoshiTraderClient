// ForeverYoshiTrader - recolector de subastas de WoW Forever (Supabase Edge Function)
//
// Cada llamada procesa UNA fuente ("113i" = objetos de la casa 113, "113c" = commodities).
// pg_cron la llama cada 10 minutos por fuente, escalonadas para que no se pisen.
// Si Blizzard no tiene foto nueva (304) no hace nada. Si la hay:
//   1. compacta la foto y la compara con la anterior (vendidas, caducadas, canceladas, dudosas)
//   2. guarda foto y estado (gzip) en el bucket privado "estado"
//   3. escribe la parte Lua de esa fuente en el bucket público "datos" (<fuente>.lua)
//
// Secretos de la función: BLIZZARD_CLIENT_ID, BLIZZARD_CLIENT_SECRET, CLAVE_CRON.
// Opcionales: FYT_REGION (eu), FYT_RULESET (1), FYT_DIAS (14).

const VERSION = "0.6.0"; // solo capa 1 (crudo); la capa 2 la hace Postgres (fyt.procesar)
const SB_URL = Deno.env.get("SUPABASE_URL")!;
const SR = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const REGION = Deno.env.get("FYT_REGION") ?? "eu";
const RULESET = Number(Deno.env.get("FYT_RULESET") ?? "1");
const DIAS = Number(Deno.env.get("FYT_DIAS") ?? "14");
const CRUDO_DIAS = Number(Deno.env.get("FYT_CRUDO_DIAS") ?? "3");
const HUECO_MAX_H = 3;
const BANDAS = ["SHORT", "MEDIUM", "LONG", "VERY_LONG"];
const HORAS: [number, number][] = [[0, 0.5], [0.5, 2], [2, 12], [12, 24]]; // Forever solo deja subastas de 24 h
const TOL: Record<string, number> = { c: 0.98, i: 0.9 };

type Foto = Map<number, [number, number, number, number]>; // id -> item, cantidad, precio/u, banda
type Fila = number[]; // publicadas, vendidas, caducadas, canceladas, dudosas, oro
interface Estado {
  lm?: string; t?: number;
  actual: Record<string, number[]>;
  dias: Record<string, Record<string, Fila>>;
  horas: Record<string, number>;
}

// ------------------------------------------------------------ almacenamiento
const sto = (b: string, p: string) => `${SB_URL}/storage/v1/object/${b}/${p}`;
const H = { Authorization: `Bearer ${SR}`, apikey: SR };

async function leer(b: string, p: string): Promise<Uint8Array | null> {
  const r = await fetch(sto(b, p), { headers: H });
  if (r.status === 400 || r.status === 404) { await r.body?.cancel(); return null; }
  if (!r.ok) throw new Error(`leer ${b}/${p}: ${r.status} ${await r.text()}`);
  return new Uint8Array(await r.arrayBuffer());
}
async function escribir(b: string, p: string, datos: Uint8Array | string, tipo: string) {
  const r = await fetch(sto(b, p), {
    method: "POST",
    headers: { ...H, "Content-Type": tipo, "x-upsert": "true", "Cache-Control": "max-age=60" },
    body: datos,
  });
  if (!r.ok) throw new Error(`escribir ${b}/${p}: ${r.status} ${await r.text()}`);
}
async function gz(s: string): Promise<Uint8Array> {
  const st = new Blob([s]).stream().pipeThrough(new CompressionStream("gzip"));
  return new Uint8Array(await new Response(st).arrayBuffer());
}
async function ungz(b: Uint8Array): Promise<string> {
  const st = new Blob([b]).stream().pipeThrough(new DecompressionStream("gzip"));
  return await new Response(st).text();
}
async function leerJson<T>(p: string): Promise<T | null> {
  const b = await leer("estado", p);
  return b ? JSON.parse(await ungz(b)) as T : null;
}
async function escribirJson(p: string, o: unknown) {
  await escribir("estado", p, await gz(JSON.stringify(o)), "application/octet-stream");
}

// foto <-> columnas (ids ordenados en deltas): mucho más pequeño que un objeto
function fotoAColumnas(f: Foto) {
  const ids = [...f.keys()].sort((a, b) => a - b);
  const d: number[] = [], it: number[] = [], q: number[] = [], p: number[] = [], b: number[] = [];
  let prev = 0;
  for (const id of ids) {
    const v = f.get(id)!;
    d.push(id - prev); prev = id;
    it.push(v[0]); q.push(v[1]); p.push(v[2]); b.push(v[3]);
  }
  return { d, it, q, p, b };
}
function columnasAFoto(c: { d: number[]; it: number[]; q: number[]; p: number[]; b: number[] }): Foto {
  const f: Foto = new Map();
  let id = 0;
  for (let i = 0; i < c.d.length; i++) { id += c.d[i]; f.set(id, [c.it[i], c.q[i], c.p[i], c.b[i]]); }
  return f;
}

// ------------------------------------------------------------ Blizzard
async function token(): Promise<string> {
  const cache = await leerJson<{ t: string; hasta: number }>("token.json.gz");
  if (cache && cache.hasta > Date.now()) return cache.t;
  const id = Deno.env.get("BLIZZARD_CLIENT_ID")!, sec = Deno.env.get("BLIZZARD_CLIENT_SECRET")!;
  const r = await fetch("https://oauth.battle.net/token", {
    method: "POST",
    headers: { Authorization: "Basic " + btoa(`${id}:${sec}`), "Content-Type": "application/x-www-form-urlencoded" },
    body: "grant_type=client_credentials",
  });
  if (!r.ok) throw new Error(`token: ${r.status}`);
  const j = await r.json();
  const t = j.access_token as string;
  await escribirJson("token.json.gz", { t, hasta: Date.now() + (Number(j.expires_in ?? 86400) - 900) * 1000 });
  return t;
}

// ------------------------------------------------------------ lógica (igual que fyt_subastas.py)
function compactar(datos: any, tipo: string): Foto {
  const f: Foto = new Map();
  for (const a of datos.auctions ?? []) {
    let precio: number | undefined;
    if (tipo === "c") precio = a.unit_price;
    else if (a.buyout) precio = Math.floor(a.buyout / Math.max(1, a.quantity ?? 1));
    if (!precio) continue;
    let banda = BANDAS.indexOf(a.time_left);
    if (banda < 0) banda = 2;
    f.set(a.id, [a.item.id, a.quantity ?? 1, precio, banda]);
  }
  return f;
}

function comparar(prev: Foto, cur: Foto, horas: number, tipo: string): Map<number, Fila> {
  const sobrevive = new Map<number, number>();
  for (const [k, [it, , p]] of prev) {
    if (cur.has(k)) { const s = sobrevive.get(it); if (s === undefined || p < s) sobrevive.set(it, p); }
  }
  const res = new Map<number, Fila>();
  const fila = (it: number) => { let r = res.get(it); if (!r) { r = [0, 0, 0, 0, 0, 0]; res.set(it, r); } return r; };
  const tol = TOL[tipo];
  for (const [k, [it, q, p, b]] of prev) {
    const n = cur.get(k);
    if (n) {
      if (n[1] < q) { const d = q - n[1]; const r = fila(it); r[1] += d; r[5] += d * p; }
      continue;
    }
    const s = sobrevive.get(it);
    const masBarata = s !== undefined && s < p * tol;
    const pudoCaducar = HORAS[b][0] < horas;
    const r = fila(it);
    if (pudoCaducar) { if (masBarata) r[2] += q; else r[4] += q; }
    else { if (masBarata) r[3] += q; else { r[1] += q; r[5] += q * p; } }
  }
  for (const [k, [it, q]] of cur) if (!prev.has(k)) fila(it)[0] += q;
  return res;
}

function resumen(cur: Foto): Record<string, number[]> {
  const por = new Map<number, [number, number][]>();
  for (const [, [it, q, p]] of cur) { let l = por.get(it); if (!l) { l = []; por.set(it, l); } l.push([p, q]); }
  const out: Record<string, number[]> = {};
  for (const [it, l] of por) {
    l.sort((a, b) => a[0] - b[0]);
    const total = l.reduce((s, x) => s + x[1], 0);
    let acum = 0, med = l[0][0];
    for (const [p, q] of l) { acum += q; if (acum * 2 >= total) { med = p; break; } }
    out[it] = [l[0][0], total, l.length, med];
  }
  return out;
}

const fechaMadrid = (t: number) =>
  new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/Madrid" }).format(new Date(t * 1000));


// ------------------------------------------------------------ capa 1: crudo sin pérdidas
// Columnas ordenadas por id. Todo campo que no sea de los fijos va en "x" (por índice), así no se pierde nada.
const FIJOS = new Set(["id", "item", "quantity", "buyout", "unit_price", "bid", "time_left"]);
function crudo(datos: any, fuente: string, lm: string | undefined) {
  const a: any[] = [...(datos.auctions ?? [])].sort((x, y) => x.id - y.id);
  const d: number[] = [], it: number[] = [], q: number[] = [], p: (number | null)[] = [], tl: number[] = [];
  const bid: Record<number, number> = {}, xi: Record<number, unknown> = {}, xa: Record<number, unknown> = {};
  let prev = 0;
  a.forEach((s, i) => {
    d.push(s.id - prev); prev = s.id;
    it.push(s.item.id); q.push(s.quantity ?? 0); p.push(s.buyout ?? s.unit_price ?? null);
    const b = BANDAS.indexOf(s.time_left); tl.push(b < 0 ? -1 : b);
    if (s.bid !== undefined) bid[i] = s.bid;
    if (Object.keys(s.item).length > 1) { const { id: _, ...resto } = s.item; xi[i] = resto; }
    const otros = Object.keys(s).filter((k) => !FIJOS.has(k));
    if (otros.length) xa[i] = Object.fromEntries(otros.map((k) => [k, s[k]]));
    if (b < 0) xa[i] = { ...(xa[i] as object ?? {}), time_left: s.time_left };
  });
  const meta: Record<string, unknown> = {};
  for (const k of Object.keys(datos)) if (k !== "auctions") meta[k] = datos[k];
  return { v: 2, tipo: "completa", fuente, lm, precio: fuente.endsWith("c") ? "unit_price" : "buyout", n: a.length,
    meta, d, it, q, p, tl, bid, xi, xa };
}


// Crudo -> registros por id (para deltas) y -> Foto (para comparar)
type Crudo = ReturnType<typeof crudo>;
function registros(c: any): Map<number, string> {
  const m = new Map<number, string>();
  let id = 0;
  for (let i = 0; i < c.n; i++) {
    id += c.d[i];
    m.set(id, JSON.stringify([c.it[i], c.q[i], c.p[i], c.tl[i], c.bid[i], c.xi[i], c.xa[i]]));
  }
  return m;
}
function fotoDeCrudo(c: any, tipo: string): Foto {
  const f: Foto = new Map();
  let id = 0;
  for (let i = 0; i < c.n; i++) {
    id += c.d[i];
    const p = c.p[i];
    if (!p) continue;
    const q = c.q[i] || 1;
    f.set(id, [c.it[i], q, tipo === "c" ? p : Math.floor(p / q), c.tl[i] < 0 ? 2 : c.tl[i]]);
  }
  return f;
}
// Delta sin pérdidas: ids desaparecidos + registros nuevos o cambiados (mismo formato columnar)
function delta(prev: any, cur: Crudo) {
  const rp = registros(prev);
  const sub: number[] = [];
  let id = 0;
  for (let i = 0; i < cur.n; i++) {
    id += cur.d[i];
    const r = JSON.stringify([cur.it[i], cur.q[i], cur.p[i], cur.tl[i], (cur.bid as any)[i], (cur.xi as any)[i], (cur.xa as any)[i]]);
    if (rp.get(id) !== r) sub.push(i);
    rp.delete(id);
  }
  const gone = [...rp.keys()].sort((a, b) => a - b);
  const gd: number[] = []; let pg = 0;
  for (const g of gone) { gd.push(g - pg); pg = g; }
  // reconstruye columnas solo con los índices sub
  const ids: number[] = []; id = 0;
  for (let i = 0; i < cur.n; i++) { id += cur.d[i]; ids.push(id); }
  const out: any = { v: 2, tipo: "delta", fuente: cur.fuente, lm: cur.lm, base_lm: prev.lm, precio: cur.precio,
    meta: cur.meta, n_total: cur.n, n: sub.length, fuera: gd, d: [], it: [], q: [], p: [], tl: [], bid: {}, xi: {}, xa: {} };
  let pi = 0;
  sub.forEach((i, j) => {
    out.d.push(ids[i] - pi); pi = ids[i];
    out.it.push(cur.it[i]); out.q.push(cur.q[i]); out.p.push(cur.p[i]); out.tl.push(cur.tl[i]);
    if ((cur.bid as any)[i] !== undefined) out.bid[j] = (cur.bid as any)[i];
    if ((cur.xi as any)[i] !== undefined) out.xi[j] = (cur.xi as any)[i];
    if ((cur.xa as any)[i] !== undefined) out.xa[j] = (cur.xa as any)[i];
  });
  return out;
}

async function listar(prefijo: string): Promise<string[]> {
  const r = await fetch(`${SB_URL}/storage/v1/object/list/estado`, {
    method: "POST", headers: { ...H, "Content-Type": "application/json" },
    body: JSON.stringify({ prefix: prefijo, limit: 1000 }),
  });
  if (!r.ok) return [];
  return ((await r.json()) as { name: string }[]).map((o) => o.name);
}
async function podarCrudo(fuente: string) {
  const corte = fechaMadrid(Date.now() / 1000 - CRUDO_DIAS * 86400);
  for (const dia of await listar(`crudo/${fuente}/`)) {
    if (dia >= corte) continue;
    const ficheros = (await listar(`crudo/${fuente}/${dia}/`)).map((f) => `crudo/${fuente}/${dia}/${f}`);
    if (!ficheros.length) continue;
    await fetch(`${SB_URL}/storage/v1/object/estado`, {
      method: "DELETE", headers: { ...H, "Content-Type": "application/json" },
      body: JSON.stringify({ prefixes: ficheros }),
    });
  }
}

// ------------------------------------------------------------ Lua
function tablaLua(d: Record<string, number[]>): string {
  const partes: string[] = [];
  for (const k of Object.keys(d).sort((a, b) => Number(a) - Number(b))) partes.push(`[${k}]={${d[k].join(",")}}`);
  return "{" + partes.join(",") + "}";
}
function luaParte(fuente: string, casa: number, tipo: string, e: Estado): string {
  const P = `P["${fuente}"]`;
  const L = [
    `-- Generado por el recolector ${VERSION} (Supabase). No editar a mano.`,
    `local P = ForeverYoshiTraderAPI_partes or {}`,
    `ForeverYoshiTraderAPI_partes = P`,
    `${P} = {casa=${casa},tipo="${tipo}",foto=${e.t ?? 0},generado=${Math.floor(Date.now() / 1000)},region="${REGION}",ruleset=${RULESET},version="${VERSION}",dias={},horas={}}`,
    `${P}.actual = (function() return ${tablaLua(e.actual)} end)()`,
  ];
  for (const dia of Object.keys(e.dias).sort()) L.push(`${P}.dias["${dia}"] = (function() return ${tablaLua(e.dias[dia])} end)()`);
  for (const dia of Object.keys(e.horas).sort()) L.push(`${P}.horas["${dia}"] = ${e.horas[dia].toFixed(2)}`);
  return L.join("\n") + "\n";
}

// ------------------------------------------------------------ entrada
Deno.serve(async (req) => {
  if (req.headers.get("x-clave") !== Deno.env.get("CLAVE_CRON")) return new Response("no", { status: 401 });
  const url = new URL(req.url);
  const fuente = url.searchParams.get("fuente") ?? "";
  const m = /^(\d+)([ic])$/.exec(fuente);
  if (!m) return new Response("fuente?", { status: 400 });
  const casa = Number(m[1]), tipo = m[2];
  const forzar = url.searchParams.get("forzar") === "1";
  try {
    const est: Estado = (await leerJson<Estado>(`estado_${fuente}.json.gz`)) ?? { actual: {}, dias: {}, horas: {} };
    const tok = await token();
    const ruta = `https://${REGION}.api.blizzard.com/data/wow/ruleset/${RULESET}/auctions/${casa}${tipo === "c" ? "/commodities" : ""}?namespace=dynamic-forever-${REGION}`;
    const h: Record<string, string> = { Authorization: `Bearer ${tok}` };
    if (est.lm && !forzar) h["If-Modified-Since"] = est.lm;
    const r = await fetch(ruta, { headers: h });
    if (r.status === 304) { await r.body?.cancel(); return Response.json({ fuente, nuevo: false }); }
    if (r.status === 401) { await escribirJson("token.json.gz", { t: "", hasta: 0 }); }
    if (!r.ok) throw new Error(`blizzard ${r.status}`);
    const lm = r.headers.get("last-modified") ?? undefined;
    const t = lm ? Math.floor(Date.parse(lm) / 1000) : Math.floor(Date.now() / 1000);
    if (est.t && t <= est.t && !forzar) { await r.body?.cancel(); return Response.json({ fuente, nuevo: false }); }
    const datos = await r.json();
    const hora = new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/Madrid", hour: "2-digit", minute: "2-digit" })
      .format(new Date(t * 1000)).replace(":", "");
    const cr = crudo(datos, fuente, lm);
    const cur = fotoDeCrudo(cr, tipo);
    const anterior = await leerJson<any>(`ultimo_${fuente}.json.gz`);
    // una foto completa al día (la primera), el resto solo cambios
    const completa = !anterior || !est.t || fechaMadrid(est.t) !== fechaMadrid(t) || forzar;
    const salida = completa ? cr : delta(anterior, cr);
    const crudoGz = await gz(JSON.stringify(salida));
    await escribir("estado", `crudo/${fuente}/${fechaMadrid(t)}/${hora}.${completa ? "completa" : "delta"}.json.gz`, crudoGz, "application/octet-stream");
    await escribirJson(`ultimo_${fuente}.json.gz`, cr);
    const info = { fuente, nuevo: true, subastas: cur.size, foto: lm, crudoKB: Math.round(crudoGz.length / 1024), crudo: completa ? "completa" : "delta" };
    est.lm = lm; est.t = t;

    await escribirJson(`estado_${fuente}.json.gz`, { lm: est.lm, t: est.t, actual: {}, dias: {}, horas: {} });
    await podarCrudo(fuente);
    return Response.json(info);
  } catch (e) {
    console.error(fuente, e);
    return Response.json({ fuente, error: String(e) }, { status: 500 });
  }
});
