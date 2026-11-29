import { useMemo, useState, type ReactNode } from 'react';
import BuscadorObjeto from './BuscadorObjeto';
import type { Datos } from './datos';
import { guardarLS, leerLS } from './almacen';
import { textoDetalle, type Existencias, type FilaInventario } from './existencias';
import { RECETAS_ALQUIMIA, type CtxCompra, type FilaPlan, type Mercado, type Plan, type Receta, type ResultadoReceta } from './fabricar';
import { Precio, duracion, num } from './formato';
import { comparar, tr, trx } from './i18n';
import { CASAS } from './tipos';
import { IDS_ALQUIMIA, calcularSalida, type FilaFabricar, type Reparto, type StockSalida } from './salida';
import { EnlaceObjeto, FormulaReceta, MaterialPlan, type EstadoCarga } from './PantallaFabricar';

const DIAS = [1, 2, 3, 7];

const nombreCasa = (c: 1 | 0 | number) => (c === 0 ? tr('Vendedor') : CASAS[c as 113 | 116].nombre);
const diasTexto = (n: number) => (n === 1 ? tr('1 día') : tr('{n} días', { n }));

interface Props {
  datos: Datos;
  mercado: Mercado;
  vendedor: Record<string, number>;
  resultados: ResultadoReceta[];
  nivel: number;
  tengoOvr: Record<number, boolean>;
  tengo: (r: Receta) => boolean;
  marcarTengo: (r: Receta, v: boolean) => void;
  soloFiable: boolean;
  /** recetas aprendidas leídas del juego */
  sabidas: Set<number>;
  /** existencias tal como las ve el addon */
  exist: Existencias;
  /** existencias con los ajustes a mano */
  existSalida: Existencias;
  stock: Map<number, number>;
  inv: FilaInventario[] | null;
  errorInv: string | null;
  antig: number | null;
  estadoLibro: EstadoCarga;
  manual: Record<number, number>;
  cambiarManual: (m: Record<number, number>) => void;
  anterior: Mercado;
  botonActualizar: ReactNode;
  nombre: (id: number) => string;
  /** tarjeta del plan fijado, si hay uno */
  fijado: ReactNode;
  onFijar: (plan: Plan, valorPropio: number) => void;
  onCrear: (filas: FilaPlan[], ctx: CtxCompra) => void;
}

