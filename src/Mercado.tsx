import { useMemo, useState, type ReactNode } from 'react';
import { useDatosCtx } from './contexto';
import { coincideNombre, edadMs, fiabilidad, normalizar, oroDia, precioVentaMedio, tasaVenta, ventasDia } from './calculos';
import { Fiabilidad, NombreObjeto, Precio, PrecioMin, duracion, nombreObjeto, num, pct, ventasTxt } from './formato';
import { CASAS, type CasaId, type Objeto, type Resumen } from './tipos';
import { Chispa, useChispas, type FilaChispa } from './Chispa';
import Estrella from './Estrella';
import { DetalleMovil, SelectorOrden, TarjetaMovil, useEsMovil } from './movil';
import { useSesion } from './contexto';
import Ayuda from './Ayuda';
import { ParaQueCelda } from './ParaQue';
import { IconoNota } from './notas';
import { T, comparar, tr } from './i18n';
import type { ClaveGlosario } from './glosario';

interface Col {
  k: string;
  titulo: string;
  tip: string;
  extra?: boolean;
  izq?: boolean;
  valor: (r: Resumen, o: Objeto | undefined, ahora: number) => number | string | null;
  ver: (r: Resumen, o: Objeto | undefined, ahora: number, chispa: FilaChispa | null | undefined) => ReactNode;
  /** no se puede ordenar por esta columna */
  sinOrden?: boolean;
  ayuda?: ClaveGlosario;
}

const NIVEL = { alta: 3, media: 2, baja: 1 };

