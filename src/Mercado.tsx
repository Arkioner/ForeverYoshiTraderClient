import { useMemo, useState, type ReactNode } from 'react';
import { useDatosCtx } from './contexto';
import { edadMs, fiabilidad, normalizar, oroDia, precioVentaMedio, tasaVenta, ventasDia } from './calculos';
import { Fiabilidad, NombreObjeto, Precio, PrecioMin, duracion, nombreObjeto, num, pct } from './formato';
import { CASAS, type CasaId, type Objeto, type Resumen } from './tipos';

interface Col {
  k: string;
  titulo: string;
  tip: string;
  extra?: boolean;
  izq?: boolean;
  valor: (r: Resumen, o: Objeto | undefined, ahora: number) => number | string | null;
  ver: (r: Resumen, o: Objeto | undefined, ahora: number) => ReactNode;
}

const NIVEL = { alta: 3, media: 2, baja: 1 };

const COLS: Col[] = [
  { k: 'objeto', titulo: 'Objeto', izq: true, tip: 'Nombre del objeto. Si aún no lo conocemos aparece como "Objeto #número".',
    valor: (r, o) => normalizar(nombreObjeto(r.item, o)), ver: (r, o) => <NombreObjeto id={r.item} objeto={o} /> },
  { k: 'precio_min', titulo: 'Precio mín', tip: 'El precio por unidad más barato que hay ahora en la subasta.',
    valor: (r) => r.precio_min, ver: (r) => <PrecioMin r={r} /> },
  { k: 'mediana', titulo: 'Mediana', tip: 'El precio "normal" ahora: la mitad de las unidades en venta cuestan menos y la otra mitad más.',
    valor: (r) => r.mediana, ver: (r) => <Precio v={r.mediana} /> },
  { k: 'listadas', titulo: 'En venta', tip: 'Unidades que hay a la venta ahora mismo.',
    valor: (r) => r.listadas, ver: (r) => num(r.listadas) },
  { k: 'ventasDia', titulo: 'Ventas/día', tip: 'Unidades que se venden de media cada día, según todas las horas de datos que tenemos.',
    valor: (r) => ventasDia(r), ver: (r) => num(ventasDia(r), 1) },
  { k: 'tasa', titulo: '% vendido', tip: 'De lo que termina (vendido, caducado o cancelado), qué parte se vende. Bajo = mucha gente publica y no vende.',
    valor: (r) => tasaVenta(r), ver: (r) => pct(tasaVenta(r)) },
  { k: 'oroDia', titulo: 'Oro/día', tip: 'Lo que ganaría un vendedor al día: ventas por día × precio medio de venta, menos la comisión de la casa.',
    valor: (r) => oroDia(r), ver: (r) => <Precio v={Math.round(oroDia(r))} /> },
  { k: 'fiab', titulo: 'Fiabilidad', tip: 'Cuánto te puedes fiar de las cifras de esta fila. Pasa el ratón por el punto para ver el motivo.',
    valor: (r) => NIVEL[fiabilidad(r).nivel], ver: (r) => <Fiabilidad r={r} /> },
  { k: 'edad', titulo: 'Edad', tip: 'Hace cuánto se actualizó el dato de este objeto. Más de 3 horas: no te fíes.',
    valor: (r, _o, a) => edadMs(r, a), ver: (r, _o, a) => duracion(edadMs(r, a)) },
  // extras
  { k: 'p25', titulo: 'p25', extra: true, tip: 'Precio por unidad por debajo del cual está el 25 % de lo que hay en venta.',
    valor: (r) => r.p25, ver: (r) => <Precio v={r.p25} /> },
  { k: 'profundidad', titulo: 'Profundidad', extra: true, tip: 'Unidades que puedes comprar a menos de un 10 % por encima del precio mínimo.',
    valor: (r) => r.profundidad, ver: (r) => num(r.profundidad) },
  { k: 'ofertas', titulo: 'Ofertas', extra: true, tip: 'Número de subastas distintas que hay ahora (una subasta puede tener varias unidades).',
    valor: (r) => r.ofertas, ver: (r) => num(r.ofertas) },
  { k: 'vend24', titulo: 'Vendidas 24 h', extra: true, tip: 'Unidades vendidas en las últimas 24 horas.',
    valor: (r) => r.vend_24h, ver: (r) => num(r.vend_24h) },
  { k: 'cad24', titulo: 'Caducadas 24 h', extra: true, tip: 'Unidades que terminaron sin venderse en las últimas 24 horas.',
    valor: (r) => r.cad_24h, ver: (r) => num(r.cad_24h) },
  { k: 'canc24', titulo: 'Canceladas 24 h', extra: true, tip: 'Unidades retiradas por su dueño en las últimas 24 horas.',
    valor: (r) => r.canc_24h, ver: (r) => num(r.canc_24h) },
  { k: 'pvm', titulo: 'Precio venta medio', extra: true, tip: 'Lo que se pagó de media por unidad en las ventas registradas.',
    valor: (r) => precioVentaMedio(r), ver: (r) => <Precio v={precioVentaMedio(r) === null ? null : Math.round(precioVentaMedio(r)!)} /> },
  { k: 'rango', titulo: 'Rango precio', extra: true, tip: 'Precio unitario más bajo y más alto al que se ha vendido en las últimas 24 horas.',
    valor: (r) => r.venta_min_24h, ver: (r) => r.venta_min_24h === null ? '-' : <><Precio v={r.venta_min_24h} /> - <Precio v={r.venta_max_24h} /></> },
  { k: 'vendedor', titulo: 'Vendedor', extra: true, tip: 'Lo que paga el vendedor del juego por este objeto.',
    valor: (_r, o) => o?.vendedor ?? null, ver: (_r, o) => <Precio v={o?.vendedor} /> },
];

