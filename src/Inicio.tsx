import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { TextoAviso, useAvisosCompetencia } from './AvisosCompetencia';
import { alertasQueSaltan, arbitrajesEntreCasas, claseEdad, estadoDatos, filtrarArbitrajes, resumenOrdenes, ventasAlVendedor } from './calculos';
import { useDatosCtx, useSesion } from './contexto';
import { cargarHabilidad, cargarRecetasSabidas, supabase, type Habilidad, type RecetaSabida } from './datos';
import { LINEA_PROFESION, RECETAS_ALQUIMIA, calcularRecetas, planificar, seleccionarCandidatas, vendedorConfirmado, type FilaPlan } from './fabricar';
import { leerLS, leerPrefsFabricar } from './almacen';
import { elegirPersonaje, personajesDeLinea, sabidasDePj, tengoReceta } from './sabidas';
import { Precio, duracion, nombreObjeto, num, pct } from './formato';
import { calcularBalance } from './balance';
import { CASAS, type Buzon, type Orden } from './tipos';
import { T, tr, trx } from './i18n';

function Tarjeta({ titulo, enlace, textoEnlace, children }: { titulo: string; enlace: string; textoEnlace: string; children: ReactNode }) {
  return (
    <div className="tarjeta inicio-tarjeta">
      <h3>{tr(titulo)}</h3>
      <div className="inicio-cuerpo">{children}</div>
      <p className="inicio-pie"><a href={enlace}>{tr(textoEnlace)}</a></p>
    </div>
  );
}

const formulaCorta = (f: FilaPlan, nombre: (id: number) => string) =>
  `${f.opcion.mats.map((m) => `${m.n} × ${nombre(m.id)}`).join(' + ')} → ${f.receta.cantidad} × ${nombre(f.receta.producto)}`;