const COLS: Col[] = [
  { k: 'objeto', titulo: T('Objeto'), izq: true, tip: T('Nombre del objeto. Si aún no lo conocemos aparece como "Objeto #número".'),
    valor: (r, o) => normalizar(nombreObjeto(r.item, o)), ver: (r, o) => <><Estrella item={r.item} /><NombreObjeto id={r.item} objeto={o} /><IconoNota id={r.item} /></> },
  { k: 'precio_min', titulo: T('Precio mín'), ayuda: 'precioMin', tip: T('El precio por unidad más barato que hay ahora en la subasta.'),
    valor: (r) => r.precio_min, ver: (r) => <PrecioMin r={r} /> },
  { k: 'chispa', titulo: T('24 h'), sinOrden: true, tip: T('Precio mínimo de las últimas 24 horas. El punto es el precio de ahora: verde si está en el tercio bajo del rango, rojo si en el alto, gris si en medio.'),
    valor: () => null, ver: (r, _o, a, ch) => <Chispa fila={ch} actual={r.precio_min} ahora={a} /> },
  { k: 'mediana', titulo: T('Mediana'), ayuda: 'mediana', tip: T('El precio "normal" ahora: la mitad de las unidades en venta cuestan menos y la otra mitad más.'),
    valor: (r) => r.mediana, ver: (r) => <Precio v={r.mediana} /> },
  { k: 'listadas', titulo: T('En venta'), ayuda: 'enVenta', tip: T('Unidades que hay a la venta ahora mismo.'),
    valor: (r) => r.listadas, ver: (r) => num(r.listadas) },
  { k: 'ventasDia', titulo: T('Ventas/día'), ayuda: 'ventasDia', tip: T('Unidades que se venden de media cada día, según todas las horas de datos que tenemos.'),
    valor: (r) => ventasDia(r), ver: (r) => ventasTxt(ventasDia(r)) },
  { k: 'tasa', titulo: T('% vendido'), ayuda: 'tasa', tip: T('De lo que termina (vendido, caducado o cancelado), qué parte se vende. Bajo = mucha gente publica y no vende.'),
    valor: (r) => tasaVenta(r), ver: (r) => pct(tasaVenta(r)) },
  { k: 'oroDia', titulo: T('Oro/día'), ayuda: 'oroDia', tip: T('Lo que ganaría un vendedor al día: ventas por día × precio medio de venta, menos la comisión de la casa.'),
    valor: (r) => oroDia(r), ver: (r) => <Precio v={Math.round(oroDia(r))} /> },
  { k: 'fiab', titulo: T('Fiabilidad'), ayuda: 'fiabilidad', tip: T('Cuánto te puedes fiar de las cifras de esta fila. Pasa el ratón por el punto para ver el motivo.'),
    valor: (r) => NIVEL[fiabilidad(r).nivel], ver: (r) => <Fiabilidad r={r} /> },
  { k: 'edad', titulo: T('Edad'), ayuda: 'edad', tip: T('Hace cuánto se actualizó el dato de este objeto. Más de 3 horas: no te fíes.'),
    valor: (r, _o, a) => edadMs(r, a), ver: (r, _o, a) => duracion(edadMs(r, a)) },
  // extras
  { k: 'p25', titulo: T('p25'), extra: true, tip: T('Precio por unidad por debajo del cual está el 25 % de lo que hay en venta.'),
    valor: (r) => r.p25, ver: (r) => <Precio v={r.p25} /> },
  { k: 'profundidad', titulo: T('Profundidad'), extra: true, ayuda: 'profundidad', tip: T('Unidades que puedes comprar a menos de un 10 % por encima del precio mínimo.'),
    valor: (r) => r.profundidad, ver: (r) => num(r.profundidad) },
  { k: 'ofertas', titulo: T('Ofertas'), extra: true, tip: T('Número de subastas distintas que hay ahora (una subasta puede tener varias unidades).'),
    valor: (r) => r.ofertas, ver: (r) => num(r.ofertas) },
  { k: 'vend24', titulo: T('Vendidas 24 h'), extra: true, tip: T('Unidades vendidas en las últimas 24 horas.'),
    valor: (r) => r.vend_24h, ver: (r) => num(r.vend_24h) },
  { k: 'cad24', titulo: T('Caducadas 24 h'), extra: true, tip: T('Unidades que terminaron sin venderse en las últimas 24 horas.'),
    valor: (r) => r.cad_24h, ver: (r) => num(r.cad_24h) },
  { k: 'canc24', titulo: T('Canceladas 24 h'), extra: true, tip: T('Unidades retiradas por su dueño en las últimas 24 horas.'),
    valor: (r) => r.canc_24h, ver: (r) => num(r.canc_24h) },
  { k: 'pvm', titulo: T('Precio venta medio'), extra: true, ayuda: 'precioVentaMedio', tip: T('Lo que se pagó de media por unidad en las ventas registradas.'),
    valor: (r) => precioVentaMedio(r), ver: (r) => <Precio v={precioVentaMedio(r) === null ? null : Math.round(precioVentaMedio(r)!)} /> },
  { k: 'rango', titulo: T('Rango precio'), extra: true, tip: T('Precio unitario más bajo y más alto al que se ha vendido en las últimas 24 horas.'),
    valor: (r) => r.venta_min_24h, ver: (r) => r.venta_min_24h === null ? '-' : <><Precio v={r.venta_min_24h} /> - <Precio v={r.venta_max_24h} /></> },
  { k: 'paraque', titulo: T('Para qué'), extra: true, sinOrden: true, izq: true, tip: T('Producto que más material de este objeto consume al día, según lo que se vende. Se calcula solo si activas la columna.'),
    valor: () => null, ver: (r) => <ParaQueCelda id={r.item} /> },
  { k: 'vendedor', titulo: T('Vendedor'), extra: true, tip: T('Lo que paga el vendedor del juego por este objeto.'),
    valor: (_r, o) => o?.vendedor ?? null, ver: (_r, o) => <Precio v={o?.vendedor} /> },
];

const POR_PAGINA = 100;

