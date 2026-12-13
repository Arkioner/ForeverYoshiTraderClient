import { useEffect, useMemo, useState } from 'react';
import FormVigilar from './FormVigilar';
import Fabricarlo from './Fabricarlo';
import PrecioObjetivoCard from './PrecioObjetivoCard';
import ParaQue from './ParaQue';
import OperacionesObjeto from './OperacionesObjeto';
import { useDatosCtx, useSesion } from './contexto';
import { arbitraje, capacidadCompra, capacidadVentaDia, correoUnidad, edadMs, oroDia, precioMaximoCompra, precioVentaMedio, tasaVenta, ventasDia, fiabilidad, type Arbitraje } from './calculos';
import { cargarHistorial, cargarInventario, cargarPerfil } from './datos';
import { agruparExistencias, textoDetalle, type DetalleExistencia } from './existencias';
import Grafico from './Grafico';
import CuandoSeVende from './CuandoSeVende';
import PrecioPorHora from './PrecioPorHora';
import Ayuda from './Ayuda';
import { preciosVenta } from './preciosVenta';
import { compararPrecio, precioHabitual, textoComparacion, veredicto, type Comparacion } from './veredicto';
import { Fiabilidad, Precio, PrecioMin, duracion, enlaceWowhead, COLOR_CALIDAD, nombreObjeto, num, pct, unas, ventasTxt } from './formato';
import { CASAS, CASA_IDS, type CasaId, type HistorialFila, type Perfil } from './tipos';
import { T, tr, trx } from './i18n';

const redondea = (v: number | null) => (v === null ? null : Math.round(v));

