import { useMemo, useState } from 'react';
import type { Datos } from './datos';
import { coincideObjeto } from './buscarObjeto';
import { NombreObjeto, Precio, nombreObjeto, num, pct, precioTexto } from './formato';
import { DetalleMovil, SelectorOrden, TarjetaMovil, ThOrden, ordenarPor, useEsMovil, useEstadoOrden } from './movil';
import { T, tr } from './i18n';
import { RECETAS_PROFESION, costeMaterial, vendedorConfirmado, type Receta } from './fabricar';
import { vendedorTodas } from './recetasTodas';
import { gananciaPorObjeto, grupoGanancia, type FilaGanancia, type OrigenCoste, type OrigenPrecioMat, type RecetaCoste } from './gananciaObjeto';
import type { Periodo } from './balance';
import type { Buzon } from './tipos';

interface Col {
  k: string;
  titulo: string;
  izq?: boolean;
  tip?: string;
  valor: (f: FilaGanancia, nombre: string) => number | string | null;
}

const COLS: Col[] = [
  { k: 'objeto', titulo: T('Objeto'), izq: true, valor: (_f, n) => n.toLowerCase() },
  { k: 'unidades', titulo: T('Vendidas'), tip: T('Unidades vendidas en subasta en el periodo'), valor: (f) => f.unidades },
  { k: 'ingresado', titulo: T('Ingresado'), tip: T('Lo cobrado por esas ventas (subasta ya sin comisión, más lo cobrado a vendedores)'), valor: (f) => f.ingresado },
  { k: 'coste', titulo: T('Coste/ud'), tip: T('Coste estimado de cada unidad vendida'), valor: (f) => f.costeUnidad },
  { k: 'invertido', titulo: T('Invertido'), tip: T('Coste por unidad × unidades vendidas + depósitos perdidos de ese objeto en el periodo'), valor: (f) => f.invertido },
  { k: 'ganancia', titulo: T('Ganancia'), tip: T('Ingresado - invertido'), valor: (f) => f.ganancia },
  { k: 'gud', titulo: T('Ganancia/ud'), tip: T('Ganancia por unidad vendida'), valor: (f) => f.gananciaUnidad },
  { k: 'rend', titulo: T('Rendimiento'), tip: T('Ganancia / invertido. Con 100 % recuperas el doble de lo invertido (por cada 1 oro, 2 oro).'), valor: (f) => f.rendimiento },
];

const NOMBRE_ORIGEN: Record<OrigenCoste, string> = { comprado: T('Comprado'), fabricado: T('Fabricado'), botin: T('Botín'), desconocido: T('Desconocido') };
const NOMBRE_PRECIO: Record<OrigenPrecioMat, string> = { compra: T('tu compra'), mercado: T('mercado ahora'), vendedor: T('vendedor') };

function Ganancia({ v }: { v: number | null }) {
  if (v === null) return <span className="muted">-</span>;
  return <span className={v >= 0 ? 'pos' : 'neg'}><Precio v={v} /></span>;
}

function Rendimiento({ f }: { f: FilaGanancia }) {
  if (f.invertido === null) return <span className="muted">-</span>;
  if (f.rendimiento === null) return <span className="muted" title={tr('Botín: no tiene inversión, todo lo cobrado es ganancia.')}>{tr('∞ (sin coste)')}</span>;
  return <span className={f.rendimiento >= 0 ? 'pos' : 'neg'} title={tr('Por cada 1 oro invertido recuperas {x} oro', { x: num(1 + f.rendimiento, 2) })}>{pct(f.rendimiento)}</span>;
}

const CLAVE_OCULTOS = 'fyt.ganancia.ocultos';
function leerOcultos(): Set<string> {
  try { const v = JSON.parse(localStorage.getItem(CLAVE_OCULTOS) ?? '[]'); return new Set(Array.isArray(v) ? v.filter((x) => typeof x === 'string') : []); }
  catch { return new Set(); }
}
function guardarOcultos(s: Set<string>) {
  try { localStorage.setItem(CLAVE_OCULTOS, JSON.stringify([...s])); } catch { /* sin almacenamiento: solo dura esta visita */ }
}

