import { useMemo, useState } from 'react';
import { ventasDia } from './calculos';
import { useLibro } from './useLibro';
import { DetalleMovil, TarjetaMovil, useEsMovil } from './movil';
import { HORIZONTES, cuantilesVenta, precioObjetivo, type Horizonte, type NivelLibro } from './precioObjetivo';
import { Precio, duracion, num, pct, soloHoraMadrid } from './formato';
import { CASAS, CASA_IDS, type CasaId, type HistorialFila, type Resumen } from './tipos';
import { T, tr } from './i18n';

const FOTO_VIEJA_MS = 70 * 60000;
/** fianza de una subasta de 24 h: ~20 % del precio de vendedor (estimado) */
const FIANZA = 0.2;

const NOMBRE: Record<Horizonte, string> = {
  rapido: T('Rápido (libro, ~2 h)'),
  equilibrado: T('Equilibrado (precio típico de venta)'),
  paciente: T('Paciente (cuartil alto)'),
};

/** Agrupa el libro de una casa en niveles de precio ascendentes. */
function niveles(ofertas: { casa: CasaId; precio: number; cantidad: number }[] | undefined, casa: CasaId): NivelLibro[] {
  const m = new Map<number, number>();
  for (const o of ofertas ?? []) if (o.casa === casa) m.set(o.precio, (m.get(o.precio) ?? 0) + o.cantidad);
  return [...m].map(([precio, cantidad]) => ({ precio, cantidad })).sort((a, b) => a.precio - b.precio);
}