export default function PaginaObjeto({ id }: { id: number }) {
  const { datos, ahora } = useDatosCtx();
  const { abrirOrden, vigilados, sesion } = useSesion();
  const uid = sesion?.user.id;
  const [tengo, setTengo] = useState<{ n: number; det: DetalleExistencia[] } | null>(null);
  const [vigilar, setVigilar] = useState(false);
  const vigilado = vigilados.find((v) => v.item === id);
  const obj = datos.objetos.get(id);
  const filas = { 113: datos.porCasa.get(113)?.get(id), 116: datos.porCasa.get(116)?.get(id) };
  const [hist, setHist] = useState<HistorialFila[] | null>(null);
  // perfil acumulado: undefined = cargando, null = no disponible (se sigue sin él, sin error)
  const [perfil, setPerfil] = useState<Perfil | null | undefined>(undefined);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let vivo = true;
    setHist(null);
    setError(null);
    cargarHistorial(id, 30).then((h) => vivo && setHist(h)).catch((e: unknown) => vivo && setError(e instanceof Error ? e.message : String(e)));
    return () => { vivo = false; };
  }, [id]);

  useEffect(() => {
    let vivo = true;
    setPerfil(undefined);
    cargarPerfil(id).then((p) => vivo && setPerfil(p)).catch(() => vivo && setPerfil(null));
    return () => { vivo = false; };
  }, [id]);

  useEffect(() => {
    let vivo = true;
    setTengo(null);
    if (!uid) return;
    cargarInventario(uid).then((f) => {
      if (!vivo) return;
      const e = agruparExistencias(f);
      const n = e.total.get(id) ?? 0;
      setTengo(n > 0 ? { n, det: e.detalle.get(id) ?? [] } : null);
    }).catch(() => { /* sin existencias: no se muestra nada */ });
    return () => { vivo = false; };
  }, [id, uid]);

  const apilable = obj?.apilable ?? (filas[113]?.tipo === 'c' || filas[116]?.tipo === 'c');
  const finMs: Partial<Record<CasaId, number>> = {};
  for (const e of datos.estado) {
    const t = new Date(e.ultima_foto).getTime();
    finMs[e.casa] = Math.min(finMs[e.casa] ?? Infinity, t);
  }

  const arbs: Arbitraje[] = [
    arbitraje(filas[113], filas[116], !!apilable),
    arbitraje(filas[116], filas[113], !!apilable),
  ].filter((x): x is Arbitraje => !!x);
  const max = precioMaximoCompra(filas, !!apilable);

  const comps = useMemo(() => {
    const out: Partial<Record<CasaId, Comparacion | null>> = {};
    if (!hist) return out;
    for (const c of CASA_IDS) out[c] = compararPrecio(filas[c]?.precio_min, precioHabitual(hist, c, ahora));
    return out;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [hist, datos, ahora]);
  const habituales: Partial<Record<CasaId, number>> = {};
  for (const c of CASA_IDS) { const h = comps[c]?.habitual.precio; if (h) habituales[c] = h; }
  const ventas = useMemo(() => {
    const out = {} as Record<CasaId, ReturnType<typeof preciosVenta> | null>;
    for (const c of CASA_IDS) out[c] = hist ? preciosVenta(hist, c, ahora) : null;
    return out;
  }, [hist, ahora]);
  const ventaHabitual: Partial<Record<CasaId, number>> = {};
  for (const c of CASA_IDS) { const h = ventas[c]?.ventaHabitual; if (h) ventaHabitual[c] = h; }
  const vered = veredicto(filas, comps, ahora);

  return (
    <section>
      <p><a href="#mercado">&larr; {tr('Volver al mercado')}</a></p>
      <div className="cab-objeto">
        <span className="grande">
          {obj?.icono && <img src={obj.icono} alt="" />}
          <span style={{ color: obj?.calidad ? COLOR_CALIDAD[obj.calidad] : undefined }}>{nombreObjeto(id, obj)}</span>
        </span>
        <span className="muted">{[obj?.clase, obj?.subclase].filter(Boolean).map((c) => tr(c!)).join(' / ') || tr('Clase desconocida')}</span>
        <span>{trx('Vendedor: {precio}', { precio: <Precio v={obj?.vendedor} /> })}</span>
        <a href={enlaceWowhead(id)} target="_blank" rel="noreferrer">{tr('Ver en Wowhead')}</a>
        <button className="primario" onClick={() => {
          const p113 = filas[113]?.precio_min ?? Infinity;
          const p116 = filas[116]?.precio_min ?? Infinity;
          abrirOrden({ item: id, casa: p116 < p113 ? 116 : 113, lado: 'comprar' });
        }}>{tr('Crear orden')}</button>
        <button onClick={() => setVigilar(true)} title={vigilado ? tr('Editar o quitar la vigilancia') : tr('Vigilar este objeto: favorito o alerta de precio')}>
          <span className={vigilado ? 'ambar' : ''}>{vigilado ? '★' : '☆'}</span> {vigilado ? tr('Vigilado') : tr('Vigilar')}
        </button>
      </div>
      {tengo && <p className="muted">{tr('Tienes {n} ({det})', { n: num(tengo.n), det: textoDetalle(tengo.det) })}</p>}
      {vigilar && <FormVigilar datos={datos} item={id} existente={vigilado} onCerrar={() => setVigilar(false)} />}

      <div className={`tarjeta resumen-veredicto c-${vered.color}`}>
        <span className="semaforo" role="img" aria-label={tr({ verde: T('Semáforo verde'), ambar: T('Semáforo ámbar'), rojo: T('Semáforo rojo'), gris: T('Semáforo gris') }[vered.color])} />
        <div>
          <h3>{tr('En resumen: {titulo}', { titulo: vered.titulo })}</h3>
          {vered.frases.map((f) => <p key={f}>{f}</p>)}
          <ParaQue id={id} />
          <details className="vered-motivos"><summary>{tr('Por qué')}</summary><ul>{vered.motivos.map((m) => <li key={m}>{m}</li>)}</ul></details>
          {!hist && !error && <p className="muted">{tr('Calculando si está caro o barato...')}</p>}
        </div>
      </div>

      <OperacionesObjeto id={id} filas={filas} />

      <div className="casas">
        {CASA_IDS.map((c) => {
          const r = filas[c];
          return (
            <div className="tarjeta" key={c}>
              <h3>{CASAS[c].nombre} <span className="muted" style={{ fontWeight: 400 }}>({tr('comisión {p}', { p: pct(CASAS[c].comision) })}) <Ayuda t="comision" /></span></h3>
              <p><button onClick={() => abrirOrden({ item: id, casa: c, lado: 'comprar' })}>{tr('Crear orden')}</button></p>
              {!r ? <p className="muted">{tr('Sin datos de este objeto en esta casa.')}</p> : (
                <>
                {hist && (comps[c] ? (
                  <p className={`etiqueta-precio ${comps[c]!.situacion}`}>
                    {textoComparacion(comps[c]!)}
                    <span className="habitual">{tr('Habitual de ofertas:')} <Precio v={Math.round(comps[c]!.habitual.precio)} /> <Ayuda t="habitual" /></span>
                  </p>
                ) : <p className="muted etiqueta-sin">{tr('Pocos datos para saber si está caro o barato.')}</p>)}
                <dl className="metricas">
                  <dt>{tr('Precio mín')} <Ayuda t="precioMin" /></dt><dd><PrecioMin r={r} /></dd>
                  <dt>{tr('Mediana de ofertas')} <Ayuda t="medianaOfertas" /></dt><dd><Precio v={r.mediana} /></dd>
                  {ventas[c] && <>
                    <dt>{tr('Venta mínima (24 h)')} <Ayuda t="ventaMin24h" /></dt><dd><Precio v={ventas[c]!.ventaMin24h} /></dd>
                    <dt>{tr('Venta mediana (24 h)')} <Ayuda t="ventaMediana24h" /></dt><dd><Precio v={redondea(ventas[c]!.ventaMediana24h)} /></dd>
                    <dt>{tr('Venta habitual')} <Ayuda t="ventaHabitual" /></dt><dd><Precio v={redondea(ventas[c]!.ventaHabitual)} /></dd>
                  </>}
                  <dt>{tr('En venta')} <Ayuda t="enVenta" /></dt><dd>{tr('{n} ({o} subastas)', { n: num(r.listadas), o: num(r.ofertas) })}</dd>
                  <dt>{tr('Profundidad')} <Ayuda t="profundidad" /></dt><dd>{num(r.profundidad)}</dd>
                  <dt>{tr('Ventas/día')} <Ayuda t="ventasDia" /></dt><dd>{ventasTxt(ventasDia(r))}</dd>
                  <dt>{tr('Precio venta medio')} <Ayuda t="precioVentaMedio" /></dt><dd><Precio v={precioVentaMedio(r) === null ? null : Math.round(precioVentaMedio(r)!)} /></dd>
                  <dt>{tr('% vendido')} <Ayuda t="tasa" /></dt><dd>{pct(tasaVenta(r))}</dd>
                  <dt>{tr('Oro/día')} <Ayuda t="oroDia" /></dt><dd><Precio v={Math.round(oroDia(r))} /></dd>
                  <dt>{tr('Fiabilidad')} <Ayuda t="fiabilidad" /></dt><dd><Fiabilidad r={r} /></dd>
                  <dt>{tr('Edad del dato')} <Ayuda t="edad" /></dt><dd>{duracion(edadMs(r, ahora))}</dd>
                </dl>
                <div className="capacidad">
                  <p>{capacidadVentaDia(r) >= 1
                    ? <>{trx('Puedes vender {n} al día sin hundir el precio.', { n: <b>{unas(capacidadVentaDia(r))}</b> })} <Ayuda t="capacidad" /></>
                    : <>{tr('Se vende menos de una al día: pon pocas unidades.')} <Ayuda t="capacidad" /></>}</p>
                  <p>{capacidadCompra(r) >= 1
                    ? <>{trx('Puedes comprar {n} sin que el precio suba más de un 10 %.', { n: <b>{unas(capacidadCompra(r))}</b> })}</>
                    : <>{tr('No hay unidades baratas ahora mismo para comprar.')}</>}</p>
                </div>
                </>
              )}
            </div>
          );
        })}
      </div>

      <PrecioObjetivoCard id={id} filas={filas} hist={hist} vendedor={obj?.vendedor} ahora={ahora} />

      <div className="tarjeta">
        <h3>{tr('Historial (30 días)')}</h3>
        {!hist && !error && <div className="cargando">{tr('Cargando historial...')}</div>}
        {error && <div className="error">{tr('No se pudo cargar el historial: {error}', { error })}</div>}
        {hist && <Grafico filas={hist} finMs={finMs} habitual={habituales} ventaHabitual={ventaHabitual} />}
      </div>

      {hist && perfil !== undefined && <CuandoSeVende hist={hist} perfil={perfil ?? undefined} />}
      {hist && perfil !== undefined && <PrecioPorHora hist={hist} perfil={perfil ?? undefined} />}

      <Fabricarlo id={id} />

      <div className="tarjeta">
        <h3>{tr('¿Merece la pena?')}</h3>
        {arbs.length === 0 && <p className="muted">{tr('Hace falta que el objeto tenga datos y esté a la venta en una casa y tenga precio de venta esperado en la otra.')}</p>}
        {arbs.map((a) => {
          const fiab = fiabilidad(a.destino).nivel;
          const bien = a.neto > 0 && a.margen >= 0.2 && a.unidades >= 1 && fiab !== 'baja';
          return (
            <div key={a.origen.casa} className={`veredicto ${bien ? 'bien' : 'mal'}`}>
              <b>{CASAS[a.origen.casa].nombre} &rarr; {CASAS[a.destino.casa].nombre}: {bien ? tr('puede merecer la pena') : tr('no compensa o no es fiable')}</b>
              <div>
                {trx('Comprar a {compra}, vender a {venta}{med}.', { compra: <Precio v={a.compra} />, venta: <Precio v={Math.round(a.venta)} />, med: a.ventaPorMediana ? tr(' (mediana, aún sin ventas)') : '' })}
                {' '}{trx('Neto por unidad: {neto} (margen {margen}, correo {correo} c/u).', { neto: <Precio v={Math.round(a.neto)} />, margen: pct(a.margen), correo: num(a.correo, 1) })}
              </div>
              <div>
                {trx('Unidades sugeridas: {n} · Beneficio estimado: {beneficio} · Fiabilidad en destino: {fiab}', { n: num(a.unidades), beneficio: <Precio v={Math.round(a.beneficio)} />, fiab: <Fiabilidad r={a.destino} /> })}
              </div>
            </div>
          );
        })}
        {max && (
          <p>
            <b>{trx('Precio máximo de compra recomendado: {precio}', { precio: <Precio v={Math.floor(max.precio)} /> })}</b>
            <br />
            <span className="muted">
              {trx('Calculado vendiendo en {casa} a {venta}: (venta × (1 − comisión) − correo {correo} c) / 1,10. Si en el juego está más caro, no compres.', { casa: CASAS[max.casa].nombre, venta: <Precio v={Math.round(max.venta)} />, correo: num(correoUnidad(!!apilable), 1) })}
            </span>
          </p>
        )}
      </div>
    </section>
  );
}
