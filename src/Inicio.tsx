import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { TextoAviso, useAvisosCompetencia } from './AvisosCompetencia';
import { alertasQueSaltan, arbitrajesEntreCasas, claseEdad, estadoDatos, filtrarArbitrajes, resumenOrdenes, ventasAlVendedor } from './calculos';
import { useDatosCtx, useSesion } from './contexto';
import { supabase } from './datos';
import { RECETAS_ALQUIMIA, calcularRecetas, planificar, seleccionarCandidatas, vendedorConfirmado, type FilaPlan } from './fabricar';
import { leerPrefsFabricar } from './almacen';
import { Precio, duracion, nombreObjeto, num, pct } from './formato';
import { calcularResultados } from './resultados';
import { CASAS, type Movimiento, type Orden } from './tipos';

function Tarjeta({ titulo, enlace, textoEnlace, children }: { titulo: string; enlace: string; textoEnlace: string; children: ReactNode }) {
  return (
    <div className="tarjeta inicio-tarjeta">
      <h3>{titulo}</h3>
      <div className="inicio-cuerpo">{children}</div>
      <p className="inicio-pie"><a href={enlace}>{textoEnlace}</a></p>
    </div>
  );
}

const formulaCorta = (f: FilaPlan, nombre: (id: number) => string) =>
  `${f.opcion.mats.map((m) => `${m.n} × ${nombre(m.id)}`).join(' + ')} → ${f.receta.cantidad} × ${nombre(f.receta.producto)}`;

