import { useMemo, useState } from 'react';
import { arbitraje, capacidadVentaDia, edadMs, fiabilidad, precioMaximoCompra, precioVentaMedio } from './calculos';
import { useSesion } from './contexto';
import { supabase, type Datos } from './datos';
import { NombreObjeto, num, unas, unasVentas, partesPrecio, precioTexto } from './formato';
import { ventasDia } from './calculos';
import { CASAS, CASA_IDS, type CasaId, type Lado, type Orden, type ParamsOrden } from './tipos';
import { T, tr, useIdioma } from './i18n';

const TOPE_ORO_AVISO = 10_000_000; // 1000 oro en cobre
const HORAS = [
  [12, T('12 horas')],
  [24, T('24 horas')],
  [48, T('2 días')],
  [168, T('7 días')],
] as const;

function otraCasa(c: CasaId): CasaId {
  return c === 113 ? 116 : 113;
}

/** Precio y cantidad por defecto para una casa y un lado. */
function defectos(datos: Datos, item: number, casa: CasaId, lado: Lado): { precio: number; cantidad: number } {
  const filas = { 113: datos.porCasa.get(113)?.get(item), 116: datos.porCasa.get(116)?.get(item) };
  const r = filas[casa];
  const apilable = datos.objetos.get(item)?.apilable ?? (filas[113]?.tipo === 'c' || filas[116]?.tipo === 'c');
  if (lado === 'comprar') {
    const max = precioMaximoCompra(filas, !!apilable);
    const cands = [max ? Math.floor(max.precio) : null, r?.precio_min ?? null].filter((x): x is number => x !== null && x > 0);
    const precio = cands.length ? Math.min(...cands) : 0;
    const arb = arbitraje(r, filas[otraCasa(casa)], !!apilable);
    const sugeridas = arb && arb.unidades >= 1 ? arb.unidades : 1;
    return { precio, cantidad: Math.max(1, Math.min(sugeridas, apilable ? 200 : 5)) };
  }
  const medio = r ? precioVentaMedio(r) : null;
  const precio = Math.max(medio ?? 0, r?.precio_min ?? 0);
  return { precio: Math.round(precio), cantidad: 1 };
}

interface Props {
  datos: Datos;
  ahora: number;
  params?: ParamsOrden;
  editar?: Orden;
  onCerrar: () => void;
  onGuardada: () => void;
}

