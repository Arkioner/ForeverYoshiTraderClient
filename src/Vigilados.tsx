import { useState } from 'react';
import { estadoVigilado, type EstadoVigilado } from './calculos';
import { useDatosCtx, useSesion } from './contexto';
import { supabase } from './datos';
import FormVigilar from './FormVigilar';
import { NombreObjeto, Precio, PrecioMin, nombreObjeto } from './formato';
import { CASAS, type Vigilado } from './tipos';
import { T, comparar, tr } from './i18n';
import { DetalleMovil, TarjetaMovil, useEsMovil, useOrden } from './movil';

export default function Vigilados() {
  const { datos } = useDatosCtx();
  const { vigilados, recargarVigilados } = useSesion();
  const [editando, setEditando] = useState<Vigilado | null>(null);
  const [error, setError] = useState<string | null>(null);

  const quitar = async (item: number) => {
    const r = await supabase.from('vigilado').delete().eq('item', item);
    if (r.error) setError(r.error.message); else recargarVigilados();
  };
  const nombre = (id: number) => nombreObjeto(id, datos.objetos.get(id));
  const base = vigilados
    .map((v) => estadoVigilado(v, datos.porCasa))
    .sort((a, b) => comparar(nombre(a.v.item), nombre(b.v.item)));
  const movil = useEsMovil();
  const { ordenados: filas, selector } = useOrden(base, [
    { k: 'estado', titulo: T('Las que saltan primero'), valor: (e: EstadoVigilado) => Number(e.salta) },
    { k: 'nombre', titulo: T('Nombre'), valor: (e: EstadoVigilado) => nombre(e.v.item).toLowerCase(), desc: false },
  ], 'estado');

  return (
    <section>
      <h2>{tr('Vigilados')}</h2>
      <div className="nota">{tr('Marca objetos con la estrella (en Mercado, Oportunidades, Fabricar o su ficha; en la ficha también puedes poner una alerta). Si pones un precio, salta una alerta (campana de arriba) cuando el precio mínimo lo cruza. Sin precio, el objeto es solo un favorito.')}</div>
      {error && <div className="error" role="alert">{error}</div>}
      {movil && selector}
      {movil ? (
        <div>
          {filas.map(({ v, salta }) => (
            <TarjetaMovil key={v.item}
              titulo={<a href={`#objeto/${v.item}`} className="enlace-objeto"><NombreObjeto id={v.item} objeto={datos.objetos.get(v.item)} /></a>}
              cifras={[
                { etiqueta: CASAS[113].nombre, valor: <PrecioMin r={datos.porCasa.get(113)?.get(v.item)} /> },
                { etiqueta: CASAS[116].nombre, valor: <PrecioMin r={datos.porCasa.get(116)?.get(v.item)} /> },
                { etiqueta: tr('Estado'), valor: v.precio === null ? <span className="muted">{tr('Favorito')}</span> : salta ? <b className="ambar">{tr('Salta')}</b> : <span className="muted">{tr('No salta')}</span> },
              ]}
              acciones={<>
                <button onClick={() => setEditando(v)}>{tr('Editar')}</button>
                <button className="peligro" onClick={() => void quitar(v.item)}>{tr('Quitar')}</button>
              </>}
              detalle={<DetalleMovil filas={[
                { etiqueta: tr('Objetivo'), valor: v.precio === null ? <span className="muted">{tr('Favorito')}</span> : <>{v.sentido === 'baja' ? tr('Baje de') : tr('Suba de')} <Precio v={v.precio} /> <span className="muted">({v.casa ? CASAS[v.casa].nombre : tr('cualquiera')})</span></> },
                ...(v.nota ? [{ etiqueta: tr('Nota'), valor: v.nota }] : []),
              ]} />}
            />
          ))}
          {filas.length === 0 && <p className="muted">{tr('No vigilas ningún objeto todavía. Pulsa la estrella de un objeto en Mercado, Oportunidades o Fabricar.')}</p>}
        </div>
      ) : (
      <div className="tabla-caja">
        <table className="sinclic">
          <thead>
            <tr>
              <th className="izq">{tr('Objeto')}</th>
              <th>{CASAS[113].nombre}</th>
              <th>{CASAS[116].nombre}</th>
              <th className="izq">{tr('Objetivo')}</th>
              <th className="izq">{tr('Estado')}</th>
              <th className="izq">{tr('Nota')}</th>
              <th></th>
            </tr>
          </thead>
          <tbody>
            {filas.map(({ v, salta }) => (
              <tr key={v.item}>
                <td className="izq"><a href={`#objeto/${v.item}`} className="enlace-objeto"><NombreObjeto id={v.item} objeto={datos.objetos.get(v.item)} /></a></td>
                <td><PrecioMin r={datos.porCasa.get(113)?.get(v.item)} /></td>
                <td><PrecioMin r={datos.porCasa.get(116)?.get(v.item)} /></td>
                <td className="izq">
                  {v.precio === null ? <span className="muted">{tr('Favorito')}</span> : (
                    <>{v.sentido === 'baja' ? tr('Baje de') : tr('Suba de')} <Precio v={v.precio} /> <span className="muted">({v.casa ? CASAS[v.casa].nombre : tr('cualquiera')})</span></>
                  )}
                </td>
                <td className="izq">{v.precio === null ? <span className="muted">-</span> : salta ? <b className="ambar">{tr('Salta')}</b> : <span className="muted">{tr('No salta')}</span>}</td>
                <td className="izq muted">{v.nota ?? ''}</td>
                <td><span className="acciones">
                  <button onClick={() => setEditando(v)}>{tr('Editar')}</button>
                  <button className="peligro" onClick={() => void quitar(v.item)}>{tr('Quitar')}</button>
                </span></td>
              </tr>
            ))}
            {filas.length === 0 && <tr><td colSpan={7} className="izq muted">{tr('No vigilas ningún objeto todavía. Abre la ficha de un objeto y pulsa la estrella.')}</td></tr>}
          </tbody>
        </table>
      </div>
      )}
      {editando && <FormVigilar datos={datos} item={editando.item} existente={editando} onCerrar={() => setEditando(null)} />}
    </section>
  );
}