/** "Dar salida a lo que tengo": qué comprar, fabricar y vender para sacar el máximo oro de las existencias. */
export default function PanelSalida(p: Props) {
  const [dias, setDias] = useState(() => { const v = Number(leerLS('fyt.fab.salida.dias', '2')); return DIAS.includes(v) ? v : 2; });
  const [presupuesto, setPresupuesto] = useState(() => leerLS('fyt.fab.salida.presupuesto', ''));
  const [noComprar, setNoComprar] = useState(() => leerLS('fyt.fab.salida.nocomprar', '0') === '1');
  const presCobre = presupuesto.trim() !== '' && Number(presupuesto) >= 0 ? Math.round(Number(presupuesto) * 10000) : Infinity;

  const candidatas = useMemo(
    () => p.resultados.filter((r) => r.receta.skill <= p.nivel && r.opciones.length > 0 && p.tengo(r.receta)),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [p.resultados, p.nivel, p.tengoOvr, p.sabidas],
  );
  const res = useMemo(
    () => calcularSalida({ candidatas, existencias: p.stock, mercado: p.mercado, vendedor: p.vendedor, dias, presupuesto: presCobre, noComprar, soloFiable: p.soloFiable, anterior: p.anterior }),
    [candidatas, p.stock, p.mercado, p.vendedor, dias, presCobre, noComprar, p.soloFiable, p.anterior],
  );
  const ctx = useMemo<CtxCompra>(() => ({ mercado: p.mercado, anterior: p.anterior, existencias: p.stock }), [p.mercado, p.anterior, p.stock]);
  const hayStock = p.stock.size > 0;
  const plan = res.plan;
  const ventaDe = (id: number) => plan.filas.find((f) => f.receta.mats.some(([m]) => m === id))?.opcion.casa ?? null;

  return (
    <>
      <div className="tarjeta ya-tienes">
        <h3>{tr('Lo que tienes')}</h3>
        <Existencias {...p} hayStock={hayStock} />
      </div>

      <div className="filtros">
        <label>{tr('Días que esperas para vender')}
          <select value={dias} onChange={(e) => { const v = Number(e.target.value); setDias(v); guardarLS('fyt.fab.salida.dias', String(v)); }}>
            {DIAS.map((d) => <option key={d} value={d}>{diasTexto(d)}</option>)}
          </select>
        </label>
        <label>{tr('Presupuesto máximo para comprar lo que falta (oro; vacío = sin límite)')}
          <input type="number" min={0} step="any" value={presupuesto} disabled={noComprar}
            onChange={(e) => { setPresupuesto(e.target.value); guardarLS('fyt.fab.salida.presupuesto', e.target.value); }} />
        </label>
        <label className="check">
          <input type="checkbox" checked={noComprar} onChange={(e) => { setNoComprar(e.target.checked); guardarLS('fyt.fab.salida.nocomprar', e.target.checked ? '1' : '0'); }} />
          {tr('No comprar nada')}
        </label>
      </div>

      <RecetasUsadas {...p} />

      {p.fijado}

      {hayStock && (p.fijado
        ? <details className="tarjeta plegable"><summary>{tr('Plan nuevo calculado ahora (no sustituye al fijado)')}</summary><Resultado p={p} res={res} dias={dias} ctx={ctx} ventaDe={ventaDe} /></details>
        : <div className="tarjeta plan"><h3>{tr('Dar salida a lo que tengo')}</h3><Resultado p={p} res={res} dias={dias} ctx={ctx} ventaDe={ventaDe} /></div>)}
    </>
  );
}

