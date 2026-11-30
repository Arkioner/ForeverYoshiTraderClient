import { Fragment, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useSesion } from './contexto';
import { supabase, type Datos } from './datos';
import ClaveAddon from './ClaveAddon';
import { NombreObjeto, Precio, PrecioMin, duracion, num } from './formato';
import { progresoOrdenes } from './progresoOrden';
import { CASAS, type Buzon, type Orden } from './tipos';
import { oroComprometido } from './calculos';
import { AvisoOrden, useAvisosCompetencia } from './AvisosCompetencia';
import type { AvisoCompetencia } from './competencia';
import { T, nombreObjeto as nombreIdioma, tr, trx } from './i18n';
import { DetalleMovil, TarjetaMovil, ThOrden, useEsMovil, useOrden } from './movil';

function Ahora({ o, datos }: { o: Orden; datos: Datos | null }) {
  const r = datos?.porCasa.get(o.casa)?.get(o.item);
  const p = r?.precio_min;
  if (!datos) return <span className="muted">-</span>;
  if (p === null || p === undefined) return <span className="muted">{tr('sin datos')}</span>;
  const malo = o.lado === 'comprar' ? p > o.precio : p < o.precio;
  return (
    <span className={malo ? 'ambar' : 'verde'} title={malo
      ? (o.lado === 'comprar' ? tr('El mercado está por encima de tu precio límite: no se podrá comprar.') : tr('El mercado está por debajo de tu precio límite: no se podrá vender.'))
      : tr('El precio actual está dentro de tu límite.')}>
      <PrecioMin r={r} />
    </span>
  );
}

interface TablaProps {
  ordenes: Orden[];
  datos: Datos | null;
  ahora: number;
  activas: boolean;
  onCambio: (id: number, cambios: Partial<Orden>) => void;
  onEditar: (o: Orden) => void;
  hechas: Map<number, number>;
  avisos?: Map<number, AvisoCompetencia>;
}