export default function FormOrden({ datos, ahora, params, editar, onCerrar, onGuardada }: Props) {
  const { sesion } = useSesion();
  const item = editar?.item ?? params!.item;
  const [casa, setCasa] = useState<CasaId>(editar?.casa ?? params!.casa);
  const [lado, setLado] = useState<Lado>(editar?.lado ?? params!.lado);
  const ini = editar ? { precio: editar.precio, cantidad: editar.cantidad } : { ...defectos(datos, item, casa, lado), ...(params?.precio ? { precio: params.precio } : {}), ...(params?.cantidad ? { cantidad: params.cantidad } : {}) };
  const [oro, setOro] = useState(String(partesPrecio(ini.precio).o));
  const [plata, setPlata] = useState(String(partesPrecio(ini.precio).p));
  const [cobre, setCobre] = useState(String(partesPrecio(ini.precio).c));
  const [cantidad, setCantidad] = useState(String(ini.cantidad));
  const [tope, setTope] = useState<string>(editar?.oro_max ? String(editar.oro_max / 10000) : '');
  const [topeManual, setTopeManual] = useState(!!editar);
  const [horas, setHoras] = useState(editar ? 0 : 48);
  const [nota, setNota] = useState(editar?.nota ?? '');
  const [riesgoDe, setRiesgoDe] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [guardando, setGuardando] = useState(false);

  const idiomaActual = useIdioma();
  const obj = datos.objetos.get(item);
  const filas = { 113: datos.porCasa.get(113)?.get(item), 116: datos.porCasa.get(116)?.get(item) };
  const r = filas[casa];
  const apilable = obj?.apilable ?? (filas[113]?.tipo === 'c' || filas[116]?.tipo === 'c');

  const precio = (Number(oro) || 0) * 10000 + (Number(plata) || 0) * 100 + (Number(cobre) || 0);
  const cant = Math.floor(Number(cantidad) || 0);
  const topeAuto = Number(((precio * cant) / 10000).toFixed(4));
  const topeTxt = topeManual ? tope : lado === 'comprar' && topeAuto > 0 ? String(topeAuto) : '';
  const topeCobre = lado === 'comprar' && topeTxt ? Math.round(Number(topeTxt) * 10000) : null;

  /** Cambia casa o lado: vuelve a calcular precio, cantidad y tope. */
  const aplicarDefectos = (c: CasaId, l: Lado) => {
    const d = defectos(datos, item, c, l);
    const p = partesPrecio(d.precio);
    setOro(String(p.o));
    setPlata(String(p.p));
    setCobre(String(p.c));
    setCantidad(String(d.cantidad));
    setTopeManual(false);
    setTope('');
  };

  const avisos = useMemo(() => {
    const a: string[] = [];
    if (precio <= 0) return a;
    if (lado === 'comprar') {
      const max = precioMaximoCompra(filas, !!apilable);
      if (max && precio > 1.1 * max.precio)
        a.push(tr('El precio límite ({precio}) supera en más de un 10 % el precio máximo de compra recomendado ({max}). Podrías comprar sin margen.', { precio: precioTexto(precio), max: precioTexto(Math.floor(max.precio)) }));
      if (r?.precio_min && precio > 1.5 * r.precio_min)
        a.push(tr('El precio límite ({precio}) es más de 1,5 veces el precio mínimo actual ({min}): estás dispuesto a pagar mucho más de lo que cuesta ahora.', { precio: precioTexto(precio), min: precioTexto(r.precio_min) }));
    }
    if (!r) a.push(tr('No hay datos de este objeto en {casa}.', { casa: CASAS[casa].nombre }));
    else if (edadMs(r, ahora) > 3 * 3600000)
      a.push(tr('El dato de {casa} tiene más de 3 horas ({n} h): el precio puede haber cambiado.', { casa: CASAS[casa].nombre, n: Math.round(edadMs(r, ahora) / 3600000) }));
    if (lado === 'comprar') {
      const dest = filas[otraCasa(casa)];
      if (!dest) a.push(tr('No hay datos de este objeto en {casa}, donde se pensaría vender.', { casa: CASAS[otraCasa(casa)].nombre }));
      else if (fiabilidad(dest).nivel === 'baja')
        a.push(tr('La fiabilidad de los datos en {casa} (donde venderías) es baja.', { casa: CASAS[otraCasa(casa)].nombre }));
    } else if (r && fiabilidad(r).nivel === 'baja') {
      a.push(tr('La fiabilidad de los datos en {casa} (donde vendes) es baja.', { casa: CASAS[casa].nombre }));
    }
    if (topeCobre !== null && topeCobre > TOPE_ORO_AVISO)
      a.push(tr('El tope de oro ({precio}) supera los 1000 oro.', { precio: precioTexto(topeCobre) }));
    if (lado === 'vender' && r) {
      const medio = precioVentaMedio(r);
      if (medio !== null && precio < 0.8 * medio)
        a.push(tr('El precio mínimo de venta ({precio}) es menos del 80 % del precio de venta medio ({medio}): venderías muy barato.', { precio: precioTexto(precio), medio: precioTexto(Math.round(medio)) }));
    }
    return a;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [precio, lado, casa, topeCobre, r, ahora, datos, idiomaActual]);

  /** Sugerencias de cantidad: ámbar, no bloquean ni piden confirmación. */
  const sugerencias: string[] = [];
  if (r && cant > 0) {
    if (lado === 'vender') {
      const n = capacidadVentaDia(r);
      if (n >= 1 && cant > n)
        sugerencias.push(tr('Es más de lo que el mercado suele absorber sin bajar el precio ({n} al día; se venden {total} al día en total): tardará o tendrás que bajar el precio.', { n: unas(n), total: unasVentas(ventasDia(r)) }));
      else if (n < 1 && ventasDia(r) > 0 && cant > 1)
        sugerencias.push(tr('Aquí se vende menos de una unidad al día ({n}): {cant} unidades tardarán en venderse.', { n: unasVentas(ventasDia(r)), cant: num(cant) }));
    } else if (cant > r.listadas) {
      sugerencias.push(tr('Pides más de lo que hay a la venta ahora ({n} unidades): no podrás completar la compra de golpe.', { n: num(r.listadas) }));
    }
  }

  const clave = avisos.join('|');
  const confirmado = avisos.length === 0 || riesgoDe === clave;
  const minCantidad = Math.max(1, editar?.hecha ?? 1);
  const valido = precio > 0 && cant >= minCantidad && cant <= 100000 && (topeCobre === null || topeCobre > 0) && nota.length <= 200;

  const guardar = async () => {
    if (!sesion) {
      onCerrar();
      window.location.hash = '#ordenes';
      return;
    }
    setError(null);
    setGuardando(true);
    const caduca = horas ? new Date(Date.now() + horas * 3600000).toISOString() : undefined;
    const comun = { precio, cantidad: cant, oro_max: topeCobre, nota: nota.trim() || null, ...(caduca ? { caduca } : {}) };
    const res = editar
      ? await supabase.from('orden').update(comun).eq('id', editar.id)
      : await supabase.from('orden').insert({
          ...comun,
          item,
          casa,
          lado,
          precio_ref: r?.precio_min ?? null,
          t_ref: r?.t_foto ?? null,
        });
    setGuardando(false);
    if (res.error) setError(res.error.message);
    else onGuardada();
  };

  return (
    <div className="fondo-modal" onMouseDown={(e) => { if (e.target === e.currentTarget) onCerrar(); }}>
      <div className="modal" role="dialog" aria-label={editar ? tr('Editar orden') : tr('Crear orden')}>
        <h2>{editar ? tr('Editar orden') : tr('Crear orden')}</h2>
        <p><NombreObjeto id={item} objeto={obj} /></p>

        <div className="fila-campos">
          <label className="campo">{tr('Casa')}
            <select value={casa} disabled={!!editar} onChange={(e) => { const c = Number(e.target.value) as CasaId; setCasa(c); aplicarDefectos(c, lado); }}>
              {CASA_IDS.map((c) => <option key={c} value={c}>{CASAS[c].nombre}</option>)}
            </select>
          </label>
          <label className="campo">{tr('Operación')}
            <select value={lado} disabled={!!editar} onChange={(e) => { const l = e.target.value as Lado; setLado(l); aplicarDefectos(casa, l); }}>
              <option value="comprar">{tr('Compro')}</option>
              <option value="vender">{tr('Vendo')}</option>
            </select>
          </label>
          <label className="campo">{tr('Cantidad')}
            <input type="number" min={minCantidad} max={100000} value={cantidad} onChange={(e) => setCantidad(e.target.value)} />
          </label>
        </div>

        <div className="campo">
          {lado === 'comprar' ? tr('Precio límite (máximo por unidad)') : tr('Precio límite (mínimo por unidad)')}
          <div className="precio-input">
            <input type="number" min={0} aria-label={tr('Oro')} value={oro} onChange={(e) => setOro(e.target.value)} /><span className="oro">{tr('oro')}</span>
            <input type="number" min={0} max={99} aria-label={tr('Plata')} value={plata} onChange={(e) => setPlata(e.target.value)} /><span className="plata">{tr('plata')}</span>
            <input type="number" min={0} max={99} aria-label={tr('Cobre')} value={cobre} onChange={(e) => setCobre(e.target.value)} /><span className="cobre">{tr('cobre')}</span>
          </div>
          <span className="muted">
            {tr('Ahora en {casa}: mínimo {min}', { casa: CASAS[casa].nombre, min: precioTexto(r?.precio_min) })}
            {r && precioVentaMedio(r) !== null ? tr(', venta media {medio}', { medio: precioTexto(Math.round(precioVentaMedio(r)!)) }) : ''}
          </span>
        </div>

        {lado === 'comprar' && (
          <label className="campo">{tr('Tope de oro (gasto total máximo, en oro)')}
            <input type="number" min={0} step="any" value={topeTxt} onChange={(e) => { setTope(e.target.value); setTopeManual(true); }} />
            {topeCobre !== null && topeCobre < precio * cant && (
              <span className="muted">{tr('El tope es menor que precio × cantidad: el addon comprará menos unidades.')}</span>
            )}
          </label>
        )}

        <label className="campo">{tr('Caduca en')}
          <select value={horas} onChange={(e) => setHoras(Number(e.target.value))}>
            {editar && <option value={0}>{tr('Dejar como está')}</option>}
            {HORAS.map(([h, t]) => <option key={h} value={h}>{tr(t)}</option>)}
          </select>
        </label>

        {!editar && (
          <label className="campo">{tr('Nota (opcional)')}
            <input type="text" maxLength={200} value={nota} onChange={(e) => setNota(e.target.value)} />
          </label>
        )}

        {sugerencias.length > 0 && (
          <div className="aviso-ambar" role="status">
            <ul>{sugerencias.map((a) => <li key={a}>{a}</li>)}</ul>
          </div>
        )}
        {avisos.length > 0 && (
          <div className="avisos" role="alert">
            <b>{tr('Ojo, revisa esto antes de guardar:')}</b>
            <ul>{avisos.map((a) => <li key={a}>{a}</li>)}</ul>
            <label>
              <input type="checkbox" checked={riesgoDe === clave} onChange={(e) => setRiesgoDe(e.target.checked ? clave : null)} />
              {tr('Entiendo el riesgo')}
            </label>
          </div>
        )}
        {error && <div className="error">{tr('No se pudo guardar: {error}', { error })}</div>}
        {!sesion && <p className="muted">{tr('Para guardar la orden tienes que entrar con tu email.')}</p>}

        <div className="modal-pie">
          <button onClick={onCerrar}>{tr('Cancelar')}</button>
          <button className="primario" onClick={guardar} disabled={guardando || (!!sesion && (!valido || !confirmado))}>
            {guardando ? tr('Guardando...') : sesion ? tr('Guardar') : tr('Guardar (entrar primero)')}
          </button>
        </div>
      </div>
    </div>
  );
}