/** Lista editable de lo que tienes: detectado por el addon, corregido a mano, y objetos añadidos. */
function Existencias(p: Props & { hayStock: boolean }) {
  const [anadiendo, setAnadiendo] = useState(false);
  const [aviso, setAviso] = useState<string | null>(null);
  const ahora = Date.now();
  const ids = useMemo(() => {
    const s = new Set<number>();
    for (const id of p.exist.total.keys()) if (IDS_ALQUIMIA.has(id)) s.add(id);
    for (const k of Object.keys(p.manual)) s.add(Number(k));
    return [...s].sort((a, b) => comparar(p.nombre(a), p.nombre(b)));
  }, [p.exist, p.manual, p.nombre]);
  const hayAjustes = Object.keys(p.manual).length > 0;

  const poner = (id: number, n: number) => {
    const v = Math.max(0, Math.floor(Number.isFinite(n) ? n : 0));
    const m = { ...p.manual };
    if (v === (p.exist.total.get(id) ?? 0)) delete m[id];
    else m[id] = v;
    p.cambiarManual(m);
  };

  return (
    <>
      {p.errorInv && <p className="neg">{tr('No se pudieron cargar tus existencias: {error}', { error: p.errorInv })}</p>}
      {!p.inv && !p.errorInv && <p className="muted">{tr('Cargando tus existencias...')}</p>}
      <p className="muted">
        {tr('El addon solo conoce lo que ha visto: lo de cada personaje llega cuando entras con él al juego y abres el banco y el buzón. Mientras tanto, corrige la cantidad aquí o añade objetos a mano.')}
      </p>
      {p.inv && !p.hayStock && (
        <div className="nota">
          {tr('Todavía no sabemos qué tienes. Hace falta: addon 0.10.2 o superior, tu clave personal en config.txt (ORDENES_CLAVE, se crea en Órdenes → "Conectar con el addon") y entrar en el juego con cada personaje y abrir el banco y el buzón.')}
          {' '}<b>{tr('O añade objetos a mano.')}</b>
        </div>
      )}
      {p.antig !== null && p.exist.filas > 0 && (
        <p className={p.antig > 24 * 3600000 ? 'ambar' : 'muted'}>
          {tr('Tus existencias son de hace {t} (la lectura más antigua). Entra al juego y abre banco y buzón para ponerlas al día.', { t: duracion(p.antig) })}
        </p>
      )}
      {ids.length > 0 && (
        <div className="recetas-plan">
          {ids.map((id) => {
            const det = p.exist.detalle.get(id) ?? [];
            const detectado = p.exist.total.get(id) ?? 0;
            const ajustado = id in p.manual;
            const vieja = det.length ? Math.max(...det.map((d) => ahora - new Date(d.t).getTime())) : null;
            return (
              <div className="receta-plan fila-existencia" key={id}>
                <p><b><EnlaceObjeto id={id} objeto={p.datos.objetos.get(id)} /></b></p>
                <p className="muted">
                  {detectado > 0
                    ? tr('Detectado: {n} ({detalle}){hace}', { n: num(detectado), detalle: textoDetalle(det), hace: vieja !== null ? ' · ' + tr('lectura de hace {t}', { t: duracion(vieja) }) : '' })
                    : tr('El addon no ha visto ninguno.')}
                  {ajustado && <span className="ambar"> · {detectado > 0 ? tr('corregido a mano') : tr('añadido a mano')}</span>}
                </p>
                <label className="cantidad">{tr('Tienes')}
                  <input type="number" min={0} step={1} value={p.stock.get(id) ?? 0} onChange={(e) => poner(id, Number(e.target.value))} />
                </label>
              </div>
            );
          })}
        </div>
      )}
      <p className="acciones">
        <button type="button" onClick={() => { setAnadiendo((a) => !a); setAviso(null); }}>{anadiendo ? tr('Cancelar') : tr('Añadir objeto')}</button>
        {hayAjustes && <button type="button" onClick={() => p.cambiarManual({})}>{tr('Quitar ajustes')}</button>}
      </p>
      {anadiendo && (
        <div className="tarjeta">
          <BuscadorObjeto datos={p.datos} valor={null} onElegir={(id) => {
            if (id === null) return;
            if (!IDS_ALQUIMIA.has(id)) { setAviso(tr('Ese objeto no es material ni producto de ninguna receta de alquimia.')); return; }
            setAviso(null);
            poner(id, Math.max(1, p.stock.get(id) ?? 0));
            setAnadiendo(false);
          }} />
          {aviso && <p className="ambar">{aviso}</p>}
        </div>
      )}
    </>
  );
}

/** Recetas que se tienen en cuenta: las que usan algo de lo que tienes, con su casilla "la tengo". */
function RecetasUsadas(p: Props) {
  const lista = useMemo(
    () => RECETAS_ALQUIMIA.recetas.filter((r) => r.skill <= p.nivel && r.mats.some(([id]) => (p.stock.get(id) ?? 0) > 0)),
    [p.nivel, p.stock],
  );
  if (lista.length === 0) return null;
  const activas = lista.filter((r) => p.tengo(r)).length;
  return (
    <details className="tarjeta plegable">
      <summary>{tr('Recetas que se tienen en cuenta ({a} de {n})', { a: num(activas), n: num(lista.length) })}</summary>
      <p className="muted">{tr('Desmarca las que no tengas aprendidas: el plan no las usará. Por defecto, las que se aprenden con un objeto están desmarcadas.')}</p>
      <ul className="lista-recetas">
        {lista.map((r) => (
          <li key={r.hechizo}>
            <label>
              <input type="checkbox" checked={p.tengo(r)} onChange={(e) => p.marcarTengo(r, e.target.checked)} />{' '}
              {p.nombre(r.producto)} <span className="muted">({tr('nivel {n}', { n: r.skill })})</span>
            </label>
          </li>
        ))}
      </ul>
    </details>
  );
}