function Tabla({ ordenes: lista, datos, ahora, activas, onCambio, onEditar, hechas, avisos }: TablaProps) {
  const movil = useEsMovil();
  const hecha = (o: Orden) => hechas.get(o.id) ?? o.hecha;
  const { ordenados: ordenes, selector, orden } = useOrden(lista, [
    { k: 'creada', titulo: T('Más recientes'), valor: (o: Orden) => new Date(o.creada).getTime() },
    { k: 'caduca', titulo: T('Caducan antes'), valor: (o: Orden) => new Date(o.caduca).getTime(), desc: false },
    { k: 'precio', titulo: T('Precio límite'), valor: (o: Orden) => o.precio },
    { k: 'pendiente', titulo: T('Unidades pendientes'), valor: (o: Orden) => o.cantidad - hecha(o) },
    { k: 'objeto', titulo: T('Nombre'), valor: (o: Orden) => (nombreIdioma(datos?.objetos.get(o.item)) ?? tr('Objeto #{id}', { id: o.item })).toLowerCase(), desc: false },
    { k: 'casa', titulo: T('Casa'), valor: (o: Orden) => CASAS[o.casa].nombre, desc: false },
    { k: 'lado', titulo: T('Operación'), valor: (o: Orden) => (o.lado === 'comprar' ? tr('Compro') : tr('Vendo')), desc: false },
    { k: 'cantidad', titulo: T('Cantidad'), valor: (o: Orden) => o.cantidad },
    { k: 'oroMax', titulo: T('Tope de oro'), valor: (o: Orden) => o.oro_max || null },
    { k: 'ahora', titulo: T('Precio ahora'), valor: (o: Orden) => datos?.porCasa.get(o.casa)?.get(o.item)?.precio_min ?? null },
  ], 'creada');
  if (movil) {
    return (
      <div>
        {selector}
        {ordenes.map((o) => {
          const ms = new Date(o.caduca).getTime() - ahora;
          return (
            <TarjetaMovil key={o.id}
              titulo={<><a href={`#objeto/${o.item}`} className="enlace-objeto"><NombreObjeto id={o.item} objeto={datos?.objetos.get(o.item)} /></a> <span className="muted">· {tr(o.lado === 'comprar' ? 'compro en {casa}' : 'vendo en {casa}', { casa: CASAS[o.casa].nombre })}</span></>}
              cifras={[
                { etiqueta: o.lado === 'comprar' ? tr('Límite (máx.)') : tr('Límite (mín.)'), valor: <Precio v={o.precio} /> },
                { etiqueta: activas ? tr('Ahora') : tr('Estado'), valor: activas ? <Ahora o={o} datos={datos} /> : o.estado === 'activa' ? tr('Caducada') : o.estado === 'hecha' ? tr('Hecha') : tr('Cancelada') },
                { etiqueta: tr('Pendiente'), valor: `${num(Math.max(0, o.cantidad - hecha(o)))}/${num(o.cantidad)}` },
              ]}
              extra={avisos?.get(o.id) && <AvisoOrden a={avisos.get(o.id)!} datos={datos} onEditar={onEditar} />}
              acciones={activas ? (
                <>
                  <button onClick={() => onEditar(o)}>{tr('Editar')}</button>
                  <button className="peligro" onClick={() => onCambio(o.id, { estado: 'cancelada' })}>{tr('Cancelar')}</button>
                </>
              ) : undefined}
              detalle={<DetalleMovil filas={[
                { etiqueta: tr('Hechas (según el buzón)'), valor: `${num(hecha(o))}/${num(o.cantidad)}` },
                { etiqueta: tr('Tope de oro'), valor: o.oro_max ? <Precio v={o.oro_max} /> : <span className="muted">-</span> },
                { etiqueta: tr('Caduca'), valor: ms >= 0 ? tr('en {t}', { t: duracion(ms) }) : tr('hace {t}', { t: duracion(-ms) }) },
                ...(o.nota ? [{ etiqueta: tr('Nota'), valor: o.nota }] : []),
              ]} />}
            />
          );
        })}
      </div>
    );
  }
  return (
    <div className="tabla-caja">
      <table className="sinclic">
        <thead>
          <tr>
            <ThOrden o={orden} k="objeto" className="izq">{tr('Objeto')}</ThOrden>
            <ThOrden o={orden} k="casa" className="izq">{tr('Casa')}</ThOrden>
            <ThOrden o={orden} k="lado" className="izq">{tr('Operación')}</ThOrden>
            <ThOrden o={orden} k="precio" title={tr('Comprar: máximo por unidad. Vender: mínimo por unidad.')}>{tr('Precio límite')}</ThOrden>
            <ThOrden o={orden} k="cantidad" title={tr('Unidades que el buzón del juego dice que ya se han comprado o vendido de esta orden (dentro de tu precio límite) y unidades pedidas.')}>{tr('Cantidad')}</ThOrden>
            <ThOrden o={orden} k="oroMax" title={tr('Gasto total máximo de la orden de compra.')}>{tr('Tope de oro')}</ThOrden>
            <ThOrden o={orden} k="ahora" title={tr('Precio mínimo actual de esa casa. Ámbar: el mercado se ha movido fuera de tu límite.')}>{tr('Precio ahora')}</ThOrden>
            <ThOrden o={orden} k="caduca">{tr('Caduca')}</ThOrden>
            <th className="izq">{activas ? tr('Acciones') : tr('Estado')}</th>
          </tr>
        </thead>
        <tbody>
          {ordenes.map((o) => {
            const ms = new Date(o.caduca).getTime() - ahora;
            const av = avisos?.get(o.id);
            return (
              <Fragment key={o.id}>
              <tr className={av ? 'con-aviso' : undefined}>
                <td className="izq"><NombreObjeto id={o.item} objeto={datos?.objetos.get(o.item)} /></td>
                <td className="izq">{CASAS[o.casa].nombre}</td>
                <td className="izq">{o.lado === 'comprar' ? tr('Compro') : tr('Vendo')}</td>
                <td><Precio v={o.precio} /></td>
                <td>{tr('hechas {x} de {n} (según el buzón)', { x: num(hecha(o)), n: num(o.cantidad) })}</td>
                <td>{o.oro_max ? <Precio v={o.oro_max} /> : <span className="muted">-</span>}</td>
                <td>{activas ? <Ahora o={o} datos={datos} /> : <span className="muted">-</span>}</td>
                <td>{ms >= 0 ? tr('en {t}', { t: duracion(ms) }) : tr('hace {t}', { t: duracion(-ms) })}</td>
                <td className="izq">
                  {activas ? (
                    <span className="acciones">
                      <button onClick={() => onEditar(o)}>{tr('Editar')}</button>
                      <button className="peligro" onClick={() => onCambio(o.id, { estado: 'cancelada' })}>{tr('Cancelar')}</button>
                    </span>
                  ) : o.estado === 'activa' ? tr('Caducada') : o.estado === 'hecha' ? tr('Hecha') : tr('Cancelada')}
                </td>
              </tr>
              {av && <tr className="fila-aviso"><td colSpan={9} className="izq"><AvisoOrden a={av} datos={datos} onEditar={onEditar} /></td></tr>}
              </Fragment>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

export default function Ordenes({ datos, ahora }: { datos: Datos | null; ahora: number }) {
  const { sesion, version, editarOrden } = useSesion();
  const [ordenes, setOrdenes] = useState<Orden[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [buzon, setBuzon] = useState<Buzon[] | null>(null);
  const uid = sesion?.user.id;

  const cargar = useCallback(async () => {
    const { data, error: e } = await supabase.from('orden').select('*').order('creada', { ascending: false });
    if (e) setError(e.message);
    else { setError(null); setOrdenes((data ?? []) as Orden[]); }
  }, []);

  useEffect(() => {
    if (uid) void cargar(); else setOrdenes(null);
  }, [uid, version, cargar]);

  useEffect(() => {
    if (!uid) { setBuzon(null); return; }
    let vivo = true;
    void supabase.from('buzon').select('*').order('t', { ascending: false }).limit(5000).then((r) => { if (vivo) setBuzon(r.error ? [] : ((r.data ?? []) as Buzon[])); });
    return () => { vivo = false; };
  }, [uid, version]);

  const cambiar = async (id: number, cambios: Partial<Orden>) => {
    const { error: e } = await supabase.from('orden').update(cambios).eq('id', id);
    if (e) setError(e.message); else void cargar();
  };

  const activas = useMemo(() => (ordenes ?? []).filter((o) => o.estado === 'activa' && new Date(o.caduca).getTime() >= ahora), [ordenes, ahora]);
  const hechas = useMemo(() => (ordenes && buzon ? progresoOrdenes(ordenes, buzon, datos) : new Map<number, number>()), [ordenes, buzon, datos]);

  // La orden que baja el addon lleva `hecha` y `estado`: se mantienen al día con lo que dice el buzón (solo hacia arriba).
  const sincronizadas = useRef(new Set<string>());
  useEffect(() => {
    if (!ordenes) return;
    for (const o of ordenes) {
      const h = hechas.get(o.id);
      if (o.estado !== 'activa' || h === undefined || h <= o.hecha) continue;
      const k = `${o.id}:${h}`;
      if (sincronizadas.current.has(k)) continue;
      sincronizadas.current.add(k);
      void supabase.from('orden').update(h >= o.cantidad ? { hecha: h, estado: 'hecha' } : { hecha: h }).eq('id', o.id).then((r) => { if (!r.error) void cargar(); });
    }
  }, [ordenes, hechas, cargar]);

  const avisosLista = useAvisosCompetencia(activas, datos, ahora);
  const avisos = useMemo(() => new Map(avisosLista.map((a) => [a.orden.id, a])), [avisosLista]);

  if (!sesion) return null;

  const terminadas = (ordenes ?? []).filter((o) => !activas.includes(o));
  const comprometido = oroComprometido(activas);

  return (
    <section>
      <h2>{tr('Órdenes')}</h2>
      <div className="nota">
        {tr('El addon nunca compra por encima del precio límite ni gasta más del tope de oro. Revisa la columna "Precio ahora": en ámbar, el mercado se ha movido fuera de tu límite. Las unidades hechas se calculan solas con lo que el addon lee del buzón del juego: no hace falta apuntar nada.')}
      </div>
      <div className="resumen-ordenes">
        <span>{trx('Oro comprometido en compras activas: {precio}', { precio: <b><Precio v={comprometido} /></b> })}</span>
        <span className="muted">{tr('{n} activas', { n: activas.length })}</span>
      </div>
      {error && <div className="error" role="alert">{error}</div>}
      {!ordenes && !error && <div className="cargando">{tr('Cargando órdenes...')}</div>}
      {ordenes && (
        <>
          <h3>{tr('Activas')}</h3>
          {activas.length === 0
            ? <p className="muted">{tr('No tienes órdenes activas. Crea una desde la ficha de un objeto o desde Oportunidades.')}</p>
            : <Tabla ordenes={activas} datos={datos} ahora={ahora} activas avisos={avisos} onCambio={cambiar} onEditar={editarOrden} hechas={hechas} />}
          <details className="terminadas">
            <summary>{tr('Terminadas ({n})', { n: terminadas.length })}</summary>
            {terminadas.length === 0
              ? <p className="muted">{tr('Ninguna todavía.')}</p>
              : <Tabla ordenes={terminadas} datos={datos} ahora={ahora} activas={false} onCambio={cambiar} onEditar={editarOrden} hechas={hechas} />}
          </details>
        </>
      )}
      <ClaveAddon />
    </section>
  );
}
