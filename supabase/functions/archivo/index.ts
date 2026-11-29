// ForeverYoshiTrader - archivo del bruto (Supabase Edge Function "archivo")
// Deja al PC del usuario bajarse las fotos crudas de subastas que el recolector guarda en el bucket privado "estado"
// (crudo/<fuente>/<YYYY-MM-DD>/<HHMM>.completa|delta.json.gz).
//   GET ?lista=1[&desde=YYYY-MM-DD]  -> { ficheros: [ { f: ruta, n: bytes }, ... ] } (dias >= desde, ordenados por ruta)
//   GET ?f=<ruta>                    -> los bytes del objeto
// Cabeceras: x-clave (secreto CLAVE_SUBIDA) o x-clave-addon (clave personal, validada con la RPC cuenta_de_clave).
// Se despliega con verify_jwt desactivado.

const SB_URL = Deno.env.get("SUPABASE_URL")!;
const SR = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const H = { Authorization: `Bearer ${SR}`, apikey: SR, "Content-Type": "application/json" };

const FUENTES = ["113i", "113c", "116i", "116c"];
const RE_DIA = /^\d{4}-\d{2}-\d{2}$/;
const RE_RUTA = /^crudo\/\d{3}[ic]\/\d{4}-\d{2}-\d{2}\/\d{4}\.(completa|delta)\.json\.gz$/;

interface Objeto { name: string; id?: string | null; metadata?: { size?: number } | null }

async function listar(prefijo: string): Promise<Objeto[]> {
  const out: Objeto[] = [];
  for (let offset = 0; ; offset += 1000) {
    const r = await fetch(`${SB_URL}/storage/v1/object/list/estado`, {
      method: "POST", headers: H,
      body: JSON.stringify({ prefix: prefijo, limit: 1000, offset, sortBy: { column: "name", order: "asc" } }),
    });
    if (!r.ok) throw new Error(`list ${prefijo}: ${r.status}`);
    const lote = (await r.json()) as Objeto[];
    out.push(...lote);
    if (lote.length < 1000) break;
  }
  return out;
}

async function lista(desde: string | null): Promise<Response> {
  const ficheros: { f: string; n: number }[] = [];
  for (const fuente of FUENTES) {
    const dias = (await listar(`crudo/${fuente}/`)).map((o) => o.name).filter((d) => RE_DIA.test(d) && (!desde || d >= desde));
    for (const dia of dias) {
      for (const o of await listar(`crudo/${fuente}/${dia}/`)) {
        if (!o.id) continue; // carpeta, no objeto
        const f = `crudo/${fuente}/${dia}/${o.name}`;
        if (RE_RUTA.test(f)) ficheros.push({ f, n: Number(o.metadata?.size ?? 0) });
      }
    }
  }
  ficheros.sort((a, b) => (a.f < b.f ? -1 : a.f > b.f ? 1 : 0));
  return Response.json({ ficheros });
}

async function fichero(ruta: string): Promise<Response> {
  const r = await fetch(`${SB_URL}/storage/v1/object/estado/${ruta}`, { headers: { Authorization: `Bearer ${SR}`, apikey: SR } });
  if (r.status === 400 || r.status === 404) { await r.body?.cancel(); return new Response("no existe", { status: 404 }); }
  if (!r.ok || !r.body) { await r.body?.cancel(); return new Response("error", { status: 502 }); }
  const cab: Record<string, string> = { "Content-Type": "application/octet-stream" };
  const largo = r.headers.get("content-length");
  if (largo) cab["Content-Length"] = largo;
  return new Response(r.body, { status: 200, headers: cab });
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
  if (req.method !== "GET") return new Response("metodo?", { status: 400 });
  const q = new URL(req.url).searchParams;
  try {
    if (q.get("lista") === "1") {
      const desde = q.get("desde");
      if (desde !== null && desde !== "" && !RE_DIA.test(desde)) return new Response("desde?", { status: 400 });
      return await lista(desde || null);
    }
    const f = q.get("f");
    if (f !== null) {
      if (!RE_RUTA.test(f)) return new Response("ruta?", { status: 400 });
      return await fichero(f);
    }
    return new Response("peticion?", { status: 400 });
  } catch (e) {
    console.error(String(e));
    return Response.json({ error: "fallo interno" }, { status: 500 });
  }
});