export default function Inicio() {
  const { datos, ahora } = useDatosCtx();
  const { vigilados, sesion } = useSesion();
  const [ordenes, setOrdenes] = useState<Orden[] | null>(null);
  const [buzon, setBuzon] = useState<Buzon[] | null>(null);
  const [hab, setHab] = useState<Habilidad[]>([]);
  const [sabidasFilas, setSabidasFilas] = useState<RecetaSabida[]>([]);
  const uid = sesion?.user.id;

  // Las órdenes y el buzón no están en el estado global: se leen una vez al abrir Inicio (mismas consultas que sus pantallas).
  useEffect(() => {
    if (!uid) return;
    let vivo = true;
    void supabase.from('orden').select('*').then((r) => { if (vivo) setOrdenes(r.error ? [] : ((r.data ?? []) as Orden[])); });
    void supabase.from('buzon').select('*').order('t', { ascending: false }).limit(5000)
      .then((r) => { if (vivo) setBuzon(r.error ? [] : ((r.data ?? []) as Buzon[])); });
    void cargarHabilidad(uid).then((h) => { if (vivo) setHab(h); });
    void cargarRecetasSabidas(uid).then((r) => { if (vivo) setSabidasFilas(r); });
    return () => { vivo = false; };
  }, [uid]);

  const nombre = (id: number) => nombreObjeto(id, datos.objetos.get(id));
  const { fotos, historicoH } = estadoDatos(datos.estado, ahora);

  const plan = useMemo(() => {
    const prefs = leerPrefsFabricar();
    const resultados = calcularRecetas(datos, ahora, vendedorConfirmado(datos.vendedorItems.values()));
    // Nivel y recetas salen del juego (personaje de alquimia elegido en Fabricar, o el de mayor nivel); sin lectura, 300 y recetas de instructor.
    const pj = elegirPersonaje(personajesDeLinea(hab, LINEA_PROFESION.alquimia), leerLS('fyt.fab.pj.alquimia', ''));
    const sabidas = sabidasDePj(sabidasFilas, pj?.pj ?? null, new Set(RECETAS_ALQUIMIA.recetas.map((r) => r.hechizo)));
    const tengo = (r: { hechizo: number; objetoReceta: number | false }) => tengoReceta(r as Parameters<typeof tengoReceta>[0], sabidas.hechizos);
    const cand = seleccionarCandidatas(resultados, pj?.nivel ?? 300, tengo, true, 15);
    const pres = prefs.presupuesto.trim() !== '' && Number(prefs.presupuesto) > 0 ? Math.round(Number(prefs.presupuesto) * 10000) : Infinity;
    return planificar(cand, pres);
  }, [datos, ahora, hab, sabidasFilas]);

  const todasArb = useMemo(() => arbitrajesEntreCasas(datos.porCasa, datos.objetos), [datos]);
  const arbs = useMemo(() => filtrarArbitrajes(todasArb).slice(0, 3), [todasArb]);
  const alVendedor = useMemo(() => ventasAlVendedor(datos.resumen, datos.objetos, 10 * 100).slice(0, 3), [datos]);
  const saltan = alertasQueSaltan(vigilados, datos.porCasa);
  const ord = useMemo(() => (ordenes ? resumenOrdenes(ordenes, datos.porCasa, ahora) : null), [ordenes, datos, ahora]);
  const avisos = useAvisosCompetencia(ordenes, datos, ahora);
  const res = useMemo(
    () => (buzon ? { hoy: calcularBalance(buzon, ahora, '24h', null).balance, dias7: calcularBalance(buzon, ahora, '7', null).balance } : null),
    [buzon, ahora],
  );

  return (
    <section>
      <h2>{tr('Inicio')}</h2>
      <div className="inicio">
        <Tarjeta titulo={T('Estado de los datos')} enlace="#guia" textoEnlace={T('Cómo leer los datos (Guía)')}>
          {fotos.length === 0 ? <p className="muted">{tr('Todavía no hay datos de las casas de subastas.')}</p> : (
            <ul className="lista-simple">
              {fotos.map((f) => (
                <li key={f.id}><span className={`punto ${claseEdad(f.ms)}`} /> {tr('{casa}: última foto hace {t}', { casa: CASAS[f.id].nombre, t: duracion(f.ms) })}</li>
              ))}
            </ul>
          )}
          {historicoH !== null && <p className="muted">{tr('Histórico: {n} h', { n: Math.round(historicoH) })}</p>}
          {historicoH !== null && historicoH < 72 && <p className="ambar">{tr('Hay pocos datos todavía: las cifras por día pueden variar mucho.')}</p>}
        </Tarjeta>

        <Tarjeta titulo={T('Mejor poción hoy')} enlace="#fabricar" textoEnlace={T('Ver plan completo')}>
          {plan.filas.length === 0 ? (
            <p className="muted">{tr('Ahora mismo ninguna receta sale rentable con tu nivel y presupuesto. Revisa Fabricar.')}</p>
          ) : (
            <ol className="lista-simple">
              {[...plan.filas].sort((a, b) => b.opcion.beneficioUnidad * b.unidades - a.opcion.beneficioUnidad * a.unidades).slice(0, 3).map((f) => (
                <li key={f.receta.hechizo}>
                  <b><a href={`#objeto/${f.receta.producto}`} className="enlace-objeto">{nombre(f.receta.producto)}</a></b>
                  <div className="muted">{formulaCorta(f, nombre)}</div>
                  <div>{trx('Fabricar {n} en {casa} · ganas {precio}', { n: <b>{num(f.unidades)}</b>, casa: CASAS[f.opcion.casa].nombre, precio: <Precio v={Math.round(f.opcion.beneficioUnidad * f.unidades)} /> })}</div>
                </li>
              ))}
            </ol>
          )}
        </Tarjeta>

        <Tarjeta titulo={T('Mejores oportunidades')} enlace="#oportunidades" textoEnlace={T('Ver oportunidades')}>
          <h4>{tr('Entre casas')}</h4>
          {arbs.length === 0 ? <p className="muted">{tr('Ninguna con los filtros por defecto.')}</p> : (
            <ul className="lista-simple">
              {arbs.map((x) => (
                <li key={`${x.item}-${x.origen.casa}`}>
                  <a href={`#objeto/${x.item}`} className="enlace-objeto">{nombre(x.item)}</a>
                  <div className="muted">{tr('{origen} → {destino} · margen {margen} · {n} u', { origen: CASAS[x.origen.casa].nombre, destino: CASAS[x.destino.casa].nombre, margen: pct(x.margen), n: num(x.unidades) })}</div>
                  <div>{trx('Beneficio {precio}', { precio: <Precio v={Math.round(x.beneficio)} /> })}</div>
                </li>
              ))}
            </ul>
          )}
          <h4>{tr('Vender al vendedor')}</h4>
          {alVendedor.length === 0 ? <p className="muted">{tr('Ninguna ahora mismo.')}</p> : (
            <ul className="lista-simple">
              {alVendedor.map((x) => (
                <li key={`${x.r.casa}-${x.r.item}`}>
                  <a href={`#objeto/${x.r.item}`} className="enlace-objeto">{nombre(x.r.item)}</a>
                  <div className="muted">{trx('{casa} · {n} u × {precio}', { casa: CASAS[x.r.casa].nombre, n: num(x.unidades), precio: <Precio v={x.beneficioUnidad} /> })}</div>
                  <div>{trx('Beneficio {precio}', { precio: <Precio v={Math.round(x.beneficioTotal)} /> })}</div>
                </li>
              ))}
            </ul>
          )}
        </Tarjeta>

        {avisos.length > 0 && (
          <Tarjeta titulo={T('Atención')} enlace="#ordenes" textoEnlace={T('Ver órdenes')}>
            <ul className="lista-simple">
              {avisos.slice(0, 5).map((a) => (
                <li key={a.orden.id}><TextoAviso a={a} datos={datos} conNombre /></li>
              ))}
              {avisos.length > 5 && <li className="muted">{tr('y {n} más', { n: avisos.length - 5 })}</li>}
            </ul>
          </Tarjeta>
        )}

        <Tarjeta titulo={T('Tus órdenes')} enlace="#ordenes" textoEnlace={T('Ver órdenes')}>
          {!ord ? <p className="muted">{tr('Cargando...')}</p> : ord.activas === 0 ? (
            <p className="muted">{tr('Aún no tienes órdenes. Crea una desde Fabricar u Oportunidades.')}</p>
          ) : (
            <dl className="metricas">
              <dt>{tr('Activas')}</dt><dd>{num(ord.activas)}</dd>
              <dt>{tr('Oro comprometido')}</dt><dd><Precio v={ord.comprometido} /></dd>
              <dt title={tr('Compras cuyo precio actual está por encima de tu límite.')}>{tr('No se pueden cumplir ahora')}</dt><dd className={ord.imposibles ? 'ambar' : ''}>{num(ord.imposibles)}</dd>
              <dt>{tr('Caducan en menos de 6 h')}</dt><dd className={ord.caducanPronto ? 'ambar' : ''}>{num(ord.caducanPronto)}</dd>
            </dl>
          )}
        </Tarjeta>

        <Tarjeta titulo={T('Alertas')} enlace="#vigilados" textoEnlace={T('Ver vigilados')}>
          {saltan.length === 0 ? (
            <p className="muted">{vigilados.some((v) => v.precio !== null) ? tr('Ninguna alerta salta ahora.') : tr('No tienes alertas. Pon una en un objeto vigilado: abre su ficha y pulsa la estrella.')}</p>
          ) : (
            <ul className="lista-simple">
              {saltan.slice(0, 5).map((e) => (
                <li key={e.v.item}>
                  <a href={`#objeto/${e.v.item}`} className="enlace-objeto">{nombre(e.v.item)}</a>
                  <div className="muted">{trx(e.v.sentido === 'baja' ? '{casa} · ahora {actual} · objetivo bajar de {precio}' : '{casa} · ahora {actual} · objetivo subir de {precio}', { casa: e.casa ? CASAS[e.casa].nombre : '-', actual: <Precio v={e.actual} />, precio: <Precio v={e.v.precio} /> })}</div>
                </li>
              ))}
              {saltan.length > 5 && <li className="muted">{tr('y {n} más', { n: saltan.length - 5 })}</li>}
            </ul>
          )}
        </Tarjeta>

        <Tarjeta titulo={T('Tus resultados')} enlace="#resultados" textoEnlace={T('Ver resultados')}>
          {!res ? <p className="muted">{tr('Cargando...')}</p> : buzon && buzon.length === 0 ? (
            <p className="muted">{tr('Aún no hay movimientos del buzón. Se rellenan solos con el addon al abrir el buzón en el juego.')}</p>
          ) : (
            <dl className="metricas">
              <dt>{tr('Balance de las últimas 24 h')}</dt><dd><Precio v={Math.round(res.hoy)} /></dd>
              <dt>{tr('Últimos 7 días')}</dt><dd><Precio v={Math.round(res.dias7)} /></dd>
            </dl>
          )}
        </Tarjeta>
      </div>
    </section>
  );
}
