// ForeverYoshiTrader - ingesta de fotos de subastas en la base local (Supabase Edge Function "ingerir")
//
// Alimenta fyt.procesar_foto (la lógica de capa 2 en Postgres) SIN bajar de Blizzard: lee las fotos crudas (formato v2 que
// escribe la función "recoger": crudo/<fuente>/<YYYY-MM-DD Madrid>/<HHMM>.completa|delta.json.gz) de dos sitios y las procesa
// en orden, desde la última foto procesada de cada fuente:
//   A. caché en la nube: la función "archivo" de la nube (CACHE_URL + CACHE_CLAVE; vacías = desactivada)
//   B. carpeta local: ARCHIVO_CARPETA de .env (archivo histórico del PC), que sirve el servicio archivo-pc del compose con el mismo
//      protocolo que "archivo" (los workers de las Edge Functions no pueden leer el disco, solo hacer fetch)
// A y B se unen por (fuente, día, HHMM, tipo) sin duplicar (si está en las dos se lee de la carpeta local: no cuesta descarga).
//
// Reconstrucción: última completa + deltas encadenados (delta.base_lm = lm de la foto anterior). Si falta un eslabón se
// espera a la siguiente completa (una al día, la primera) y el motivo queda en fyt.ingesta.ultimo_error.
//
// Llamada (cabecera x-clave = CLAVE_CRON):  GET|POST /functions/v1/ingerir[?fuente=113i][&max=3][&seg=240][&seco=1]
//   fuente  solo esa fuente (por defecto las cuatro)    max  fotos como máximo por fuente y llamada (3)
//   seg     no empieza otra foto pasados estos segundos (240)   seco=1  solo enseña lo pendiente, no procesa
// La respuesta es JSON; mientras trabaja manda espacios en blanco cada 15 s para que ni el gateway ni el runtime
// den la conexión por muerta (el procesado de la Horda puede tardar minutos).
// Secretos: SUPABASE_DB_URL (la pone el compose), CLAVE_CRON, y opcionales CACHE_URL, CACHE_CLAVE, CACHE_APIKEY.

import postgres from "npm:postgres@3.4.5";

const CLAVE_CRON = Deno.env.get("CLAVE_CRON") ?? "";
const CACHE_URL = (Deno.env.get("CACHE_URL") ?? "").trim();
const CACHE_CLAVE = (Deno.env.get("CACHE_CLAVE") ?? "").trim();
const CACHE_APIKEY = (Deno.env.get("CACHE_APIKEY") ?? "").trim(); // solo si la caché es otra pila local detrás de una pasarela con apikey
const ARCHIVO_URL = (Deno.env.get("ARCHIVO_URL") ?? "").trim();       // servicio archivo-pc (carpeta del PC)
const FUENTES = ["113c", "113i", "116c", "116i"];
const BANDAS = ["SHORT", "MEDIUM", "LONG", "VERY_LONG"];
const RE_RUTA = /^crudo\/(\d{3}[ic])\/(\d{4}-\d{2}-\d{2})\/(\d{4})\.(completa|delta)\.json\.gz$/;

type Rec = [number, number, number | null, number, number | undefined, unknown, unknown]; // item, q, p, tl, bid, xi, xa
interface Entrada { fuente: string; dia: string; hhmm: string; tipo: "completa" | "delta"; origen: "carpeta" | "cache"; ruta: string }
interface Estado { lm: string | null; lmMs: number }

// ------------------------------------------------------------ utilidades
const fechaMadrid = (ms: number) => new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/Madrid" }).format(new Date(ms));
const horaMadrid = (ms: number) =>
  new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/Madrid", hour: "2-digit", minute: "2-digit" }).format(new Date(ms)).replace(":", "");
const clave = (e: { dia: string; hhmm: string }) => e.dia + " " + e.hhmm;

async function ungz(b: Uint8Array): Promise<string> {
  const st = new Blob([b]).stream().pipeThrough(new DecompressionStream("gzip"));
  return await new Response(st).text();
}

// hora de Madrid (día + HHMM) -> milisegundos UTC, solo para ficheros cuyo lm falta (muy raro)
function msDeMadrid(dia: string, hhmm: string): number {
  const base = Date.parse(`${dia}T${hhmm.slice(0, 2)}:${hhmm.slice(2)}:00Z`);
  for (const off of [3600000, 7200000]) { // CET / CEST
    const ms = base - off;
    if (fechaMadrid(ms) === dia && horaMadrid(ms) === hhmm) return ms;
  }
  return base - 3600000;
}

