import { useMemo, type ReactNode } from 'react';
import { normalizar } from './calculos';
import { Precio, NombreObjeto, nombreObjeto, ventasTxt } from './formato';
import type { Receta, ResultadoReceta } from './fabricar';
import { T, tr, trx } from './i18n';
import { DetalleMovil, TarjetaMovil, ThOrden, useEsMovil, useOrden } from './movil';
import type { Objeto } from './tipos';

/** Por debajo de esta diferencia relativa entre las dos mejores se dice que están empatadas. */
const EMPATE = 0.03;

interface FilaTransm {
  receta: Receta;
  /** por cooldown (una fabricación); null = falta precio de algún material o del producto */
  coste: number | null;
  neta: number | null;
  benef: number | null;
  ventasDia: number | null;
  sabe: boolean;
  /** lo que cuesta aprenderla (objeto receta), si se sabe y la hay */
  precioReceta: number | null;
}

const tip = {
  coste: T('Lo que cuestan los materiales de una transmutación (con el correo si hay que traerlos de la otra casa).'),
  neta: T('Lo que te queda al vender lo que sale de una transmutación: precio prudente menos la comisión de la casa (la que más deja).'),
  benef: T('Venta neta menos coste de una transmutación. Todas comparten tiempo de reutilización: solo puedes hacer una cada día.'),
  ventas: T('Unidades del producto que se venden de media cada día.'),
};

/** Una fila por transmutación, con los números de `calcularRecetas` (misma casa, mismo precio prudente, mismo coste de materiales que el resto de Fabricar). */
function filasTransmutaciones(resultados: ResultadoReceta[], tengo: (r: Receta) => boolean, precioReceta: (r: Receta) => number | null): FilaTransm[] {
  const out: FilaTransm[] = [];
  for (const res of resultados) {
    const r = res.receta;
    if (!r.transmutacion) continue;
    // La casa de venta que más deja por cooldown.
    let mejor = null as (typeof res.opciones)[number] | null;
    for (const o of res.opciones) if (!mejor || o.beneficioUnidad > mejor.beneficioUnidad) mejor = o;
    const sabe = tengo(r);
    out.push({
      receta: r,
      coste: mejor ? mejor.costeUnidad * r.cantidad : null,
      neta: mejor ? mejor.ventaNeta * r.cantidad : null,
      benef: mejor ? mejor.beneficioUnidad * r.cantidad : null,
      ventasDia: mejor ? mejor.ventasDia : null,
      sabe,
      precioReceta: sabe ? null : precioReceta(r),
    });
  }
  return out;
}

function Aviso({ filas, objetos }: { filas: FilaTransm[]; objetos: Map<number, Objeto> }) {
  const con = filas.filter((f) => f.benef !== null).sort((a, b) => b.benef! - a.benef!);
  if (con.length === 0) return null;
  const nom = (f: FilaTransm) => <b>{nombreObjeto(f.receta.producto, objetos.get(f.receta.producto))}</b>;
  const a = con[0];
  if (a.benef! <= 0) return <p className="ambar">{tr('Ninguna transmutación deja beneficio por cooldown ahora mismo.')}</p>;
  const b = con[1];
  let frase: ReactNode;
  if (b && b.benef! > 0 && (a.benef! - b.benef!) / a.benef! < EMPATE) {
    frase = trx('{x} y {y} están empatadas (menos de un 3 % de diferencia): unos +{n} por cooldown.', { x: nom(a), y: nom(b), n: <Precio v={Math.round(a.benef!)} /> });
  } else if (a.sabe) {
    frase = trx('Hoy conviene {x}: +{n} por cooldown.', { x: nom(a), n: <Precio v={Math.round(a.benef!)} /> });
  } else {
    const k = con.find((f) => f.sabe);
    const dif = a.benef! - (k && k.benef! > 0 ? k.benef! : 0);
    const base = k
      ? trx('{x} deja {n} más por cooldown que {y} (la mejor que sabes).', { x: nom(a), n: <Precio v={Math.round(a.benef! - k.benef!)} />, y: nom(k) })
      : trx('{x} deja +{n} por cooldown y no sabes ninguna transmutación con precio.', { x: nom(a), n: <Precio v={Math.round(a.benef!)} /> });
    const cooldowns = a.precioReceta !== null && dif > 0 ? Math.ceil(a.precioReceta / dif) : null;
    frase = (
      <>
        {base}
        {cooldowns !== null && <>{' '}{trx(cooldowns === 1 ? 'La receta cuesta {p}: se amortiza en {k} cooldown.' : 'La receta cuesta {p}: se amortiza en {k} cooldowns.', { p: <Precio v={a.precioReceta} />, k: cooldowns })}</>}
      </>
    );
  }
  return <p><b className="verde">{frase}</b></p>;
}