function Resultado({ p, res, dias, ctx, ventaDe }: { p: Props; res: ReturnType<typeof calcularSalida>; dias: number; ctx: CtxCompra; ventaDe: (id: number) => 113 | 116 | null }) {
  const [verTodo, setVerTodo] = useState(false);
  const r = res.resumen;
  const plan = res.plan;
  const compra = plan.compra.filter((l) => l.comprar > 0);
  const orientativo = compra.some((l) => l.orientativo);
  const nada = plan.filas.length === 0 && res.sobrante.length === 0 && res.terminados.length === 0;
  const sobrante = verTodo ? res.sobrante : res.sobrante.slice(0, 8);
  const redondo = (v: number) => Math.round(v);

  const sueltosFrase = r.terminados > 0
    ? trx('Con lo que tienes puedes recuperar unos {total}: {fab} fabricando, {sue} vendiendo materiales sueltos y {ter} vendiendo pociones que ya tienes hechas.', {
      total: <b><Precio v={redondo(r.total)} /></b>, fab: <b><Precio v={redondo(r.fabricando)} /></b>, sue: <b><Precio v={redondo(r.sueltos)} /></b>, ter: <b><Precio v={redondo(r.terminados)} /></b>,
    })
    : trx('Con lo que tienes puedes recuperar unos {total}: {fab} fabricando, {sue} vendiendo materiales sueltos.', {
      total: <b><Precio v={redondo(r.total)} /></b>, fab: <b><Precio v={redondo(r.fabricando)} /></b>, sue: <b><Precio v={redondo(r.sueltos)} /></b>,
    });
  const compraFrase = r.unidadesCompra === 0
    ? tr('No tienes que comprar nada.')
    : trx(r.unidadesCompra === 1 ? 'Solo tienes que comprar {n} unidad ({oro}).' : 'Solo tienes que comprar {n} unidades ({oro}).', { n: <b>{num(r.unidadesCompra)}</b>, oro: <b><Precio v={redondo(r.inversion)} /></b> });

  return (
    <>
      {nada ? <p className="muted">{tr('Con lo que tienes no sale nada que fabricar ni vender con los precios de ahora.')}</p> : (
        <>
          <p className="plan-resumen">{sueltosFrase}</p>
          <p className="plan-resumen">
            {compraFrase}{' '}
            {r.extra >= 100 && trx('Fabricando sacas unos {extra} más que vendiéndolo todo suelto.', { extra: <b><Precio v={redondo(r.extra)} /></b> })}
            {r.extra < 100 && plan.filas.length === 0 && (r.sueltos > 0 || r.terminados > 0) && tr('Con los precios de ahora fabricar no compensa: lo mejor es vender suelto.')}
          </p>
          {orientativo && (
            <div className="nota" role="status">
              {p.estadoLibro === 'cargando'
                ? tr('Precios orientativos: se están cargando las ofertas reales de la última hora.')
                : tr('Precio orientativo: no tenemos las ofertas reales, así que lo que pagarás puede ser más. Pulsa Actualizar precios ahora.')}
            </div>
          )}
        </>
      )}

      {(plan.filas.length > 0 || compra.length > 0) && (
        <>
          <h4 className="paso"><span className="num-paso">1</span> {tr('Comprar')}</h4>
          {compra.length === 0 ? <p className="muted">{tr('No tienes que comprar nada: con lo que tienes llega.')}</p> : (
            <div className="recetas-plan">
              {compra.map((l) => (
                <MaterialPlan key={l.id} l={l} datos={p.datos} nombre={p.nombre} existencias={p.existSalida} conExistencias ventaCasa={ventaDe(l.id)} prog={null} />
              ))}
            </div>
          )}

          <h4 className="paso"><span className="num-paso">2</span> {tr('Fabricar')}</h4>
          <div className="recetas-plan">
            {res.filas.map((f, i) => <FilaFab key={`${f.receta.hechizo}-${f.casa}`} f={f} opcion={plan.filas[i].opcion} datos={p.datos} nombre={p.nombre} marcarTengo={p.fijado ? undefined : p.marcarTengo} />)}
          </div>
        </>
      )}

      {(plan.filas.length > 0 || res.terminados.length > 0 || res.sobrante.length > 0) && (
        <>
          <h4 className="paso"><span className="num-paso">3</span> {tr('Vender')}</h4>
          <div className="recetas-plan">
            {res.filas.map((f) => (
              <div className="receta-plan" key={`${f.receta.hechizo}-${f.casa}`}>
                <p>
                  {trx('{n} × {objeto} en {casa}.', { n: <b>{num(f.unidades)}</b>, objeto: <EnlaceObjeto id={f.receta.producto} objeto={p.datos.objetos.get(f.receta.producto)} />, casa: <b>{nombreCasa(f.casa)}</b> })}
                  {' '}{trx('Ponlas a {precio}: unas {d} al día durante {dias}.', { precio: <Precio v={Math.round(f.precio)} />, d: <b>{num(f.porDia)}</b>, dias: diasTexto(dias) })}
                </p>
                <p className="muted">
                  {trx('Ingreso neto esperado: {precio}.', { precio: <Precio v={Math.round(f.ingreso)} /> })}
                  {f.vendibles < f.unidades && ' ' + tr('Solo caben {v} en {dias}: guarda las otras {k} para más adelante.', { v: num(f.vendibles), dias: diasTexto(dias), k: num(f.unidades - f.vendibles) })}
                  {f.casa === 116 && ' ' + tr('Se envía por correo al alt.')}
                </p>
              </div>
            ))}
            {res.terminados.map((s) => (
              <div className="receta-plan" key={`t-${s.item}`}>
                <p><b>{num(s.n)} × <EnlaceObjeto id={s.item} objeto={p.datos.objetos.get(s.item)} /></b> <span className="muted">· {tr('Vender tal cual')}</span></p>
                <Recomendacion s={s} dias={dias} />
              </div>
            ))}
          </div>

          {res.sobrante.length > 0 && (
            <>
              <h4>{tr('Lo que sobra')}</h4>
              <p className="muted">{tr('Lo que no entra en el plan: qué hacer con ello.')}</p>
              <div className="recetas-plan">
                {sobrante.map((s) => (
                  <div className="receta-plan" key={`s-${s.item}`}>
                    <p><b>{num(s.n)} × <EnlaceObjeto id={s.item} objeto={p.datos.objetos.get(s.item)} /></b></p>
                    <Recomendacion s={s} dias={dias} />
                  </div>
                ))}
              </div>
              {res.sobrante.length > 8 && <p><button type="button" onClick={() => setVerTodo((v) => !v)}>{verTodo ? tr('Ver menos') : tr('Ver los {n} objetos', { n: num(res.sobrante.length) })}</button></p>}
            </>
          )}
        </>
      )}

      {plan.filas.length > 0 && (
        <>
          <p className="muted">{tr('Si vas a seguir este plan, fíjalo: así no cambia cuando cambien los precios y la web te dice cuánto te falta de cada material.')}</p>
          <p>
            <button type="button" className="primario" onClick={() => p.onCrear(plan.filas, ctx)}>{tr('Crear órdenes del plan')}</button>{' '}
            {!p.fijado && <button type="button" onClick={() => p.onFijar(plan, r.valorPropio)}>{tr('Fijar este plan')}</button>}{' '}
            {p.botonActualizar}
          </p>
        </>
      )}
      {plan.filas.length === 0 && !nada && <p>{p.botonActualizar}</p>}
    </>
  );
}

