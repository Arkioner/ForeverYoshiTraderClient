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
    const ap = await fetch(`${SB_URL}/rest/v1/rpc/fyt_aplicar_libros`, { method: "POST", headers: H, body: "{}" });
    const aplicado = ap.ok ? await ap.json() : { error: ap.status };
    const info = { envios: envios.length, resumen: resumen.length, libros: nuevosCab.length, aplicado };
    await insertar("subidas", [{ usuario, cuenta, reino: raiz.reino ?? null, envios: envios.length, nuevos: nuevosCab.length, info }]);
    return Response.json(info);
  } catch (e) {
    console.error(e);
    return Response.json({ error: String(e) }, { status: 500 });
  }
});