const POR_PAGINA = 100;

export default function Mercado() {
  const { datos, ahora } = useDatosCtx();
  const [casa, setCasa] = useState<CasaId>(113);
  const [busca, setBusca] = useState('');
  const [clase, setClase] = useState('');
  const [minVentas, setMinVentas] = useState(0);
  const [soloFiable, setSoloFiable] = useState(true);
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
    return [...s].sort((a, b) => a.localeCompare(b, 'es'));
  }, [filasCasa, datos]);

  const filtradas = useMemo(() => {
    const q = normalizar(busca.trim());
    return filasCasa.filter((r) => {
      const o = datos.objetos.get(r.item);
      if (q && !normalizar(nombreObjeto(r.item, o)).includes(q) && !String(r.item).includes(q)) return false;
      if (clase && o?.clase !== clase) return false;
      if (sinBasura && o?.calidad === 'POOR') return false;
      if (minVentas > 0 && ventasDia(r) < minVentas) return false;
      if (soloFiable && fiabilidad(r).nivel === 'baja') return false;
      return true;
    });
  }, [filasCasa, datos, busca, clase, minVentas, soloFiable, sinBasura]);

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
      if (typeof a.v === 'string' || typeof b.v === 'string') return String(a.v).localeCompare(String(b.v), 'es') * dir;
      return (a.v - b.v) * dir;
    });
    return con.map((x) => x.r);
  }, [filtradas, colOrden, orden.desc, datos, ahora]);

  const paginas = Math.max(1, Math.ceil(ordenadas.length / POR_PAGINA));
  const pag = Math.min(pagina, paginas - 1);
  const visibles = ordenadas.slice(pag * POR_PAGINA, (pag + 1) * POR_PAGINA);

  const cambia = <T,>(set: (v: T) => void) => (v: T) => { set(v); setPagina(0); };
  const clicOrden = (k: string) => {
    setOrden((o) => (o.k === k ? { k, desc: !o.desc } : { k, desc: k !== 'objeto' }));
    setPagina(0);
  };

  return (
    <section>
      <h2>Mercado</h2>
      <div className="filtros">
        <label>Casa
          <span className="seg">
            {([113, 116] as CasaId[]).map((c) => (
              <button key={c} className={casa === c ? 'on' : ''} onClick={() => { setCasa(c); setClase(''); setPagina(0); }}>
                {CASAS[c].nombre}
              </button>
            ))}
          </span>
        </label>
        <label>Buscar (nombre o id)
          <input type="search" value={busca} placeholder="Ej. hierro, 2589" onChange={(e) => cambia(setBusca)(e.target.value)} />
        </label>
        <label>Clase
          <select value={clase} onChange={(e) => cambia(setClase)(e.target.value)}>
            <option value="">Todas</option>
            {clases.map((c) => <option key={c} value={c}>{c}</option>)}
          </select>
        </label>
        <label>Mínimo ventas/día
          <input type="number" min={0} step={0.5} value={minVentas} onChange={(e) => cambia(setMinVentas)(Math.max(0, Number(e.target.value) || 0))} />
        </label>
        <label className="check">
          <input type="checkbox" checked={soloFiable} onChange={(e) => cambia(setSoloFiable)(e.target.checked)} />
          Solo fiabilidad media o alta
        </label>
        <label className="check">
          <input type="checkbox" checked={sinBasura} onChange={(e) => cambia(setSinBasura)(e.target.checked)} />
          Ocultar basura (calidad POOR)
        </label>
        <button onClick={() => setVerExtras((v) => !v)}>Columnas {verExtras ? '▲' : '▼'}</button>
      </div>
      {verExtras && (
        <div className="cols-menu">
          {COLS.filter((c) => c.extra).map((c) => (
            <label key={c.k} title={c.tip}>
              <input type="checkbox" checked={!!extrasOn[c.k]} onChange={(e) => setExtrasOn((m) => ({ ...m, [c.k]: e.target.checked }))} />
              {c.titulo}
            </label>
          ))}
        </div>
      )}
      <div className="pie-tabla">
        <span>{num(ordenadas.length)} objetos</span>
      </div>
      <div className="tabla-caja">
        <table>
          <thead>
            <tr>
              {colsVisibles.map((c) => (
                <th key={c.k} title={c.tip} className={`orden ${c.izq ? 'izq' : ''} ${orden.k === c.k ? 'activa' : ''}`} onClick={() => clicOrden(c.k)}>
                  {c.titulo}{orden.k === c.k ? (orden.desc ? ' ▼' : ' ▲') : ''}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {visibles.map((r) => {
              const o = datos.objetos.get(r.item);
              return (
                <tr key={r.item} onClick={() => { window.location.hash = `#objeto/${r.item}`; }}>
                  {colsVisibles.map((c) => <td key={c.k} className={c.izq ? 'izq' : ''}>{c.ver(r, o, ahora)}</td>)}
                </tr>
              );
            })}
            {visibles.length === 0 && (
              <tr><td colSpan={colsVisibles.length} className="izq muted">Ningún objeto cumple los filtros. Prueba a quitar "Solo fiabilidad media o alta".</td></tr>
            )}
          </tbody>
        </table>
      </div>
      <div className="pie-tabla">
        <span>Página {pag + 1} de {paginas}</span>
        <span>
          <button disabled={pag === 0} onClick={() => setPagina(pag - 1)}>Anterior</button>{' '}
          <button disabled={pag >= paginas - 1} onClick={() => setPagina(pag + 1)}>Siguiente</button>
        </span>
      </div>
    </section>
  );
}