function FilaFab({ f, opcion, datos, nombre, marcarTengo }: { marcarTengo?: (r: Receta, v: boolean) => void; f: FilaFabricar; opcion: Plan['filas'][number]['opcion']; datos: Datos; nombre: (id: number) => string }) {
  const lista = (l: { id: number; n: number }[]) => l.map((x) => `${num(x.n)} × ${nombre(x.id)}`).join(', ');
  return (
    <div className="receta-plan">
      <FormulaReceta receta={f.receta} opcion={opcion} objetos={datos.objetos} />
      <p>
        {trx(f.crafts === 1 ? 'Repite {n} vez → obtienes {u} pociones.' : 'Repite {n} veces → obtienes {u} pociones.', { n: <b>{num(f.crafts)}</b>, u: <b>{num(f.unidades)}</b> })}
        <span className="muted"> {tr('Alquimia')} {f.receta.skill}{f.receta.transmutacion ? tr(' · Transmutación (1 al día)') : ''}.</span>
      </p>
      {marcarTengo && (
        <label className="check-mini"><input type="checkbox" checked aria-label={tr('La tengo')} onChange={() => marcarTengo(f.receta, false)} /> {tr('la tengo')} <span className="muted">{tr('(desmarca si no la tienes aprendida)')}</span></label>
      )}
      {f.propios.length > 0 && <p>{tr('Gastas de lo que ya tienes: {lista}.', { lista: lista(f.propios) })}</p>}
      {f.comprados.length > 0 && <p>{tr('Compras: {lista}.', { lista: lista(f.comprados) })}</p>}
      <p className="muted">
        {trx('Sacas {ingreso} vendiéndolas; si en vez de fabricar vendieras suelto lo tuyo que gastas, sacarías {suelto}. Ganas {extra} de más.', {
          ingreso: <Precio v={Math.round(f.ingreso - f.compra)} />, suelto: <Precio v={Math.round(f.valorPropio)} />, extra: <b><Precio v={Math.round(f.ganancia)} /></b>,
        })}
      </p>
    </div>
  );
}