export default function TablaGanancia({ buzon, datos, ahora, periodo, pj, buscar = '' }: { buzon: Buzon[]; datos: Datos | null; ahora: number; periodo: Periodo; pj: string | null; buscar?: string }) {
  const movil = useEsMovil();
  const orden = useEstadoOrden(COLS.map((c) => ({ k: c.k, desc: c.k === 'objeto' ? false : undefined })), 'rend');

  const porProducto = useMemo(() => {
    const m = new Map<number, RecetaCoste[]>();
    for (const prof of Object.values(RECETAS_PROFESION)) for (const r of prof.recetas as Receta[]) {
      const a = m.get(r.producto);
      const rc = { cantidad: r.cantidad, mats: r.mats, transmutacion: r.transmutacion };
      if (a) a.push(rc); else m.set(r.producto, [rc]);
    }
    return m;
  }, []);

  const res = useMemo(() => {
    const vendedor = datos ? { ...vendedorTodas(), ...vendedorConfirmado(datos.vendedorItems.values()) } : vendedorTodas();
    return gananciaPorObjeto({
      buzon, ahoraMs: ahora, periodo, pj,
      recetas: (id) => porProducto.get(id) ?? [],
      apilable: (id) => datos?.objetos.get(id)?.apilable ?? null,
      precioActual: (id) => {
        const c = datos ? costeMaterial(id, 1, null, datos, vendedor) : null;
        return c ? { precio: c.coste, origen: c.origen === 'vendedor' ? 'vendedor' : 'mercado' } : null;
      },
    });
  }, [buzon, ahora, periodo, pj, datos, porProducto]);

  const nombreDe = (f: FilaGanancia) => (f.item !== null ? nombreObjeto(f.item, datos?.objetos.get(f.item)) : f.nombre);
  // Objetos ocultos: se recuerdan en este navegador (preferencia de vista, no datos)
  const [ocultos, setOcultos] = useState<Set<string>>(leerOcultos);
  const [verOcultos, setVerOcultos] = useState(false);
  const alternarOculto = (k: string) => setOcultos((o) => {
    const n = new Set(o);
    if (n.has(k)) n.delete(k); else n.add(k);
    guardarOcultos(n);
    return n;
  });
  const nOcultos = useMemo(() => res.filas.filter((f) => ocultos.has(f.clave)).length, [res, ocultos]);
  // Con búsqueda, la tabla y los totales son solo de los objetos que encajan; los ocultos no cuentan nunca en el total
  const vistas = useMemo(() => res.filas.filter((f) => coincideObjeto(buscar, f.item, f.nombre, datos) && (verOcultos || !ocultos.has(f.clave))),
    [res, buscar, datos, ocultos, verOcultos]);
  const total = useMemo(() => {
    const t = { invertido: 0, ganancia: 0, rendimiento: null as number | null, excluidas: 0 };
    for (const f of vistas) {
      if (ocultos.has(f.clave)) continue;
      if (f.invertido === null || f.ganancia === null || f.cantidadDudosa) { t.excluidas++; continue; }
      t.invertido += f.invertido; t.ganancia += f.ganancia;
    }
    t.rendimiento = t.invertido > 0 ? t.ganancia / t.invertido : null;
    return t;
  }, [vistas, ocultos]);
  const filas = useMemo(() => {
    const c = COLS.find((x) => x.k === orden.k) ?? COLS[COLS.length - 1];
    if (c.k !== 'rend') return ordenarPor(vistas, (f) => c.valor(f, nombreDe(f)), orden.desc);
    // rendimiento: primero los finitos, luego los sin coste (botín, entre sí por ganancia) y al final los desconocidos
    const g = (n: number) => vistas.filter((f) => grupoGanancia(f) === n);
    return [...ordenarPor(g(0), (f) => f.rendimiento, orden.desc), ...ordenarPor(g(1), (f) => f.ganancia, orden.desc), ...g(2)];
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [vistas, orden.k, orden.desc, datos]);

  const aviso = (f: FilaGanancia) => f.cantidadDudosa
    ? <span className="ambar" role="img" aria-label={tr('Aviso')} title={tr('Revísalo con ojo: solo hay ventas antiguas de este objeto y se guardaron como 1 unidad aunque fueran más (antes del addon 0.10.22). Las cifras salen de esos datos y no cuentan en el total; se arreglará en cuanto vuelvas a vender.')}>⚠ </span>
    : null;
  const objeto = (f: FilaGanancia) => <>{aviso(f)}{f.item !== null
    ? <a href={`#objeto/${f.item}`} className="enlace-objeto"><NombreObjeto id={f.item} objeto={datos?.objetos.get(f.item)} /></a>
    : <span>{f.nombre}</span>}</>;
  const casillaOcultar = (f: FilaGanancia) => (
    <label className="ocultar-fila" title={tr('Ocultar este objeto de la lista y del total')}>
      <input type="checkbox" checked={ocultos.has(f.clave)} onChange={() => alternarOculto(f.clave)} /> {tr('Ocultar')}
    </label>
  );

  const explicacion = (f: FilaGanancia): string => {
    switch (f.origen) {
      case 'comprado': return tr('Lo compraste: precio medio ponderado de todas tus compras de este objeto (todo el historial).');
      case 'botin': return tr('Ni lo compraste ni hay receta: se supone conseguido gratis (botín o recolecta), coste 0.');
      case 'fabricado':
      case 'desconocido': {
        const mats = (f.materiales ?? []).map((m) => `${m.n} × ${nombreObjeto(m.id, datos?.objetos.get(m.id))}: ${m.precio === null ? tr('sin precio') : `${precioTexto(m.precio)} (${tr(NOMBRE_PRECIO[m.origen!])})`}`).join('\n');
        const cab = f.origen === 'fabricado'
          ? tr('Fabricado: materiales de la receta (da {n} por fabricación) entre las unidades que salen.', { n: num(f.cantidadReceta ?? 1, 2) })
          : tr('Se puede fabricar, pero a algún material no se le conoce precio: no se puede estimar el coste.');
        return `${cab}\n${mats}`;
      }
    }
  };
  const vendidas = (f: FilaGanancia) => f.cantidadDudosa
    ? <span className="ambar" title={tr('Algunas ventas se guardaron como 1 unidad aunque fueran más: hasta el addon 0.10.22 el correo de venta no traía la cantidad. Las unidades, la inversión y la ganancia de este objeto no son fiables y no cuentan en el total; las ventas nuevas ya llegan bien.')}>{num(f.unidades)}?</span>
    : f.ventasDudosas > 0
      ? <span title={tr('Sin contar {n} ventas antiguas guardadas como 1 unidad ({oro}): hasta el addon 0.10.22 el correo de venta no traía la cantidad.', { n: f.ventasDudosas, oro: precioTexto(f.ingresadoDudoso) })}>{num(f.unidades)}*</span>
      : num(f.unidades);
  const etiquetaOrigen = (f: FilaGanancia) => <span className="muted" title={explicacion(f)}>{tr(NOMBRE_ORIGEN[f.origen])}</span>;

  return (
    <div className="ganancia-objeto">
      <h3>{tr('Ganancia por objeto')}</h3>
      <p className="muted nota-balance">
        {tr('Cada objeto vendido en subasta en el periodo (lo vendido al vendedor no sale aquí), con lo que te costó. El coste por unidad sale de, por este orden: tus compras del objeto (precio medio de todo tu historial); si no lo compraste y se fabrica, el coste de los materiales (a tu precio de compra o, si no, al más barato del mercado o del vendedor ahora) entre las unidades que da la receta; si no, botín, con coste 0. Se suman los depósitos perdidos del objeto. Rendimiento = ganancia / invertido: con 100 % recuperas el doble. Los objetos de botín no tienen inversión (∞): van después de los demás.')}
      </p>
      {vistas.length === 0 ? <p className="muted">{buscar.trim() ? tr('No has vendido ningún objeto con ese nombre en este periodo (aquí solo salen los vendidos).') : tr('No hay ventas en este periodo.')}</p> : (
        <>
          <p>
            {tr('Invertido:')} <b><Precio v={total.invertido} /></b>
            {' · '}{tr('Ganancia:')} <b><Ganancia v={total.ganancia} /></b>
            {' · '}{tr('Rendimiento total:')} <b>{total.rendimiento === null ? '-' : pct(total.rendimiento)}</b>
            {total.excluidas > 0 && <span className="muted"> {tr('({n} objetos sin coste o cantidad fiable no cuentan)', { n: total.excluidas })}</span>}
          </p>
          {nOcultos > 0 && (
            <label className="ver-ocultos">
              <input type="checkbox" checked={verOcultos} onChange={(e) => setVerOcultos(e.target.checked)} /> {tr('Mostrar ocultos ({n})', { n: nOcultos })}
            </label>
          )}
          {movil ? (
            <div>
              <SelectorOrden opciones={COLS} k={orden.k} desc={orden.desc} onCambio={orden.elegir} onDir={orden.alternar} />
              {filas.map((f) => (
                <TarjetaMovil key={f.clave}
                  titulo={objeto(f)}
                  cifras={[
                    { etiqueta: tr('Rendimiento'), valor: <Rendimiento f={f} /> },
                    { etiqueta: tr('Ganancia'), valor: <Ganancia v={f.ganancia} /> },
                    { etiqueta: tr('Invertido'), valor: f.invertido === null ? '-' : <Precio v={f.invertido} /> },
                  ]}
                  detalle={<DetalleMovil filas={[
                    { etiqueta: tr('Vendidas'), valor: vendidas(f) },
                    { etiqueta: tr('Ingresado'), valor: <Precio v={f.ingresado} /> },
                    { etiqueta: tr('Coste/ud'), valor: f.costeUnidad === null ? '-' : <Precio v={f.costeUnidad} /> },
                    { etiqueta: tr('Ganancia/ud'), valor: <Ganancia v={f.gananciaUnidad} /> },
                    { etiqueta: tr('Origen del coste'), valor: etiquetaOrigen(f) },
                  ]} />}
                  acciones={casillaOcultar(f)}
                />
              ))}
            </div>
          ) : (
            <div className="tabla-caja">
              <table className="sinclic">
                <thead>
                  <tr>
                    {COLS.map((c) => (
                      <ThOrden key={c.k} o={orden} k={c.k} title={c.tip ? tr(c.tip) : undefined} className={c.izq ? 'izq' : ''}>{tr(c.titulo)}</ThOrden>
                    ))}
                    <th title={tr('De dónde sale el coste; pasa el ratón para ver el detalle')}>{tr('Origen')}</th>
                    <th />
                  </tr>
                </thead>
                <tbody>
                  {filas.map((f) => (
                    <tr key={f.clave} className={ocultos.has(f.clave) ? 'fila-oculta' : undefined}>
                      <td className="izq">{objeto(f)}</td>
                      <td>{vendidas(f)}</td>
                      <td><Precio v={f.ingresado} /></td>
                      <td>{f.costeUnidad === null ? <span className="muted">-</span> : <Precio v={f.costeUnidad} />}</td>
                      <td>{f.invertido === null ? <span className="muted">-</span> : <Precio v={f.invertido} />}</td>
                      <td><Ganancia v={f.ganancia} /></td>
                      <td><Ganancia v={f.gananciaUnidad} /></td>
                      <td><Rendimiento f={f} /></td>
                      <td>{etiquetaOrigen(f)}</td>
                      <td>{casillaOcultar(f)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </>
      )}
    </div>
  );
}