// ------------------------------------------------------------ listados (A y B)
// Los dos orígenes hablan el mismo protocolo (?lista=1[&desde=] y ?f=<ruta>): la función "archivo" de la nube (con x-clave)
// y el servicio archivo-pc (carpeta del PC, sin clave: solo es alcanzable dentro de la red de Docker).
interface Origen { nombre: "cache" | "carpeta"; url: string; cab: Record<string, string> }
function origenes(): Origen[] {
  const o: Origen[] = [];
  if (CACHE_URL && CACHE_CLAVE) o.push({ nombre: "cache", url: CACHE_URL, cab: { "x-clave": CACHE_CLAVE, ...(CACHE_APIKEY ? { apikey: CACHE_APIKEY } : {}) } });
  if (ARCHIVO_URL) o.push({ nombre: "carpeta", url: ARCHIVO_URL, cab: {} });
  return o;
}
async function listar(o: Origen, desde: string | null): Promise<Entrada[]> {
  const u = new URL(o.url);
  u.searchParams.set("lista", "1");
  if (desde) u.searchParams.set("desde", desde);
  const r = await fetch(u, { headers: o.cab });
  if (!r.ok) throw new Error(`${o.nombre}: lista ${r.status} ${(await r.text()).slice(0, 200)}`);
  const j = await r.json() as { ficheros: { f: string }[] };
  const out: Entrada[] = [];
  for (const { f } of j.ficheros ?? []) {
    const m = RE_RUTA.exec(f);
    if (m) out.push({ fuente: m[1], dia: m[2], hhmm: m[3], tipo: m[4] as "completa" | "delta", origen: o.nombre, ruta: f });
  }
  return out;
}
async function leerFichero(e: Entrada): Promise<any> {
  const o = origenes().find((x) => x.nombre === e.origen)!;
  const u = new URL(o.url);
  u.searchParams.set("f", e.ruta);
  const r = await fetch(u, { headers: o.cab });
  if (!r.ok) { await r.body?.cancel(); throw new Error(`${o.nombre}: ${e.ruta} ${r.status}`); }
  return JSON.parse(await ungz(new Uint8Array(await r.arrayBuffer())));
}

// ------------------------------------------------------------ reconstrucción de la foto
// Cada fichero trae columnas ordenadas por id: d (id - id anterior), it, q, p, tl (banda 0..3, -1 = otra), bid/xi/xa por índice.
function aplicarCompleta(c: any): Map<number, Rec> {
  const m = new Map<number, Rec>();
  let id = 0;
  for (let i = 0; i < c.n; i++) { id += c.d[i]; m.set(id, [c.it[i], c.q[i], c.p[i], c.tl[i], c.bid?.[i], c.xi?.[i], c.xa?.[i]]); }
  return m;
}
function aplicarDelta(m: Map<number, Rec>, c: any) {
  let g = 0;
  for (const d of c.fuera ?? []) { g += d; m.delete(g); }
  let id = 0;
  for (let i = 0; i < c.n; i++) { id += c.d[i]; m.set(id, [c.it[i], c.q[i], c.p[i], c.tl[i], c.bid?.[i], c.xi?.[i], c.xa?.[i]]); }
}
// Inversión exacta de crudo() de la función "recoger": vuelve al JSON con forma Blizzard
function aBlizzard(m: Map<number, Rec>, precio: string): string {
  const partes: string[] = [];
  for (const [id, [it, q, p, tl, bid, xi, xa]] of m) {
    let s = `{"id":${id},"item":`;
    s += xi ? JSON.stringify({ id: it, ...(xi as object) }) : `{"id":${it}}`;
    if (q) s += `,"quantity":${q}`;           // crudo() guarda 0 cuando no había quantity
    if (p !== null && p !== undefined) s += `,"${precio}":${p}`;
    if (bid !== undefined) s += `,"bid":${bid}`;
    if (tl >= 0) s += `,"time_left":"${BANDAS[tl]}"`;
    if (xa) for (const [k, v] of Object.entries(xa as object)) if (v !== undefined) s += `,${JSON.stringify(k)}:${JSON.stringify(v)}`;
    partes.push(s + "}");
  }
  return `{"auctions":[${partes.join(",")}]}`;
}
const msDe = (lm: string | undefined | null) => (lm ? Date.parse(lm) : NaN);
const mismoLm = (a: string | undefined | null, b: string | undefined | null) =>
  !!a && !!b && (a === b || (!isNaN(msDe(a)) && msDe(a) === msDe(b)));

