import { useEffect, useMemo, useState } from 'react';
import { costeFabricarObjeto, type ContextoCadena } from './cadena';
import { avisosCompetencia, textoConsejo, type AvisoCompetencia } from './competencia';
import type { Datos } from './datos';
import { vendedorConfirmado } from './fabricar';
import { NombreObjeto, Precio } from './formato';
import { cargarRecetas, recetasQueProducen, vendedorTodas } from './recetasTodas';
import { CASAS, type Orden } from './tipos';
import { tr, trx } from './i18n';

/** Avisos de competencia de las órdenes activas. Carga las recetas (un fichero pequeño) para conocer el coste de fabricación. */
export function useAvisosCompetencia(ordenes: Orden[] | null, datos: Datos | null, ahora: number): AvisoCompetencia[] {
  const [listo, setListo] = useState(false);
  useEffect(() => {
    let vivo = true;
    cargarRecetas().then(() => vivo && setListo(true)).catch(() => { /* sin recetas: se avisa sin coste */ });
    return () => { vivo = false; };
  }, []);
  return useMemo(() => {
    if (!ordenes || !datos) return [];
    let coste: ((item: number) => number | null) | undefined;
    if (listo) {
      const ctx: ContextoCadena = {
        mercado: datos,
        vendedor: { ...vendedorTodas(), ...vendedorConfirmado(datos.vendedorItems.values()) },
        producen: recetasQueProducen,
      };
      coste = (item) => costeFabricarObjeto(item, ctx);
    }
    return avisosCompetencia(ordenes, datos.porCasa, ahora, coste);
  }, [ordenes, datos, ahora, listo]);
}

/** Frase del aviso. `conNombre`: pone el objeto como enlace (para Inicio). */
export function TextoAviso({ a, datos, conNombre }: { a: AvisoCompetencia; datos: Datos | null; conNombre?: boolean }) {
  const o = a.orden;
  const obj = conNombre
    ? <a href={`#objeto/${o.item}`} className="enlace-objeto"><NombreObjeto id={o.item} objeto={datos?.objetos.get(o.item)} /></a>
    : null;
  if (a.tipo === 'comprable') {
    return (
      <>
        <b>{tr('Ya puedes comprarlo:')}</b> {obj}{obj && ' '}{trx('está a {precio} en {casa} (tu máximo era {max}).', { precio: <Precio v={a.minimo} />, casa: CASAS[o.casa].nombre, max: <Precio v={o.precio} /> })}
      </>
    );
  }
  const consejo = textoConsejo(a);
  return (
    <>
      <b>{tr('Te han rebajado:')}</b> {obj ? trx('hay {obj} a {precio} en {casa}, tu orden está a {orden}.', { obj, precio: <Precio v={a.minimo} />, casa: CASAS[o.casa].nombre, orden: <Precio v={o.precio} /> }) : trx('hay otro a {precio} en {casa}, tu orden está a {orden}.', { precio: <Precio v={a.minimo} />, casa: CASAS[o.casa].nombre, orden: <Precio v={o.precio} /> })}
      {consejo && <> <span className="muted">{consejo}</span></>}
    </>
  );
}

/** Aviso con botón "Cambiar precio a X": abre el formulario de edición con el precio ya puesto (con sus avisos de seguridad). */
export function AvisoOrden({ a, datos, onEditar }: { a: AvisoCompetencia; datos: Datos | null; onEditar: (o: Orden) => void }) {
  return (
    <div className={`aviso-competencia ${a.tipo}`} role="status">
      <span><TextoAviso a={a} datos={datos} /></span>
      {a.tipo === 'rebajado' && a.sugerido !== null && (
        <button onClick={() => onEditar({ ...(a.orden as Orden), precio: a.sugerido! })}>{trx('Cambiar precio a {precio}', { precio: <Precio v={a.sugerido} /> })}</button>
      )}
    </div>
  );
}
