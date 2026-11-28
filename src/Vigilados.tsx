import { useState } from 'react';
import { estadoVigilado } from './calculos';
import { useDatosCtx, useSesion } from './contexto';
import { supabase } from './datos';
import FormVigilar from './FormVigilar';
import { NombreObjeto, Precio, PrecioMin, nombreObjeto } from './formato';
import { CASAS, type Vigilado } from './tipos';

export default function Vigilados() {
  const { datos } = useDatosCtx();
  const { vigilados, recargarVigilados } = useSesion();
  const [editando, setEditando] = useState<Vigilado | null>(null);
  const [error, setError] = useState<string | null>(null);

  const quitar = async (item: number) => {
    const r = await supabase.from('vigilado').delete().eq('item', item);
    if (r.error) setError(r.error.message); else recargarVigilados();
  };
  const filas = vigilados
    .map((v) => estadoVigilado(v, datos.porCasa))
    .sort((a, b) => Number(b.salta) - Number(a.salta) || nombreObjeto(a.v.item, datos.objetos.get(a.v.item)).localeCompare(nombreObjeto(b.v.item, datos.objetos.get(b.v.item)), 'es'));

  return (
    <section>
      <h2>Vigilados</h2>
      <div className="nota">Marca objetos con la estrella de su ficha. Si pones un precio, salta una alerta (campana de arriba) cuando el precio mínimo lo cruza. Sin precio, el objeto es solo un favorito.</div>
      {error && <div className="error" role="alert">{error}</div>}
      <div className="tabla-caja">
        <table className="sinclic">
          <thead>
            <tr>
              <th className="izq">Objeto</th>
              <th>{CASAS[113].nombre}</th>
              <th>{CASAS[116].nombre}</th>
              <th className="izq">Objetivo</th>
              <th className="izq">Estado</th>
              <th className="izq">Nota</th>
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
                  {v.precio === null ? <span className="muted">Favorito</span> : (
                    <>{v.sentido === 'baja' ? 'Baje de' : 'Suba de'} <Precio v={v.precio} /> <span className="muted">({v.casa ? CASAS[v.casa].nombre : 'cualquiera'})</span></>
                  )}
                </td>
                <td className="izq">{v.precio === null ? <span className="muted">-</span> : salta ? <b className="ambar">Salta</b> : <span className="muted">No salta</span>}</td>
                <td className="izq muted">{v.nota ?? ''}</td>
                <td><span className="acciones">
                  <button onClick={() => setEditando(v)}>Editar</button>
                  <button className="peligro" onClick={() => void quitar(v.item)}>Quitar</button>
                </span></td>
              </tr>
            ))}
            {filas.length === 0 && <tr><td colSpan={7} className="izq muted">No vigilas ningún objeto todavía. Abre la ficha de un objeto y pulsa la estrella.</td></tr>}
          </tbody>
        </table>
      </div>
      {editando && <FormVigilar datos={datos} item={editando.item} existente={editando} onCerrar={() => setEditando(null)} />}
    </section>
  );
}