export default function Inicio() {
  const { datos, ahora } = useDatosCtx();
  const { vigilados, sesion } = useSesion();
  const [ordenes, setOrdenes] = useState<Orden[] | null>(null);
  const [movs, setMovs] = useState<Movimiento[] | null>(null);
  const uid = sesion?.user.id;

  // Las órdenes y los movimientos no están en el estado global: se leen una vez al abrir Inicio (mismas consultas que sus pantallas).
  useEffect(() => {
    if (!uid) return;
    let vivo = true;
    void supabase.from('orden').select('*').then((r) => { if (vivo) setOrdenes(r.error ? [] : ((r.data ?? []) as Orden[])); });
    void supabase.from('movimiento').select('*').order('t', { ascending: false }).limit(5000)
      .then((r) => { if (vivo) setMovs(r.error ? [] : ((r.data ?? []) as Movimiento[])); });
    return () => { vivo = false; };
  }, [uid]);

  const nombre = (id: number) => nombreObjeto(id, datos.objetos.get(id));
  const { fotos, historicoH } = estadoDatos(datos.estado, ahora);

  const plan = useMemo(() => {
    const prefs = leerPrefsFabricar();
    const resultados = calcularRecetas(datos, ahora, vendedorConfirmado(datos.vendedorItems.values()));
    const tengo = (r: { hechizo: number; objetoReceta: number | false }) => prefs.tengoOvr[r.hechizo] ?? r.objetoReceta === false;
    const cand = seleccionarCandidatas(resultados, prefs.nivel, tengo, true, 15);
    const pres = prefs.presupuesto.trim() !== '' && Number(prefs.presupuesto) > 0 ? Math.round(Number(prefs.presupuesto) * 10000) : Infinity;
    return planificar(cand, pres);
  }, [datos, ahora]);

  const todasArb = useMemo(() => arbitrajesEntreCasas(datos.porCasa, datos.objetos), [datos]);
  const arbs = useMemo(() => filtrarArbitrajes(todasArb).slice(0, 3), [todasArb]);
  const alVendedor = useMemo(() => ventasAlVendedor(datos.resumen, datos.objetos, 10 * 100).slice(0, 3), [datos]);
  const saltan = alertasQueSaltan(vigilados, datos.porCasa);
  const ord = useMemo(() => (ordenes ? resumenOrdenes(ordenes, datos.porCasa, ahora) : null), [ordenes, datos, ahora]);
  const avisos = useAvisosCompetencia(ordenes, datos, ahora);
  const res = useMemo(
    () => (movs ? calcularResultados(movs, RECETAS_ALQUIMIA.recetas, vendedorConfirmado(datos.vendedorItems.values()), ahora) : null),
    [movs, datos, ahora],
  );

  return (
    <section>
      <h2>Inicio</h2>
      <div className="inicio">
        <Tarjeta titulo="Estado de los datos" enlace="#guia" textoEnlace="Cómo leer los datos (Guía)">
          {fotos.length === 0 ? <p className="muted">Todavía no hay datos de las casas de subastas.</p> : (
            <ul className="lista-simple">
              {fotos.map((f) => (
                <li key={f.id}><span className={`punto ${claseEdad(f.ms)}`} /> {CASAS[f.id].nombre}: última foto hace {duracion(f.ms)}</li>
              ))}
            </ul>
          )}
          {historicoH !== null && <p className="muted">Histórico: {Math.round(historicoH)} h</p>}
          {historicoH !== null && historicoH < 72 && <p className="ambar">Hay pocos datos todavía: las cifras por día pueden variar mucho.</p>}
        </Tarjeta>

        <Tarjeta titulo="Mejor poción hoy" enlace="#fabricar" textoEnlace="Ver plan completo">
          {plan.filas.length === 0 ? (
            <p className="muted">Ahora mismo ninguna receta sale rentable con tu nivel y presupuesto. Ajusta el nivel en Fabricar.</p>
          ) : (
            <ol className="lista-simple">
              {plan.filas.slice(0, 3).map((f) => (
                <li key={f.receta.hechizo}>
                  <b><a href={`#objeto/${f.receta.producto}`} className="enlace-objeto">{nombre(f.receta.producto)}</a></b>
                  <div className="muted">{formulaCorta(f, nombre)}</div>
                  <div>Fabricar <b>{num(f.unidades)}</b> en {CASAS[f.opcion.casa].nombre} · ganas <Precio v={Math.round(f.opcion.beneficioUnidad * f.unidades)} /></div>
                </li>
              ))}
            </ol>
          )}
        </Tarjeta>

        <Tarjeta titulo="Mejores oportunidades" enlace="#oportunidades" textoEnlace="Ver oportunidades">
          <h4>Entre casas</h4>
          {arbs.length === 0 ? <p className="muted">Ninguna con los filtros por defecto.</p> : (
            <ul className="lista-simple">
              {arbs.map((x) => (
                <li key={`${x.item}-${x.origen.casa}`}>
                  <a href={`#objeto/${x.item}`} className="enlace-objeto">{nombre(x.item)}</a>
                  <div className="muted">{CASAS[x.origen.casa].nombre} → {CASAS[x.destino.casa].nombre} · margen {pct(x.margen)} · {num(x.unidades)} u</div>
                  <div>Beneficio <Precio v={Math.round(x.beneficio)} /></div>
                </li>
              ))}
            </ul>
          )}
          <h4>Vender al vendedor</h4>
          {alVendedor.length === 0 ? <p className="muted">Ninguna ahora mismo.</p> : (
            <ul className="lista-simple">
              {alVendedor.map((x) => (
                <li key={`${x.r.casa}-${x.r.item}`}>
                  <a href={`#objeto/${x.r.item}`} className="enlace-objeto">{nombre(x.r.item)}</a>
                  <div className="muted">{CASAS[x.r.casa].nombre} · {num(x.unidades)} u × <Precio v={x.beneficioUnidad} /></div>
                  <div>Beneficio <Precio v={Math.round(x.beneficioTotal)} /></div>
                </li>
              ))}
            </ul>
          )}
        </Tarjeta>

        {avisos.length > 0 && (
          <Tarjeta titulo="Atención" enlace="#ordenes" textoEnlace="Ver órdenes">
            <ul className="lista-simple">
              {avisos.slice(0, 5).map((a) => (
                <li key={a.orden.id}><TextoAviso a={a} datos={datos} conNombre /></li>
              ))}
              {avisos.length > 5 && <li className="muted">y {avisos.length - 5} más</li>}
            </ul>
          </Tarjeta>
        )}

        <Tarjeta titulo="Tus órdenes" enlace="#ordenes" textoEnlace="Ver órdenes">
          {!ord ? <p className="muted">Cargando...</p> : ord.activas === 0 ? (
            <p className="muted">Aún no tienes órdenes. Crea una desde Fabricar u Oportunidades.</p>
          ) : (
            <dl className="metricas">
              <dt>Activas</dt><dd>{num(ord.activas)}</dd>
              <dt>Oro comprometido</dt><dd><Precio v={ord.comprometido} /></dd>
              <dt title="Compras cuyo precio actual está por encima de tu límite.">No se pueden cumplir ahora</dt><dd className={ord.imposibles ? 'ambar' : ''}>{num(ord.imposibles)}</dd>
              <dt>Caducan en menos de 6 h</dt><dd className={ord.caducanPronto ? 'ambar' : ''}>{num(ord.caducanPronto)}</dd>
            </dl>
          )}
        </Tarjeta>

        <Tarjeta titulo="Alertas" enlace="#vigilados" textoEnlace="Ver vigilados">
          {saltan.length === 0 ? (
            <p className="muted">{vigilados.some((v) => v.precio !== null) ? 'Ninguna alerta salta ahora.' : 'No tienes alertas. Pon una en un objeto vigilado: abre su ficha y pulsa la estrella.'}</p>
          ) : (
            <ul className="lista-simple">
              {saltan.slice(0, 5).map((e) => (
                <li key={e.v.item}>
                  <a href={`#objeto/${e.v.item}`} className="enlace-objeto">{nombre(e.v.item)}</a>
                  <div className="muted">{e.casa ? CASAS[e.casa].nombre : '-'} · ahora <Precio v={e.actual} /> · objetivo {e.v.sentido === 'baja' ? 'bajar de' : 'subir de'} <Precio v={e.v.precio} /></div>
                </li>
              ))}
              {saltan.length > 5 && <li className="muted">y {saltan.length - 5} más</li>}
            </ul>
          )}
        </Tarjeta>

        <Tarjeta titulo="Tus resultados" enlace="#resultados" textoEnlace="Ver resultados">
          {!res ? <p className="muted">Cargando...</p> : movs && movs.length === 0 ? (
            <p className="muted">Aún no has apuntado compras ni ventas. Márcalas como hechas en Órdenes para ver aquí lo que ganas.</p>
          ) : (
            <dl className="metricas">
              <dt>Oro ganado hoy</dt><dd><Precio v={Math.round(res.hoy)} /></dd>
              <dt>Últimos 7 días</dt><dd><Precio v={Math.round(res.dias7)} /></dd>
            </dl>
          )}
        </Tarjeta>
      </div>
    </section>
  );
}