export default function Mercado({ activo }: { activo: boolean }) {
  const { datos, ahora } = useDatosCtx();
  const [casa, setCasa] = useState<CasaId>(113);
  const [busca, setBusca] = useState('');
  const [clase, setClase] = useState('');
  const [minVentas, setMinVentas] = useState(0);
  const [soloFiable, setSoloFiable] = useState(true);
  const [soloFavoritos, setSoloFavoritos] = useState(false);
  const movil = useEsMovil();
  const { vigilados } = useSesion();
  const [sinBasura, setSinBasura] = useState(false);
  const [orden, setOrden] = useState<{ k: string; desc: boolean }>({ k: 'oroDia', desc: true });
  const [pagina, setPagina] = useState(0);
  const [verExtras, setVerExtras] = useState(false);
  const [extrasOn, setExtrasOn] = useState<Record<string, boolean>>({});

  const filasCasa = useMemo(() => datos.resumen.filter((r) => r.casa === casa), [datos, casa]);
  const clases = useMemo(() => {
    const s = new Set<string>();
    for (const r of filasCasa) {
      const c = datos.objetos.get(r.item)?.clase;
      if (c) s.add(c);
    }
    return [...s].sort(comparar);
  }, [filasCasa, datos]);

  const filtradas = useMemo(() => {
    const q = normalizar(busca.trim());
    const favs = new Set(vigilados.map((v) => v.item));
    return filasCasa.filter((r) => {
      if (soloFavoritos && !favs.has(r.item)) return false;
      const o = datos.objetos.get(r.item);
      if (q && !coincideNombre(o, q) && !String(r.item).includes(q)) return false;
      if (clase && o?.clase !== clase) return false;
      if (sinBasura && o?.calidad === 'POOR') return false;
      if (minVentas > 0 && ventasDia(r) < minVentas) return false;
      if (soloFiable && fiabilidad(r).nivel === 'baja') return false;
      return true;
    });
  }, [filasCasa, datos, busca, clase, minVentas, soloFiable, sinBasura, soloFavoritos, vigilados]);

  const colsVisibles = COLS.filter((c) => !c.extra || extrasOn[c.k]);
  const colOrden = COLS.find((c) => c.k === orden.k) ?? COLS[0];

  const ordenadas = useMemo(() => {
    const f = colOrden.valor;
    const dir = orden.desc ? -1 : 1;
    const con = filtradas.map((r) => ({ r, v: f(r, datos.objetos.get(r.item), ahora) }));
    con.sort((a, b) => {
      if (a.v === null && b.v === null) return 0;
      if (a.v === null) return 1;
      if (b.v === null) return -1;
      if (typeof a.v === 'string' || typeof b.v === 'string') return comparar(String(a.v), String(b.v)) * dir;
      return (a.v - b.v) * dir;
    });
    return con.map((x) => x.r);
  }, [filtradas, colOrden, orden.desc, datos, ahora]);

  const paginas = Math.max(1, Math.ceil(ordenadas.length / POR_PAGINA));
  const pag = Math.min(pagina, paginas - 1);
  const visibles = ordenadas.slice(pag * POR_PAGINA, (pag + 1) * POR_PAGINA);

  const idsVisibles = useMemo(() => visibles.map((r) => r.item), [visibles]);
  const chispaDe = useChispas(casa, idsVisibles, activo);

  const cambia = <T,>(set: (v: T) => void) => (v: T) => { set(v); setPagina(0); };
  const clicOrden = (k: string) => {
    if (COLS.find((c) => c.k === k)?.sinOrden) return;
    setOrden((o) => (o.k === k ? { k, desc: !o.desc } : { k, desc: k !== 'objeto' }));
    setPagina(0);
  };

  return (
    <section>
      <h2>{tr('Mercado')}</h2>
      <div className="filtros">
        <label>{tr('Casa')}
          <span className="seg">
            {([113, 116] as CasaId[]).map((c) => (
              <button key={c} className={casa === c ? 'on' : ''} onClick={() => { setCasa(c); setClase(''); setPagina(0); }}>
                {CASAS[c].nombre}
              </button>
            ))}
          </span>
        </label>
        <label>{tr('Buscar (nombre o id)')}
          <input type="search" value={busca} placeholder={tr('Ej. hierro, 2589')} onChange={(e) => cambia(setBusca)(e.target.value)} />
        </label>
        <label>{tr('Clase')}
          <select value={clase} onChange={(e) => cambia(setClase)(e.target.value)}>
            <option value="">{tr('Todas')}</option>
            {clases.map((c) => <option key={c} value={c}>{tr(c)}</option>)}
          </select>
        </label>
        <label>{tr('Mínimo ventas/día')}
          <input type="number" min={0} step={0.5} value={minVentas} onChange={(e) => cambia(setMinVentas)(Math.max(0, Number(e.target.value) || 0))} />
        </label>
        <label className="check">
          <input type="checkbox" checked={soloFiable} onChange={(e) => cambia(setSoloFiable)(e.target.checked)} />
          {tr('Solo fiabilidad media o alta')}
        </label>
        <label className="check">
          <input type="checkbox" checked={sinBasura} onChange={(e) => cambia(setSinBasura)(e.target.checked)} />
          {tr('Ocultar basura (calidad POOR)')}
        </label>
        <label className="check">
          <input type="checkbox" checked={soloFavoritos} onChange={(e) => cambia(setSoloFavoritos)(e.target.checked)} />
          {tr('Solo favoritos')}
        </label>
        <button onClick={() => setVerExtras((v) => !v)}>{tr('Columnas')} {verExtras ? '▲' : '▼'}</button>
      </div>
      {verExtras && (
        <div className="cols-menu">
          {COLS.filter((c) => c.extra).map((c) => (
            <label key={c.k} title={tr(c.tip)}>
              <input type="checkbox" checked={!!extrasOn[c.k]} onChange={(e) => setExtrasOn((m) => ({ ...m, [c.k]: e.target.checked }))} />
              {tr(c.titulo)}
            </label>
          ))}
        </div>
      )}
      <div className="pie-tabla">
        <span>{tr('{n} objetos', { n: num(ordenadas.length) })}</span>
      </div>
      {movil && (
        <SelectorOrden opciones={colsVisibles.filter((c) => !c.sinOrden)} k={orden.k} desc={orden.desc}
          onCambio={(k) => { setOrden({ k, desc: k !== 'objeto' }); setPagina(0); }}
          onDir={() => { setOrden((o) => ({ ...o, desc: !o.desc })); setPagina(0); }} />
      )}
      {movil ? (
        <div>
          {visibles.map((r) => {
            const o = datos.objetos.get(r.item);
            const ver = (k: string) => COLS.find((c) => c.k === k)!.ver(r, o, ahora, chispaDe(r.item));
            const ya = ['objeto', 'precio_min', 'chispa', 'ventasDia', 'oroDia', 'fiab'];
            return (
              <TarjetaMovil key={r.item}
                titulo={<><Estrella item={r.item} /><a href={`#objeto/${r.item}`} className="enlace-objeto"><NombreObjeto id={r.item} objeto={o} /></a></>}
                cifras={[
                  { etiqueta: tr('Precio mín'), valor: ver('precio_min') },
                  { etiqueta: tr('Ventas/día'), valor: ver('ventasDia') },
                  { etiqueta: tr('Oro/día'), valor: ver('oroDia') },
                ]}
                extra={<>{ver('chispa')} {ver('fiab')}</>}
                detalle={<DetalleMovil filas={colsVisibles.filter((c) => !ya.includes(c.k)).map((c) => ({ etiqueta: tr(c.titulo), valor: c.ver(r, o, ahora, undefined) }))} />}
              />
            );
          })}
          {visibles.length === 0 && <p className="muted">{tr('Ningún objeto cumple los filtros. Prueba a quitar "Solo fiabilidad media o alta".')}</p>}
        </div>
      ) : (
      <div className="tabla-caja">
        <table>
          <thead>
            <tr>
              {colsVisibles.map((c) => (
                <th key={c.k} title={c.ayuda ? undefined : tr(c.tip)} className={`${c.sinOrden ? '' : 'orden'} ${c.izq ? 'izq' : ''} ${orden.k === c.k ? 'activa' : ''}`} onClick={() => clicOrden(c.k)}>
                  {tr(c.titulo)}{orden.k === c.k ? (orden.desc ? ' ▼' : ' ▲') : ''}{c.ayuda && <> <Ayuda t={c.ayuda} /></>}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {visibles.map((r) => {
              const o = datos.objetos.get(r.item);
              return (
                <tr key={r.item} onClick={() => { window.location.hash = `#objeto/${r.item}`; }}>
                  {colsVisibles.map((c) => <td key={c.k} className={c.izq ? 'izq' : ''}>{c.ver(r, o, ahora, chispaDe(r.item))}</td>)}
                </tr>
              );
            })}
            {visibles.length === 0 && (
              <tr><td colSpan={colsVisibles.length} className="izq muted">{tr('Ningún objeto cumple los filtros. Prueba a quitar "Solo fiabilidad media o alta".')}</td></tr>
            )}
          </tbody>
        </table>
      </div>
      )}
      <div className="pie-tabla">
        <span>{tr('Página {a} de {b}', { a: pag + 1, b: paginas })}</span>
        <span>
          <button disabled={pag === 0} onClick={() => setPagina(pag - 1)}>{tr('Anterior')}</button>{' '}
          <button disabled={pag >= paginas - 1} onClick={() => setPagina(pag + 1)}>{tr('Siguiente')}</button>
        </span>
      </div>
    </section>
  );
}