export default function PrecioObjetivoCard({ id, filas, hist, vendedor, ahora }: {
  id: number;
  filas: Partial<Record<CasaId, Resumen | undefined>>;
  hist: HistorialFila[] | null;
  vendedor: number | null | undefined;
  ahora: number;
}) {
  const movil = useEsMovil();
  const ids = useMemo(() => [id], [id]);
  const { libro, estado, error, actualizar } = useLibro(ids);
  const [unidades, setUnidades] = useState(1);
  const mias = Math.max(1, Math.floor(unidades) || 1);
  const deposito = vendedor && vendedor > 0 ? vendedor * FIANZA : 0;

  return (
    <div className="tarjeta precio-objetivo">
      <h3>{tr('Precio objetivo para vender')}</h3>
      <p className="muted">
        {tr('Pones siempre "el más barato −1c" y regalas dinero por la prisa. Aquí se mira a qué precios se ha vendido de verdad cada hora en los últimos 2 días y el hueco que hay en el libro de ofertas.')}
      </p>
      <label className="po-unidades">
        {tr('Unidades que vas a vender')}{' '}
        <input type="number" min={1} step={1} value={unidades} style={{ width: 80 }}
          onChange={(e) => setUnidades(Math.max(1, Math.floor(Number(e.target.value)) || 1))} />
      </label>
      {estado === 'cargando' && !libro && <p className="muted">{tr('Cargando las ofertas reales...')}</p>}
      {estado === 'error' && <p className="ambar">{tr('No se pudieron cargar las ofertas reales ({error}): los costes de abajo son orientativos.', { error: error ?? '?' })} <button onClick={() => void actualizar()}>{tr('Reintentar')}</button></p>}
      {libro && (
        <div className="casas">
          {CASA_IDS.map((c) => {
            const r = filas[c];
            const lv = niveles(libro.items.get(id), c);
            const res = r ? precioObjetivo({ niveles: lv, ventasDia: ventasDia(r), comision: CASAS[c].comision, deposito, misUnidades: mias, cv: hist ? cuantilesVenta(hist.filter((x) => x.casa === c)) : null }) : null;
            const foto = libro.fotos[c] ? new Date(libro.fotos[c]!).getTime() : null;
            const vieja = foto !== null && ahora - foto > FOTO_VIEJA_MS;
            return (
              <div className="tarjeta" key={c}>
                <h3>{CASAS[c].nombre}</h3>
                {foto !== null && (
                  <p className={vieja ? 'ambar' : 'muted'}>
                    {tr('Ofertas de las {hora}', { hora: soloHoraMadrid.format(foto) })}
                    {vieja ? ' · ' + tr('hace {t}', { t: duracion(ahora - foto) }) + ' · ' + tr('Esta foto tiene más de 70 minutos: puede que ya haya otra más nueva.') : ''}
                  </p>
                )}
                {!res ? (
                  <p className="muted">{lv.length === 0 ? tr('No hay ofertas de este objeto en esta casa.') : tr('Sin ventas registradas en esta casa: no se puede calcular.')}</p>
                ) : (
                  <>
                    <p>{tr('Más barato ahora:')} <Precio v={res.min} /> (−1c = <Precio v={res.corte1c} />)</p>
                    {res.sinHistorial && <p className="ambar">{tr('Sin historial de ventas suficiente: solo se mira el libro')}</p>}
                    {res.plano && <p className="verde">{tr('El −1c es lo correcto: no hay hueco en el libro')}</p>}
                    {movil ? (
                      HORIZONTES.map((h) => {
                        const o = res.opciones[h];
                        return (
                          <TarjetaMovil key={h}
                            titulo={<span>{tr(NOMBRE[h])}{h === res.recomendado && <b className="verde"> · {tr('recomendado')}</b>}</span>}
                            cifras={[
                              { etiqueta: tr('Precio'), valor: <Precio v={o.precio} /> },
                              { etiqueta: tr('Probabilidad 24 h'), valor: `~${pct(o.p)}` },
                              { etiqueta: tr('Neto esperado'), valor: <Precio v={Math.round(o.ev)} /> },
                            ]}
                            detalle={<DetalleMovil filas={[
                              { etiqueta: tr('Unidades por delante'), valor: num(o.delante) + (o.finLibro ? ' *' : '') },
                              ...(o.f !== null ? [{ etiqueta: tr('Horas en que el mercado pagó este precio o más'), valor: `${Math.round(o.f * 100)} %` }] : []),
                              { etiqueta: tr('Extra por unidad vs −1c'), valor: o.extra > 0 ? <>+<Precio v={o.extra} /></> : '-' },
                            ]} />} />
                        );
                      })
                    ) : (
                      <div className="tabla-caja">
                        <table className="sinclic">
                          <thead>
                            <tr>
                              <th className="izq">{tr('Plazo')}</th>
                              <th>{tr('Precio')}</th>
                              <th>{tr('Unidades por delante')}</th>
                              <th>{tr('Probabilidad 24 h')}</th>
                              <th>{tr('Extra por unidad vs −1c')}</th>
                              <th>{tr('Neto esperado')}</th>
                            </tr>
                          </thead>
                          <tbody>
                            {HORIZONTES.map((h) => {
                              const o = res.opciones[h];
                              const rec = h === res.recomendado;
                              return (
                                <tr key={h} style={rec ? { background: 'rgba(63,185,80,.12)' } : undefined}>
                                  <td className="izq">{tr(NOMBRE[h])}{rec && <b className="verde"> · {tr('recomendado')}</b>}</td>
                                  <td><Precio v={o.precio} /></td>
                                  <td>{num(o.delante)}{o.finLibro ? ' *' : ''}</td>
                                  <td>~{pct(o.p)}</td>
                                  <td>{o.extra > 0 ? <>+<Precio v={o.extra} /></> : <span className="muted">-</span>}</td>
                                  <td><Precio v={Math.round(o.ev)} /></td>
                                </tr>
                              );
                            })}
                          </tbody>
                        </table>
                      </div>
                    )}
                    {!movil && !res.sinHistorial && HORIZONTES.map((h) => (
                      <p className="muted" key={h}>{tr(NOMBRE[h])}: {tr('El mercado pagó ese precio o más en el {x} % de las horas', { x: Math.round((res.opciones[h].f ?? 0) * 100) })} · {tr('Unidades por delante')}: {num(res.opciones[h].delante)}</p>
                    ))}
                    {HORIZONTES.some((h) => res.opciones[h].finLibro) && <p className="muted">{tr('* El libro se acaba antes de llegar al hueco: se usa el último precio del libro −1c.')}</p>}
                  </>
                )}
              </div>
            );
          })}
        </div>
      )}
      <p className="muted">
        {tr('Cálculo: de las horas con ventas de los últimos 2 días se saca el precio medio de venta por hora y sus cuartiles. Equilibrado = precio típico (mediana) y Paciente = cuartil alto, sin pasar del mayor precio vendido en las últimas 12 h; Rápido = el menor entre el hueco del libro para ~2 h (ventas al día × 70 %) y el precio típico. Siempre desde el −1c hacia arriba. La probabilidad en las 24 h de la subasta es la menor entre la del historial (1 − (1 − fracción de horas en que se pagó ese precio)^6) y la del libro (ventas/día × 70 % / (unidades por delante + las tuyas)), entre 5 % y 95 %. El neto esperado descuenta la comisión y, si no se vende, la fianza estimada (~20 % del precio de vendedor, 24 h) y cuenta que acabarías vendiendo a −1c. El libro puede cambiar después de que publiques, y el addon aprende de tus propias subastas vendidas y caducadas para afinar estos precios.')}
      </p>
    </div>
  );
}
