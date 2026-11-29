import { useCallback, useEffect, useMemo, useState } from 'react';
import { useSesion } from './contexto';
import { supabase, type Datos } from './datos';
import BuscadorObjeto from './BuscadorObjeto';
import EntradaPrecio from './EntradaPrecio';
import { RECETAS_ALQUIMIA } from './fabricar';
import { NombreObjeto, Precio, horaMadrid, num, pct } from './formato';
import { calcularResultados, ultimosDias } from './resultados';
import BalanceBuzon from './BalanceBuzon';
import Tandas, { type CtxTandas } from './TandasFabricacion';
import { referenciasDeposito } from './balance';
import { asignar, type Tanda } from './tandas';
import { asignarManual, cargarManuales, cargarTandas, enlazarFijadoAntiguo } from './tandasDatos';
import { CASAS, CASA_IDS, type Buzon, type CasaId, type Lado, type Movimiento } from './tipos';
import { tr } from './i18n';

function aLocal(d: Date): string {
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`;
}

function FormMovimiento({ datos, onCerrar, onGuardado }: { datos: Datos; onCerrar: () => void; onGuardado: () => void }) {
  const [item, setItem] = useState<number | null>(null);
  const [casa, setCasa] = useState<CasaId | 0>(113); // 0 = vendedor
  const [lado, setLado] = useState<Lado>('vender');
  const [cantidad, setCantidad] = useState('1');
  const [precio, setPrecio] = useState(0);
  const [fecha, setFecha] = useState(() => aLocal(new Date()));
  const [nota, setNota] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [guardando, setGuardando] = useState(false);
  const cant = Math.floor(Number(cantidad) || 0);
  const t = new Date(fecha);
  const valido = item !== null && cant >= 1 && precio >= 0 && !isNaN(t.getTime()) && nota.length <= 200;

  const guardar = async () => {
    if (item === null) return;
    setGuardando(true);
    setError(null);
    const r = await supabase.from('movimiento').insert({ item, casa: casa === 0 ? null : casa, lado, cantidad: cant, precio, t: t.toISOString(), nota: nota.trim() || null });
    setGuardando(false);
    if (r.error) setError(r.error.message);
    else onGuardado();
  };

  return (
    <div className="fondo-modal" onMouseDown={(e) => { if (e.target === e.currentTarget) onCerrar(); }}>
      <div className="modal" role="dialog" aria-label={tr('Apuntar compra o venta')}>
        <h2>{tr('Apuntar compra o venta')}</h2>
        <BuscadorObjeto datos={datos} valor={item} onElegir={setItem} />
        <div className="fila-campos">
          <label className="campo">{tr('Operación')}
            <select value={lado} onChange={(e) => setLado(e.target.value as Lado)}>
              <option value="comprar">{tr('Compra')}</option>
              <option value="vender">{tr('Venta')}</option>
            </select>
          </label>
          <label className="campo">{tr('Dónde')}
            <select value={casa} onChange={(e) => setCasa(Number(e.target.value) as CasaId | 0)}>
              {CASA_IDS.map((c) => <option key={c} value={c}>{CASAS[c].nombre}</option>)}
              <option value={0}>{tr('Vendedor')}</option>
            </select>
          </label>
          <label className="campo">{tr('Cantidad')}
            <input type="number" min={1} value={cantidad} onChange={(e) => setCantidad(e.target.value)} />
          </label>
        </div>
        <EntradaPrecio inicial={0} onCambio={setPrecio} etiqueta={tr('Precio por unidad (antes de comisión)')} />
        <label className="campo">{tr('Fecha y hora')}
          <input type="datetime-local" value={fecha} onChange={(e) => setFecha(e.target.value)} />
        </label>
        <label className="campo">{tr('Nota (opcional)')}
          <input type="text" maxLength={200} value={nota} onChange={(e) => setNota(e.target.value)} />
        </label>
        {error && <div className="error">{tr('No se pudo guardar: {error}', { error })}</div>}
        <div className="modal-pie">
          <button onClick={onCerrar}>{tr('Cancelar')}</button>
          <button className="primario" onClick={guardar} disabled={guardando || !valido}>{guardando ? tr('Guardando...') : tr('Guardar')}</button>
        </div>
      </div>
    </div>
  );
}

function Barras({ dias, valores }: { dias: string[]; valores: number[] }) {
  const W = 700, H = 200, ml = 8, mb = 26, mt = 14;
  const max = Math.max(1, ...valores.map(Math.abs));
  const hay = valores.some((v) => v < 0);
  const base = hay ? mt + (H - mt - mb) / 2 : H - mb;
  const escala = (hay ? (H - mt - mb) / 2 : H - mb - mt) / max;
  const ancho = (W - ml * 2) / dias.length;
  return (
    <div className="barras-caja">
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={tr('Beneficio por día de los últimos 14 días')}>
        <line x1={ml} x2={W - ml} y1={base} y2={base} stroke="var(--borde)" />
        {valores.map((v, i) => {
          const h = Math.abs(v) * escala;
          const x = ml + i * ancho + ancho * 0.15;
          const y = v >= 0 ? base - h : base;
          return (
            <g key={dias[i]}>
              <rect x={x} y={y} width={ancho * 0.7} height={Math.max(v !== 0 ? 1 : 0, h)} className={v >= 0 ? 'pos-b' : 'neg-b'}>
                <title>{tr('{dia}: {n} oro', { dia: dias[i], n: `${v >= 0 ? '' : '-'}${Math.abs(Math.round(v / 100)) / 100}` })}</title>
              </rect>
              <text x={x + ancho * 0.35} y={H - 8} textAnchor="middle">{dias[i].slice(8)}/{dias[i].slice(5, 7)}</text>
            </g>
          );
        })}
      </svg>
    </div>
  );
}

export default function Resultados({ datos, ahora }: { datos: Datos | null; ahora: number }) {
  const { sesion } = useSesion();
  const [movs, setMovs] = useState<Movimiento[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [formAbierto, setFormAbierto] = useState(false);
  const [buzon, setBuzon] = useState<Buzon[] | null>(null);
  const [errorBuzon, setErrorBuzon] = useState<string | null>(null);
  const uid = sesion?.user.id;

  const cargar = useCallback(async () => {
    const r = await supabase.from('movimiento').select('*').order('t', { ascending: false }).limit(5000);
    if (r.error) setError(r.error.message);
    else { setError(null); setMovs((r.data ?? []) as Movimiento[]); }
  }, []);
  useEffect(() => { if (uid) void cargar(); else setMovs(null); }, [uid, cargar]);
  const [versionBuzon, setVersionBuzon] = useState(0);
  useEffect(() => {
    if (!uid) { setBuzon(null); return; }
    let vivo = true;
    void supabase.from('buzon').select('*').order('t', { ascending: false }).limit(5000).then((r) => {
      if (!vivo) return;
      if (r.error) setErrorBuzon(r.error.message);
      else { setErrorBuzon(null); setBuzon((r.data ?? []) as Buzon[]); }
    });
    return () => { vivo = false; };
  }, [uid, versionBuzon]);

  // Tandas de fabricación y asignaciones hechas a mano
  const [tandas, setTandas] = useState<Tanda[] | null>(null);
  const [manuales, setManuales] = useState<Map<number, number | null>>(new Map());
  const [errorTandas, setErrorTandas] = useState<string | null>(null);
  const [versionTandas, setVersionTandas] = useState(0);
  useEffect(() => {
    if (!uid) { setTandas(null); return; }
    let vivo = true;
    void (async () => {
      try {
        const [t, m] = await Promise.all([cargarTandas(), cargarManuales()]);
        if (!vivo) return;
        setErrorTandas(null); setTandas(t); setManuales(m);
      } catch (e) {
        if (vivo) setErrorTandas(e instanceof Error ? e.message : String(e));
      }
    })();
    return () => { vivo = false; };
  }, [uid, versionTandas]);
  // Un plan fijado antes de que existieran las tandas crea la suya al abrir Resultados.
  useEffect(() => {
    if (uid && datos) void enlazarFijadoAntiguo(datos, Date.now()).then((creada) => { if (creada) setVersionTandas((v) => v + 1); });
  }, [uid, datos]);
  const idPorNombre = useMemo(() => {
    const m = new Map<string, number>();
    if (datos) for (const o of datos.objetos.values()) {
      if (o.nombre) m.set(o.nombre.trim().toLowerCase(), o.id);
      if (o.nombre_en) m.set(o.nombre_en.trim().toLowerCase(), o.id);
    }
    return (n: string) => m.get(n.trim().toLowerCase()) ?? null;
  }, [datos]);
  const asig = useMemo(() => (tandas && (buzon || errorBuzon) ? asignar(tandas, buzon ?? [], manuales, idPorNombre) : null), [tandas, buzon, errorBuzon, manuales, idPorNombre]);
  const ctxTandas = useMemo<CtxTandas | null>(() => (tandas && asig ? {
    tandas, asig, manuales,
    asignar: async (id, v) => {
      if (!uid) return;
      await asignarManual(uid, id, v);
      setManuales((m) => { const n = new Map(m); if (v === 'auto') n.delete(id); else n.set(id, v === 'ninguna' ? null : v); return n; });
    },
  } : null), [tandas, asig, manuales, uid]);
  const estimar = useMemo(() => referenciasDeposito(buzon ?? []), [buzon]);
  const recargarTandas = useCallback(() => setVersionTandas((v) => v + 1), []);

  const res = useMemo(() => {
    if (!movs || !datos) return null;
    const vendedor: Record<string, number> = { ...RECETAS_ALQUIMIA.vendedor };
    for (const v of datos.vendedorItems.values()) vendedor[String(v.item)] = v.precio;
    return calcularResultados(movs, RECETAS_ALQUIMIA.recetas, vendedor, ahora);
  }, [movs, datos, ahora]);

  const borrar = async (id: number) => {
    if (!window.confirm(tr('¿Borrar este movimiento?'))) return;
    const r = await supabase.from('movimiento').delete().eq('id', id);
    if (r.error) setError(r.error.message); else void cargar();
  };

  if (!sesion) return null;
  const dias = ultimosDias(ahora, 14);

  return (
    <section>
      <h2>{tr('Resultados')}</h2>
      <Tandas ctx={ctxTandas} datos={datos} cargando={(!tandas || !ctxTandas) && !errorTandas} error={errorTandas} estimar={estimar} onRecargar={recargarTandas} />
      <BalanceBuzon ctxTandas={ctxTandas} buzon={buzon} datos={datos} ahora={ahora} error={errorBuzon} onRecargar={() => setVersionBuzon((v) => v + 1)} />
      <h3 style={{ marginTop: 22 }}>{tr('Apuntes a mano')}</h3>
      <div className="nota">
        {tr('Apunta lo que compras y vendes de verdad (desde Órdenes con "Marcar hecha", o a mano) y aquí verás cuánto ganas. El coste es la media ponderada de tus compras anteriores del objeto; las pociones fabricadas usan el coste de sus materiales.')}
      </div>
      <p><button className="primario" onClick={() => setFormAbierto(true)} disabled={!datos}>{tr('Apuntar compra/venta')}</button></p>
      {error && <div className="error" role="alert">{error}</div>}
      {(!movs || !datos) && !error && <div className="cargando">{tr('Cargando...')}</div>}
      {res && datos && movs && (
        <>
          <div className="tarjetas">
            <div className="tarjeta"><div className="muted">{tr('Oro ganado hoy')}</div><div className="valor"><Precio v={Math.round(res.hoy)} /></div></div>
            <div className="tarjeta"><div className="muted">{tr('Últimos 7 días')}</div><div className="valor"><Precio v={Math.round(res.dias7)} /></div></div>
            <div className="tarjeta"><div className="muted">{tr('Total')}</div><div className="valor"><Precio v={Math.round(res.total)} /></div></div>
            <div className="tarjeta" title={tr('Compras que aún no se han vendido ni consumido en una fabricación, a su coste medio.')}><div className="muted">{tr('Invertido en existencias')}</div><div className="valor"><Precio v={Math.round(res.invertido)} /></div></div>
          </div>

          <div className="tarjeta">
            <h3>{tr('Beneficio por día (14 días, hora de Madrid)')}</h3>
            <Barras dias={dias} valores={dias.map((d) => res.porDia.get(d) ?? 0)} />
          </div>

          <h3>{tr('Por objeto')}</h3>
          {res.filas.length === 0 ? <p className="muted">{tr('Todavía no hay movimientos apuntados.')}</p> : (
            <div className="tabla-caja">
              <table className="sinclic">
                <thead>
                  <tr>
                    <th className="izq">{tr('Objeto')}</th><th>{tr('Comprado')}</th><th>{tr('Vendido')}</th>
                    <th title={tr('Coste medio ponderado de las compras apuntadas.')}>{tr('Coste medio')}</th>
                    <th title={tr('Precio medio de venta por unidad tras la comisión de la casa.')}>{tr('Venta media neta')}</th>
                    <th>{tr('Beneficio')}</th>
                    <th title={tr('Beneficio dividido entre el coste de lo vendido.')}>{tr('Margen')}</th>
                  </tr>
                </thead>
                <tbody>
                  {res.filas.map((f) => (
                    <tr key={f.item}>
                      <td className="izq">
                        <NombreObjeto id={f.item} objeto={datos.objetos.get(f.item)} />
                        {f.incompleto && <span className="ambar" title={tr('Hay ventas sin compras apuntadas del objeto ni de todos sus materiales: el beneficio puede estar inflado.')}> {tr('· coste incompleto')}</span>}
                      </td>
                      <td>{num(f.comprado)}</td>
                      <td>{num(f.vendido)}</td>
                      <td>{f.costeMedio === null ? <span className="muted">-</span> : <Precio v={Math.round(f.costeMedio)} />}</td>
                      <td>{f.ventaMediaNeta === null ? <span className="muted">-</span> : <Precio v={Math.round(f.ventaMediaNeta)} />}</td>
                      <td className={f.beneficio >= 0 ? 'pos' : 'neg'}><Precio v={Math.round(f.beneficio)} /></td>
                      <td>{pct(f.margen)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          <h3 style={{ marginTop: 18 }}>{tr('Movimientos recientes')}</h3>
          <div className="tabla-caja">
            <table className="sinclic">
              <thead>
                <tr><th className="izq">{tr('Fecha')}</th><th className="izq">{tr('Objeto')}</th><th className="izq">{tr('Operación')}</th><th className="izq">{tr('Dónde')}</th><th>{tr('Cantidad')}</th><th>{tr('Precio/u')}</th><th className="izq">{tr('Nota')}</th><th></th></tr>
              </thead>
              <tbody>
                {movs.slice(0, 50).map((m) => (
                  <tr key={m.id}>
                    <td className="izq">{horaMadrid.format(new Date(m.t))}</td>
                    <td className="izq"><NombreObjeto id={m.item} objeto={datos.objetos.get(m.item)} /></td>
                    <td className="izq">{m.lado === 'comprar' ? tr('Compra') : tr('Venta')}</td>
                    <td className="izq">{m.casa === null ? tr('Vendedor') : CASAS[m.casa].nombre}</td>
                    <td>{num(m.cantidad)}</td>
                    <td><Precio v={m.precio} /></td>
                    <td className="izq muted">{m.nota ?? ''}</td>
                    <td><button className="peligro" onClick={() => void borrar(m.id)}>{tr('Borrar')}</button></td>
                  </tr>
                ))}
                {movs.length === 0 && <tr><td colSpan={8} className="izq muted">{tr('Sin movimientos.')}</td></tr>}
              </tbody>
            </table>
          </div>
        </>
      )}
      {formAbierto && datos && <FormMovimiento datos={datos} onCerrar={() => setFormAbierto(false)} onGuardado={() => { setFormAbierto(false); void cargar(); }} />}
    </section>
  );
}