// ------------------------------------------------------------ una fuente
async function ingerirFuente(sql: ReturnType<typeof postgres>, fuente: string, listaCache: Entrada[], listaDisco: Entrada[],
  opc: { max: number; limite: number; seco: boolean }): Promise<Record<string, unknown>> {
  const casa = Number(fuente.slice(0, 3)), tipoFuente = fuente.slice(3);
  const t0 = Date.now();
  const [f] = await sql`select lm, t from fyt.fuente where casa = ${casa} and tipo = ${tipoFuente}`;
  const [ing] = await sql`select ultimo_error from fyt.ingesta where casa = ${casa} and tipo = ${tipoFuente}`;
  const ultMs: number = f?.t ? new Date(f.t).getTime() : 0;
  const ultima = f?.t ? clave({ dia: fechaMadrid(ultMs), hhmm: horaMadrid(ultMs) }) : "";

  // A y B unidos por (día, HHMM, tipo); si está en las dos, manda el disco (no cuesta descarga)
  const porClave = new Map<string, Entrada>();
  for (const e of [...listaCache, ...listaDisco]) if (e.fuente === fuente) porClave.set(clave(e) + " " + e.tipo, e);
  const todas = [...porClave.values()].sort((a, b) => (clave(a) < clave(b) ? -1 : clave(a) > clave(b) ? 1 : a.tipo === "completa" ? -1 : 1));
  const pend = todas.filter((e) => clave(e) > ultima);
  const res: Record<string, unknown> = { fuente, pendientes: pend.length, procesadas: 0, fotos: [] as unknown[] };
  if (!pend.length || opc.seco) {
    if (opc.seco) res.siguientes = pend.slice(0, 10).map((e) => `${e.origen}:${clave(e)} ${e.tipo}`);
    return res;
  }

  // desde dónde reconstruir: la completa más reciente anterior (o igual) al primer pendiente
  const i0 = todas.indexOf(pend[0]);
  let ini = i0;
  if (pend[0].tipo === "delta") {
    ini = -1;
    for (let k = i0 - 1; k >= 0; k--) if (todas[k].tipo === "completa") { ini = k; break; }
  }
  let estado: Map<number, Rec> | null = null;
  let prev: Estado = { lm: null, lmMs: NaN };
  let falla: string | null = null;
  const anotar = (m: string) => { if (!saltadas.includes(m)) saltadas.push(m); return m; };
  const saltadas: string[] = [];   // eslabones que faltaban: se ignoran hasta la siguiente completa pero quedan anotados
  let hechas = 0, rechazadas = 0;
  const fotos = res.fotos as unknown[];
  const trabajo = ini < 0 ? pend : todas.slice(ini);
  if (ini < 0) falla = anotar(`falta la completa de ${pend[0].dia}: ${pend[0].hhmm} es un delta sin base`);

  for (const e of trabajo) {
    const yaProcesada = clave(e) <= ultima;     // solo se lee para reconstruir el estado
    if (!yaProcesada && (hechas >= opc.max || Date.now() > opc.limite)) break;
    let c: any;
    try { c = await leerFichero(e); }
    catch (er) { falla = anotar(`${e.origen}: no se pudo leer ${clave(e)} ${e.tipo}: ${er}`); estado = null; continue; }
    const v = c?.v;
    if (v !== 2) {
      // formato antiguo: solo se entiende una foto Blizzard tal cual ({auctions:[...]}); lo demás se salta
      if (Array.isArray(c?.auctions)) { /* abajo */ } else { falla = anotar(`formato v=${v} no soportado en ${clave(e)} ${e.tipo}`); estado = null; continue; }
    }
    let json: string; let lm: string | undefined; let precio = fuente.endsWith("c") ? "unit_price" : "buyout"; let n = 0;
    if (v !== 2) {
      lm = c.lm; n = c.auctions.length; json = JSON.stringify({ auctions: c.auctions });
      estado = null; prev = { lm: lm ?? null, lmMs: msDe(lm) };
      if (yaProcesada) continue;
    } else {
      precio = c.precio ?? precio; lm = c.lm;
      if (e.tipo === "completa" || c.tipo === "completa") { estado = aplicarCompleta(c); falla = null; }
      else {
        if (!estado) { falla = falla ?? anotar(`falta un eslabón: delta ${clave(e)} sin estado previo`); continue; }
        if (!mismoLm(c.base_lm, prev.lm)) {
          falla = anotar(`falta un eslabón: el delta ${clave(e)} parte de ${c.base_lm} y la foto anterior es ${prev.lm}`);
          estado = null; continue;
        }
        aplicarDelta(estado, c);
        if (c.n_total !== undefined && c.n_total !== estado.size) {
          // Blizzard a veces repite un id de subasta en la misma foto: recoger lo guarda dos veces (n_total lo cuenta)
          // pero el estado por id solo una. Una diferencia pequeña es eso y la foto vale; una grande es un eslabón roto.
          const dif = Math.abs(c.n_total - estado.size);
          if (dif > Math.max(20, c.n_total * 0.001)) {
            falla = anotar(`delta ${clave(e)}: tamaño ${estado.size} y debería ser ${c.n_total}`); estado = null; continue;
          }
          anotar(`aviso: delta ${clave(e)} con ${dif} subastas de id repetido (tamaño ${estado.size}, n_total ${c.n_total}); se procesa`);
        }
        falla = null;
      }
      prev = { lm: lm ?? null, lmMs: msDe(lm) };
      n = estado!.size;
      if (yaProcesada) continue;
      json = aBlizzard(estado!, precio);
    }
    // foto lista: a Postgres
    const lmTexto = lm ?? new Date(msDeMadrid(e.dia, e.hhmm)).toUTCString();
    const tIso = new Date(isNaN(msDe(lm)) ? msDeMadrid(e.dia, e.hhmm) : msDe(lm)).toISOString();
    const ts = Date.now();
    const [r] = await sql.unsafe("select fyt.procesar_foto($1::smallint, $2::char(1), $3::text::jsonb, $4::text, $5::timestamptz) r",
      [casa, tipoFuente, json, lmTexto, tIso]);
    json = "";
    const info = r.r as Record<string, unknown>;
    const nuevo = info.nuevo === true;
    if (nuevo) hechas++; else rechazadas++;
    fotos.push({ fichero: `${e.origen}:${clave(e)} ${e.tipo}`, nuevo, subastas: n, vendidas: info.vendidas, seg: Math.round((Date.now() - ts) / 100) / 10, motivo: info.motivo });
    if (info.motivo === "ocupada") break;
    if (nuevo) {
      await sql`insert into fyt.ingesta (casa, tipo, ultimo_lm, ultimo_t, ultimo_fichero, ultimo_origen, procesadas, actualizado)
        values (${casa}, ${tipoFuente}, ${lmTexto}, ${tIso}, ${e.ruta}, ${e.origen}, 1, now())
        on conflict (casa, tipo) do update set ultimo_lm = excluded.ultimo_lm, ultimo_t = excluded.ultimo_t,
          ultimo_fichero = excluded.ultimo_fichero, ultimo_origen = excluded.ultimo_origen,
          procesadas = fyt.ingesta.procesadas + 1, actualizado = now()`;
    }
  }
  res.procesadas = hechas; res.rechazadas = rechazadas;
  res.pendientes = Math.max(0, pend.length - hechas - rechazadas);
  if (falla) res.espera = falla;
  if (saltadas.length) res.saltadas = saltadas;

  // aviso para fyt.ingesta: lo que sigue esperando, o lo que se saltó y ya se resolvió con una completa posterior.
  // Solo cuenta un error nuevo cuando cambia el texto (si no, cada llamada de 5 min sumaría lo mismo)
  const aviso = falla ?? (saltadas.length ? saltadas.join("; ") + " (saltado: se siguió con la siguiente completa)" : null);
  if (aviso) {
    await sql`insert into fyt.ingesta (casa, tipo, errores, ultimo_error, error_en) values (${casa}, ${tipoFuente}, 1, ${aviso}, now())
      on conflict (casa, tipo) do update set
        errores = fyt.ingesta.errores + (case when fyt.ingesta.ultimo_error is distinct from excluded.ultimo_error then 1 else 0 end),
        error_en = case when fyt.ingesta.ultimo_error is distinct from excluded.ultimo_error then now() else fyt.ingesta.error_en end,
        ultimo_error = excluded.ultimo_error`;
  } else if (hechas && ing?.ultimo_error) {
    await sql`update fyt.ingesta set ultimo_error = null where casa = ${casa} and tipo = ${tipoFuente}`;
  }
  if (hechas || aviso) {
    await sql`insert into fyt.registro (casa, tipo, info) values (${casa}, ${tipoFuente},
      ${sql.json({ ingerir: true, procesadas: hechas, rechazadas, espera: falla, saltadas, seg: Math.round((Date.now() - t0) / 100) / 10 } as never)})`;
  }
  return res;
}

