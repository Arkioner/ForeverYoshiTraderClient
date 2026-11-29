import { useEffect, useMemo, useState } from 'react';
import FormVigilar from './FormVigilar';
import Fabricarlo from './Fabricarlo';
import { useDatosCtx, useSesion } from './contexto';
import { arbitraje, capacidadCompra, capacidadVentaDia, correoUnidad, edadMs, oroDia, precioMaximoCompra, precioVentaMedio, tasaVenta, ventasDia, fiabilidad, type Arbitraje } from './calculos';
import { cargarHistorial } from './datos';
import Grafico from './Grafico';
import CuandoSeVende from './CuandoSeVende';
import Ayuda from './Ayuda';
import { compararPrecio, precioHabitual, textoComparacion, veredicto, type Comparacion } from './veredicto';
import { Fiabilidad, Precio, PrecioMin, duracion, enlaceWowhead, COLOR_CALIDAD, nombreObjeto, num, pct, unas } from './formato';
import { CASAS, CASA_IDS, type CasaId, type HistorialFila } from './tipos';

export default function PaginaObjeto({ id }: { id: number }) {
  const { datos, ahora } = useDatosCtx();
  const { abrirOrden, vigilados } = useSesion();
  const [vigilar, setVigilar] = useState(false);
  const vigilado = vigilados.find((v) => v.item === id);
  const obj = datos.objetos.get(id);
  const filas = { 113: datos.porCasa.get(113)?.get(id), 116: datos.porCasa.get(116)?.get(id) };
  const [hist, setHist] = useState<HistorialFila[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let vivo = true;
    setHist(null);
    setError(null);
    cargarHistorial(id, 30).then((h) => vivo && setHist(h)).catch((e: unknown) => vivo && setError(e instanceof Error ? e.message : String(e)));
    return () => { vivo = false; };
  }, [id]);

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
  const vered = veredicto(filas, comps, ahora);

  return (
    <section>
      <p><a href="#mercado">&larr; Volver al mercado</a></p>
      <div className="cab-objeto">
        <span className="grande">
          {obj?.icono && <img src={obj.icono} alt="" />}
          <span style={{ color: obj?.calidad ? COLOR_CALIDAD[obj.calidad] : undefined }}>{nombreObjeto(id, obj)}</span>
        </span>
        <span className="muted">{[obj?.clase, obj?.subclase].filter(Boolean).join(' / ') || 'Clase desconocida'}</span>
        <span>Vendedor: <Precio v={obj?.vendedor} /></span>
        <a href={enlaceWowhead(id)} target="_blank" rel="noreferrer">Ver en Wowhead</a>
        <button className="primario" onClick={() => {
          const p113 = filas[113]?.precio_min ?? Infinity;
          const p116 = filas[116]?.precio_min ?? Infinity;
          abrirOrden({ item: id, casa: p116 < p113 ? 116 : 113, lado: 'comprar' });
        }}>Crear orden</button>
        <button onClick={() => setVigilar(true)} title={vigilado ? 'Editar o quitar la vigilancia' : 'Vigilar este objeto: favorito o alerta de precio'}>
          <span className={vigilado ? 'ambar' : ''}>{vigilado ? '★' : '☆'}</span> {vigilado ? 'Vigilado' : 'Vigilar'}
        </button>
      </div>
      {vigilar && <FormVigilar datos={datos} item={id} existente={vigilado} onCerrar={() => setVigilar(false)} />}

      <div className={`tarjeta resumen-veredicto c-${vered.color}`}>
        <span className="semaforo" role="img" aria-label={{ verde: 'Semáforo verde', ambar: 'Semáforo ámbar', rojo: 'Semáforo rojo', gris: 'Semáforo gris' }[vered.color]} />
        <div>
          <h3>En resumen: {vered.titulo}</h3>
          {vered.frases.map((f) => <p key={f}>{f}</p>)}
          <details className="vered-motivos"><summary>Por qué</summary><ul>{vered.motivos.map((m) => <li key={m}>{m}</li>)}</ul></details>
          {!hist && !error && <p className="muted">Calculando si está caro o barato...</p>}
        </div>
      </div>

      <div className="casas">
        {CASA_IDS.map((c) => {
          const r = filas[c];
          return (
            <div className="tarjeta" key={c}>
              <h3>{CASAS[c].nombre} <span className="muted" style={{ fontWeight: 400 }}>(comisión {pct(CASAS[c].comision)}) <Ayuda t="comision" /></span></h3>
              <p><button onClick={() => abrirOrden({ item: id, casa: c, lado: 'comprar' })}>Crear orden</button></p>
              {!r ? <p className="muted">Sin datos de este objeto en esta casa.</p> : (
                <>
                {hist && (comps[c] ? (
                  <p className={`etiqueta-precio ${comps[c]!.situacion}`}>
                    {textoComparacion(comps[c]!)}
                    <span className="habitual">Habitual: <Precio v={Math.round(comps[c]!.habitual.precio)} /> <Ayuda t="habitual" /></span>
                  </p>
                ) : <p className="muted etiqueta-sin">Pocos datos para saber si está caro o barato.</p>)}
                <dl className="metricas">
                  <dt>Precio mín <Ayuda t="precioMin" /></dt><dd><PrecioMin r={r} /></dd>
                  <dt>Mediana <Ayuda t="mediana" /></dt><dd><Precio v={r.mediana} /></dd>
                  <dt>En venta <Ayuda t="enVenta" /></dt><dd>{num(r.listadas)} ({num(r.ofertas)} subastas)</dd>
                  <dt>Profundidad <Ayuda t="profundidad" /></dt><dd>{num(r.profundidad)}</dd>
                  <dt>Ventas/día <Ayuda t="ventasDia" /></dt><dd>{num(ventasDia(r), 1)}</dd>
                  <dt>Precio venta medio <Ayuda t="precioVentaMedio" /></dt><dd><Precio v={precioVentaMedio(r) === null ? null : Math.round(precioVentaMedio(r)!)} /></dd>
                  <dt>% vendido <Ayuda t="tasa" /></dt><dd>{pct(tasaVenta(r))}</dd>
                  <dt>Oro/día <Ayuda t="oroDia" /></dt><dd><Precio v={Math.round(oroDia(r))} /></dd>
                  <dt>Fiabilidad <Ayuda t="fiabilidad" /></dt><dd><Fiabilidad r={r} /></dd>
                  <dt>Edad del dato <Ayuda t="edad" /></dt><dd>{duracion(edadMs(r, ahora))}</dd>
                </dl>
                <div className="capacidad">
                  <p>{capacidadVentaDia(r) >= 1
                    ? <>Puedes vender <b>{unas(capacidadVentaDia(r))}</b> al día sin hundir el precio. <Ayuda t="capacidad" /></>
                    : <>Se vende menos de una al día: pon pocas unidades. <Ayuda t="capacidad" /></>}</p>
                  <p>{capacidadCompra(r) >= 1
                    ? <>Puedes comprar <b>{unas(capacidadCompra(r))}</b> sin que el precio suba más de un 10 %.</>
                    : <>No hay unidades baratas ahora mismo para comprar.</>}</p>
                </div>
                </>
              )}
            </div>
          );
        })}
      </div>

      <div className="tarjeta">
        <h3>Historial (30 días)</h3>
        {!hist && !error && <div className="cargando">Cargando historial...</div>}
        {error && <div className="error">No se pudo cargar el historial: {error}</div>}
        {hist && <Grafico filas={hist} finMs={finMs} habitual={habituales} />}
      </div>

      {hist && <CuandoSeVende hist={hist} />}

      <Fabricarlo id={id} />

      <div className="tarjeta">
        <h3>¿Merece la pena?</h3>
        {arbs.length === 0 && <p className="muted">Hace falta que el objeto tenga datos y esté a la venta en una casa y tenga precio de venta esperado en la otra.</p>}
        {arbs.map((a) => {
          const fiab = fiabilidad(a.destino).nivel;
          const bien = a.neto > 0 && a.margen >= 0.2 && a.unidades >= 1 && fiab !== 'baja';
          return (
            <div key={a.origen.casa} className={`veredicto ${bien ? 'bien' : 'mal'}`}>
              <b>{CASAS[a.origen.casa].nombre} &rarr; {CASAS[a.destino.casa].nombre}: {bien ? 'puede merecer la pena' : 'no compensa o no es fiable'}</b>
              <div>
                Comprar a <Precio v={a.compra} />, vender a <Precio v={Math.round(a.venta)} />{a.ventaPorMediana ? ' (mediana, aún sin ventas)' : ''}.
                {' '}Neto por unidad: <Precio v={Math.round(a.neto)} /> (margen {pct(a.margen)}, correo {num(a.correo, 1)} c/u).
              </div>
              <div>
                Unidades sugeridas: {num(a.unidades)} · Beneficio estimado: <Precio v={Math.round(a.beneficio)} /> · Fiabilidad en destino: <Fiabilidad r={a.destino} />
              </div>
            </div>
          );
        })}
        {max && (
          <p>
            <b>Precio máximo de compra recomendado: <Precio v={Math.floor(max.precio)} /></b>
            <br />
            <span className="muted">
              Calculado vendiendo en {CASAS[max.casa].nombre} a <Precio v={Math.round(max.venta)} />: (venta × (1 − comisión) − correo {num(correoUnidad(!!apilable), 1)} c) / 1,10.
              Si en el juego está más caro, no compres.
            </span>
          </p>
        )}
      </div>
    </section>
  );
}