function LineaReparto({ r, s, dias }: { r: Reparto; s: StockSalida; dias: number }) {
  void dias;
  if (r.casa === 0) {
    return <p>{trx('Véndelo al vendedor: {n} a {precio} cada uno.', { n: <b>{num(r.n)}</b>, precio: <Precio v={Math.round(r.precio)} /> })}</p>;
  }
  const casa = <b>{nombreCasa(r.casa)}</b>;
  const vars = { casa, d: <b>{num(r.porDia ?? 0)}</b>, precio: <Precio v={Math.round(r.precio)} />, neto: <Precio v={Math.round(r.neto)} />, n: <b>{num(r.n)}</b>, k: num(s.guardar) };
  if (s.repartos.length === 1) {
    return <p>{s.guardar > 0
      ? trx('Pon {n} ahora en {casa}: unas {d} al día a ~{precio} (neto {neto} por unidad). Guarda el resto ({k}).', vars)
      : trx('Véndelo suelto en {casa}: unas {d} al día a ~{precio} (neto {neto} por unidad).', vars)}</p>;
  }
  return <p>{trx('Pon {n} en {casa}: unas {d} al día a ~{precio} (neto {neto} por unidad).', vars)}</p>;
}

/** Qué hacer con unas unidades de un objeto, según lo que aguanta el mercado en el plazo. */
function Recomendacion({ s, dias }: { s: StockSalida; dias: number }) {
  if (s.repartos.length === 0) return <p className="muted">{tr('No hay mercado para esto: guárdalo.')}</p>;
  return (
    <>
      {s.repartos.map((r) => <LineaReparto key={r.casa} r={r} s={s} dias={dias} />)}
      {s.repartos.length > 1 && s.guardar > 0 && <p className="muted">{tr('El resto ({k}) no cabe en {dias}: guárdalo.', { k: num(s.guardar), dias: diasTexto(dias) })}</p>}
      <p className="muted">{trx('Ingreso neto esperado: {precio}.', { precio: <Precio v={Math.round(s.neto)} /> })}</p>
    </>
  );
}