// ------------------------------------------------------------ entrada
async function trabajar(url: URL): Promise<Record<string, unknown>> {
  const t0 = Date.now();
  const q = url.searchParams;
  const sel = q.get("fuente");
  const fuentes = sel ? FUENTES.filter((f) => f === sel) : FUENTES;
  if (!fuentes.length) return { error: "fuente?" };
  const opc = { max: Math.max(1, Number(q.get("max") ?? "3")), limite: t0 + Number(q.get("seg") ?? "240") * 1000, seco: q.get("seco") === "1" };
  const sql = postgres(Deno.env.get("SUPABASE_DB_URL")!, { max: 1, onnotice: () => {}, connection: { application_name: "ingerir" } });
  const salida: Record<string, unknown> = { cache: !!(CACHE_URL && CACHE_CLAVE), carpeta: false, fuentes: [] };
  try {
    const [{ bloqueo }] = await sql`select pg_try_advisory_lock(hashtextextended('fyt.ingerir', 0)) bloqueo`;
    if (!bloqueo) return { ocupado: true };
    await sql`set statement_timeout = '1800s'`;
    // desde qué día hay que mirar: el de la foto más antigua que tenga alguna fuente (sin foto: todo)
    const filas = await sql`select casa, tipo, t from fyt.fuente`;
    let desde: string | null = null; let falta = false;
    for (const fu of fuentes) {
      const fi = filas.find((x) => x.casa === Number(fu.slice(0, 3)) && x.tipo === fu.slice(3));
      if (!fi) { falta = true; break; }
      const d = fechaMadrid(new Date(fi.t).getTime());
      if (desde === null || d < desde) desde = d;
    }
    if (falta) desde = null;
    const errores: string[] = [];
    let cache: Entrada[] = [], disco: Entrada[] = [];
    for (const o of origenes()) {
      try { const l = await listar(o, desde); if (o.nombre === "cache") cache = l; else disco = l; }
      catch (e) { errores.push(String(e)); }
    }
    salida.carpeta = disco.length > 0;
    for (const fu of fuentes) {
      try {
        (salida.fuentes as unknown[]).push(await ingerirFuente(sql, fu, cache, disco, opc));
      } catch (e) {
        const msg = String(e);
        (salida.fuentes as unknown[]).push({ fuente: fu, error: msg });
        const casa = Number(fu.slice(0, 3)), tp = fu.slice(3);
        await sql`insert into fyt.ingesta (casa, tipo, errores, ultimo_error, error_en) values (${casa}, ${tp}, 1, ${msg}, now())
          on conflict (casa, tipo) do update set errores = fyt.ingesta.errores + 1, ultimo_error = excluded.ultimo_error, error_en = now()`;
      }
    }
    if (errores.length) salida.avisos = errores;
    await sql`select pg_advisory_unlock(hashtextextended('fyt.ingerir', 0))`;
  } finally {
    await sql.end({ timeout: 5 });
  }
  salida.seg = Math.round((Date.now() - t0) / 100) / 10;
  return salida;
}

Deno.serve((req) => {
  if (!CLAVE_CRON || req.headers.get("x-clave") !== CLAVE_CRON) return new Response("no", { status: 401 });
  const url = new URL(req.url);
  const enc = new TextEncoder();
  let vivo = true;
  const cuerpo = new ReadableStream({
    async start(ctl) {
      const latido = setInterval(() => { if (vivo) try { ctl.enqueue(enc.encode(" ")); } catch { /* cerrado */ } }, 15000);
      let r: Record<string, unknown>;
      try { r = await trabajar(url); }
      catch (e) { console.error("ingerir", e); r = { error: String(e) }; }
      clearInterval(latido); vivo = false;
      ctl.enqueue(enc.encode(JSON.stringify(r)));
      ctl.close();
    },
  });
  return new Response(cuerpo, { headers: { "Content-Type": "application/json" } });
});