/** Tarjeta fija de Alquimia: compara el beneficio por cooldown de las transmutaciones (todas comparten cooldown). */
export default function Transmutaciones({ resultados, tengo, precioReceta, objetos }: {
  resultados: ResultadoReceta[];
  tengo: (r: Receta) => boolean;
  precioReceta: (r: Receta) => number | null;
  objetos: Map<number, Objeto>;
}) {
  const movil = useEsMovil();
  const filasBase = useMemo(() => filasTransmutaciones(resultados, tengo, precioReceta), [resultados, tengo, precioReceta]);
  const { ordenados: filas, selector, orden } = useOrden(filasBase, [
    { k: 'benef', titulo: T('Beneficio por cooldown'), valor: (f: FilaTransm) => f.benef },
    { k: 'objeto', titulo: T('Producto'), valor: (f: FilaTransm) => normalizar(nombreObjeto(f.receta.producto, objetos.get(f.receta.producto))), desc: false },
    { k: 'coste', titulo: T('Coste'), valor: (f: FilaTransm) => f.coste, desc: false },
    { k: 'neta', titulo: T('Venta neta'), valor: (f: FilaTransm) => f.neta },
    { k: 'ventas', titulo: T('Ventas/día'), valor: (f: FilaTransm) => f.ventasDia },
    { k: 'sabe', titulo: T('La sabes'), valor: (f: FilaTransm) => (f.sabe ? 1 : 0) },
  ], 'benef');

  const enlace = (f: FilaTransm) => (
    <a href={`#objeto/${f.receta.producto}`} className="enlace-objeto"><NombreObjeto id={f.receta.producto} objeto={objetos.get(f.receta.producto)} /></a>
  );
  const sinPrecio = <span className="muted">{tr('sin precio')}</span>;
  const precio = (v: number | null) => (v === null ? sinPrecio : <Precio v={Math.round(v)} />);
  const recetaPrecio = (f: FilaTransm) => (!f.sabe && f.precioReceta !== null ? <> <span className="muted">· {tr('receta')} </span><Precio v={f.precioReceta} /></> : null);

  if (filasBase.length === 0) return null;
  return (
    <div className="tarjeta transmutaciones">
      <h3>{tr('Transmutaciones (cooldown diario)')}</h3>
      <p className="muted">{tr('Todas las transmutaciones comparten tiempo de reutilización: solo puedes hacer una al día. Aquí se comparan por lo que dejan por cooldown, con los mismos precios y la misma casa de venta que el resto de la pantalla.')}</p>
      <Aviso filas={filasBase} objetos={objetos} />
      {movil && selector}
      {movil ? (
        <div>
          {filas.map((f) => (
            <TarjetaMovil key={f.receta.hechizo}
              titulo={<>{enlace(f)}{f.sabe ? <span className="muted"> · {tr('la sabes')}</span> : <span className="muted"> · {tr('no la sabes')}</span>}{recetaPrecio(f)}</>}
              cifras={[
                { etiqueta: tr('Beneficio/cooldown'), valor: precio(f.benef) },
                { etiqueta: tr('Coste'), valor: precio(f.coste) },
                { etiqueta: tr('Venta neta'), valor: precio(f.neta) },
              ]}
              detalle={<DetalleMovil filas={[
                { etiqueta: tr('Ventas/día'), valor: f.ventasDia === null ? '-' : ventasTxt(f.ventasDia) },
                { etiqueta: tr('La sabes'), valor: f.sabe ? tr('Sí') : tr('No') },
              ]} />}
            />
          ))}
        </div>
      ) : (
        <div className="tabla-caja">
          <table>
            <thead>
              <tr>
                <ThOrden o={orden} k="objeto" className="izq">{tr('Producto')}</ThOrden>
                <ThOrden o={orden} k="coste" title={tr(tip.coste)}>{tr('Coste')}</ThOrden>
                <ThOrden o={orden} k="neta" title={tr(tip.neta)}>{tr('Venta neta')}</ThOrden>
                <ThOrden o={orden} k="benef" title={tr(tip.benef)}>{tr('Beneficio/cooldown')}</ThOrden>
                <ThOrden o={orden} k="ventas" title={tr(tip.ventas)}>{tr('Ventas/día')}</ThOrden>
                <ThOrden o={orden} k="sabe" className="izq">{tr('La sabes')}</ThOrden>
              </tr>
            </thead>
            <tbody>
              {filas.map((f) => (
                <tr key={f.receta.hechizo}>
                  <td className="izq">{enlace(f)}</td>
                  <td>{precio(f.coste)}</td>
                  <td>{precio(f.neta)}</td>
                  <td>{f.benef === null ? sinPrecio : <b><Precio v={Math.round(f.benef)} /></b>}</td>
                  <td>{f.ventasDia === null ? <span className="muted">-</span> : ventasTxt(f.ventasDia)}</td>
                  <td className="izq">{f.sabe ? tr('Sí') : <>{tr('No')}{recetaPrecio(f)}</>}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
