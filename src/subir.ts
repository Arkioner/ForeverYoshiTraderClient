/**
 * Subir una profesión gastando lo mínimo. Lógica pura (sin mercado ni pantalla) para poder probarla.
 * Replica ns.ProbPunto y ns.PlanSubida del addon (Analisis.lua), salvo los puntos de los pasos intermedios de la cadena.
 */

export interface RecetaSubida {
  hechizo: number;
  skill: number;
  amarillo: number;
  gris: number;
  mats: [number, number][];
}

/** Probabilidad de subir un punto con la habilidad `nivel`: naranja 100 %, gris 0 %, lineal entre amarillo y gris. */
export function probPunto(r: Pick<RecetaSubida, 'skill' | 'amarillo' | 'gris'>, nivel: number): number {
  if (nivel < r.skill) return 0;
  if (r.gris <= r.amarillo) return nivel < r.gris ? 1 : 0;
  return Math.max(0, Math.min(1, (r.gris - nivel) / (r.gris - r.amarillo)));
}

export interface CandSubida<R extends RecetaSubida = RecetaSubida> {
  receta: R;
  /** cobre de materiales de una fabricación */
  coste: number;
  /** objeto que se fabrica (las cuotas de venta se cuentan por producto en todo el plan) */
  producto: number;
  /** unidades que da una fabricación */
  cantidad: number;
  /** cobre por unidad que queda vendiéndola en subasta (0 = no se vende) */
  netoSubasta: number;
  /** cobre por unidad vendiéndola al vendedor */
  vendedor: number;
  /** unidades de este producto que el mercado absorbe en el plan (capacidad diaria × días); Infinity = sin tope */
  cupo: number;
  /** cobre que cuesta aprenderla; null = ya la sabes */
  aprender: number | null;
}

export interface TramoSubida<R extends RecetaSubida = RecetaSubida> {
  cand: CandSubida<R>;
  desde: number;
  hasta: number;
  /** fabricaciones esperadas (con decimales) */
  veces: number;
  /** fabricaciones redondeadas hacia arriba */
  nveces: number;
  /** unidades que se recuperan por subasta y al vendedor (esperadas) */
  unidadesSubasta: number;
  unidadesVendedor: number;
  coste: number;
  recupera: number;
  neto: number;
  /** coste neto por nivel subido en el tramo */
  netoPunto: number;
  /** lo que cuesta aprender la receta si se aprende en este tramo (0 si ya la sabías) */
  aprender: number;
  /** probabilidad de punto al empezar el tramo */
  prob: number;
}

export interface PlanSubida<R extends RecetaSubida = RecetaSubida> {
  nivel: number;
  objetivo: number;
  tramos: TramoSubida<R>[];
  /** primer nivel en el que ninguna receta da puntos (el plan se corta ahí); null = llega al objetivo */
  atasco: number | null;
  coste: number;
  recupera: number;
  neto: number;
  aprender: number;
  /** fabricaciones totales (redondeadas por tramo) */
  veces: number;
  /** materiales base necesarios (con las fabricaciones redondeadas), en orden de aparición */
  mats: { id: number; n: number }[];
}

/** Plan nivel a nivel: en cada nivel, la receta de menor coste neto por punto de las que dan puntos. */
export function planSubida<R extends RecetaSubida>(cands: CandSubida<R>[], nivel: number, objetivo: number): PlanSubida<R> {
  objetivo = Math.max(objetivo, nivel + 1);
  const aprendidas = new Set<number>();
  /** unidades de cada producto ya asignadas por el plan (para repartir la cuota de subasta) */
  const usado = new Map<number, number>();
  const tramos: TramoSubida<R>[] = [];
  let atasco: number | null = null;
  let actual: TramoSubida<R> | null = null;
  for (let L = nivel; L < objetivo; L++) {
    let mejor: CandSubida<R> | null = null;
    let mejorN = Infinity;
    let mejorP = 0;
    let mejorRec = { rec: 0, ah: 0, vend: 0 };
    for (const c of cands) {
      const p = probPunto(c.receta, L);
      if (p <= 0) continue;
      // Para subir este nivel hacen falta 1/p fabricaciones: la recuperación marginal depende de lo ya asignado.
      const u = c.cantidad / p;
      const ah = Math.max(0, Math.min(u, c.cupo - (usado.get(c.producto) ?? 0)));
      const rec = ah * Math.max(c.netoSubasta, c.vendedor) + (u - ah) * c.vendedor;
      let n = c.coste / p - rec;
      // Aprenderla se reparte entre los niveles que quedan
      if (c.aprender !== null && !aprendidas.has(c.receta.hechizo)) n += c.aprender / (objetivo - L);
      if (n < mejorN) { mejor = c; mejorN = n; mejorP = p; mejorRec = { rec, ah, vend: u - ah }; }
    }
    if (!mejor) { atasco = L; break; }
    const veces = 1 / mejorP;
    if (!actual || actual.cand !== mejor) {
      let aprender = 0;
      if (mejor.aprender !== null && !aprendidas.has(mejor.receta.hechizo)) {
        aprendidas.add(mejor.receta.hechizo);
        aprender = mejor.aprender;
      }
      actual = { cand: mejor, desde: L, hasta: L, veces: 0, nveces: 0, unidadesSubasta: 0, unidadesVendedor: 0, coste: 0, recupera: 0, neto: 0, netoPunto: 0, aprender, prob: mejorP };
      tramos.push(actual);
    }
    actual.hasta = L;
    actual.veces += veces;
    actual.coste += mejor.coste * veces;
    actual.recupera += mejorRec.rec;
    actual.unidadesSubasta += mejorRec.ah;
    actual.unidadesVendedor += mejorRec.vend;
    usado.set(mejor.producto, (usado.get(mejor.producto) ?? 0) + mejor.cantidad * veces);
  }
  const plan: PlanSubida<R> = { nivel, objetivo, tramos, atasco, coste: 0, recupera: 0, neto: 0, aprender: 0, veces: 0, mats: [] };
  const mats = new Map<number, number>();
  for (const x of tramos) {
    x.neto = x.coste - x.recupera;
    x.netoPunto = x.neto / (x.hasta - x.desde + 1);
    x.nveces = Math.ceil(x.veces - 0.0001);
    plan.coste += x.coste;
    plan.recupera += x.recupera;
    plan.aprender += x.aprender;
    plan.veces += x.nveces;
    for (const [id, n] of x.cand.receta.mats) mats.set(id, (mats.get(id) ?? 0) + n * x.nveces);
  }
  plan.neto = plan.coste - plan.recupera;
  plan.mats = [...mats].map(([id, n]) => ({ id, n }));
  return plan;
}
