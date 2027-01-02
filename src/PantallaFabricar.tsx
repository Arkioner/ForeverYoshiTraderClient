import { Fragment, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useDatosCtx, useSesion } from './contexto';
import { cargarHabilidad, cargarInventario, cargarLibro, cargarRecetasSabidas, recargarPrecioJuego, refrescarPreciosJuego, supabase, type Datos, type Habilidad } from './datos';
import {
  FACTOR_VENTA_MIN, INVERSION_AVISO, LINEA_PROFESION, PROFESIONES, RECETAS_PROFESION, calcularRecetas, nombreProfesion, profesionDe, construirOrdenes, costeMaterial, lineasCompra, materialesNecesarios, mejorOpcion, planDeFilas, planificar, seleccionarCandidatas, vendedorConfirmado,
  type CtxCompra, type FilaPlan, type LineaMaterial, type Mercado, type OpcionVenta, type OrigenMat, type Plan, type Profesion, type Receta,
} from './fabricar';
import { agruparExistencias, antiguedadExistencias, conLoQueTienes, productosTerminados, textoDetalle, type Existencias, type FilaInventario, type FilaYaTienes, type ProductoTerminado } from './existencias';
import { crearFijado, guardarFijado, leerFijado, progresoFijado, restaurarFilas, type PlanFijado, type ProgresoMaterial } from './planFijado';
import PanelSalida from './PantallaSalida';
import { elegirPersonaje, personajesDeLinea, resumirSabidas, sabidasDePj, tengoReceta, type Sabidas } from './sabidas';
import { nombrePj } from './personajes';
import PanelSubir from './PanelSubir';
import { esServicio } from './servicios';
import AvisoRango from './AvisoRango';
import { stockAlquimia } from './salida';
import { correoUnidad, nivelFiab, normalizar } from './calculos';
import { planATanda } from './tandas';
import { enlazarFijadoAntiguo, registrarTanda } from './tandasDatos';
import type { Libro } from './libro';
import { Fiabilidad, NombreObjeto, Precio, PrecioMin, duracion, nombreObjeto, num, pct, precioTexto, soloHoraMadrid, ventasTxt } from './formato';
import { CASAS, CASA_IDS, type CasaId, type Objeto } from './tipos';
import { guardarLS, leerLS, leerPrefsFabricar } from './almacen';
import Ayuda from './Ayuda';
import Transmutaciones from './Transmutaciones';
import Estrella from './Estrella';
import { DetalleMovil, TarjetaMovil, ThOrden, useEsMovil, useOrden } from './movil';
import { T, tr, trx } from './i18n';
import { partesResumenReceta, textoResumenReceta } from './resumenReceta';

const nombreOrigen = (o: OrigenMat) => (o === 'vendedor' ? tr('Vendedor') : CASAS[o].nombre);
const FOTO_VIEJA_MS = 70 * 60000;
const mensajeError = (e: unknown) => (e instanceof Error ? e.message : String(e));
const nombreCasa = (c: CasaId | 0) => (c === 0 ? tr('Vendedor') : CASAS[c].nombre);

const tip = {
  pocion: T('Lo que fabricas. "requiere receta" = hay que tener aprendida una receta que se compra aparte; entre paréntesis, lo que cuesta ahora en subasta.'),
  nivel: T('Nivel de la profesión que pide la receta.'),
  vender: T('Casa de subastas donde más oro al día sale. Pulsa la fila para ver la otra.'),
  coste: T('Lo que cuestan los materiales para fabricar una unidad, comprando lo más barato (vendedor o subasta, con correo si hay que moverlos).'),
  venta: T('Lo que te queda por unidad al vender: precio medio al que se ha vendido de verdad, menos la comisión de la casa.'),
  beneficio: T('Venta neta menos coste, por unidad.'),
  margen: T('Beneficio dividido entre el coste.'),
  ventas: T('Unidades que se venden de media cada día en la casa donde vendes.'),
  unidades: T('Cuántas unidades fabricar: lo menor entre el 25 % de las ventas diarias y lo que hay barato de materiales. Con presupuesto, lo que reparte el plan.'),
  inversion: T('Oro que gastas en materiales para esas unidades.'),
  orodia: T('Beneficio por unidad × unidades que fabricar.'),
  fiab: T('Fiabilidad de los datos de venta del producto en la casa donde vendes.'),
};

interface FilaTabla {
  receta: Receta;
  opcion: OpcionVenta;
  otra: OpcionVenta | undefined;
  unidades: number;
}

export type EstadoCarga = 'cargando' | 'ok' | 'error';
type Modo = 'hoy' | 'salida';

export default function Fabricar({ activo }: { activo: boolean }) {
  const { datos: datosCtx, ahora } = useDatosCtx();
  const { sesion, abrirOrden } = useSesion();
  const uid = sesion?.user.id;
  const [prefs] = useState(leerPrefsFabricar);
  const [profesion, setProfesion] = useState<Profesion>(() => PROFESIONES.find((p) => p === leerLS('fyt.fab.prof', 'alquimia')) ?? 'alquimia');
  const esAlq = profesion === 'alquimia';
  const recetasProf = RECETAS_PROFESION[profesion].recetas;
  const [habilidadFilas, setHabilidadFilas] = useState<Habilidad[]>([]);
  // Personaje elegido por profesión (solo cuál mirar; el nivel y las recetas salen del juego).
  const [pjs, setPjs] = useState<Record<Profesion, string>>(() => Object.fromEntries(PROFESIONES.map((p) => [p, leerLS(`fyt.fab.pj.${p}`, '')])) as Record<Profesion, string>);
  const [vistaSel, setVistaSel] = useState<{ clave: string; v: 'subir' | 'beneficio' } | null>(null);
  const [presupuesto, setPresupuesto] = useState(prefs.presupuesto);
  const [soloFiable, setSoloFiable] = useState(true);
  const [margenMin, setMargenMin] = useState(15);
  const [abiertas, setAbiertas] = useState<Set<number>>(new Set());
  const [confirmar, setConfirmar] = useState<{ filas: FilaPlan[]; ctx: CtxCompra } | null>(null);

  // Precios del juego recargados aquí (si son más nuevos que los de la carga general) y ofertas reales.
  const [datosLocal, setDatosLocal] = useState<Datos | null>(null);
  const datos = datosLocal && datosLocal.cargadoEn >= datosCtx.cargadoEn ? datosLocal : datosCtx;
  const [libro, setLibro] = useState<Libro | null>(null);
  const [estadoLibro, setEstadoLibro] = useState<EstadoCarga>('cargando');
  const [errorLibro, setErrorLibro] = useState<string | null>(null);
  const [inv, setInv] = useState<FilaInventario[] | null>(null);
  const [errorInv, setErrorInv] = useState<string | null>(null);
  const [sabidasFilas, setSabidasFilas] = useState<{ pj: string; hechizo: number; t: string }[]>([]);
  const [usarExist, setUsarExist] = useState(() => leerLS('fyt.fab.existencias', '1') !== '0');
  const [modo, setModo] = useState<Modo>(() => (leerLS('fyt.fab.modo', 'hoy') === 'salida' ? 'salida' : 'hoy'));
  const [fijado, setFijado] = useState<PlanFijado | null>(leerFijado);
  const [avisoTanda, setAvisoTanda] = useState<string | null>(null);
  const [refrescando, setRefrescando] = useState(false);
  const [mensajeRef, setMensajeRef] = useState<{ texto: string; error: boolean } | null>(null);
  const empezado = useRef(false);

  const idsLibro = useMemo(() => {
    const s = new Set<number>();
    for (const r of recetasProf) {
      if (!esServicio(r.producto)) s.add(r.producto); // los servicios (encantamientos) no están en la subasta
      for (const [id] of r.mats) s.add(id);
    }
    return [...s];
  }, [recetasProf]);
  const recargarLibro = useCallback(async () => {
    setEstadoLibro('cargando');
    setErrorLibro(null);
    try {
      setLibro(await cargarLibro(idsLibro));
      setEstadoLibro('ok');
    } catch (e) {
      setErrorLibro(mensajeError(e));
      setEstadoLibro('error');
    }
  }, [idsLibro]);
  const recargarInv = useCallback(async (forzar: boolean) => {
    if (!uid) return;
    setErrorInv(null);
    try {
      setInv(await cargarInventario(uid, forzar));
      setSabidasFilas(await cargarRecetasSabidas(uid, forzar));
      setHabilidadFilas(await cargarHabilidad(uid, forzar));
    } catch (e) {
      setErrorInv(mensajeError(e));
    }
  }, [uid]);
  // Se piden al abrir la pantalla por primera vez (no antes: la pantalla está montada aunque no se vea).
  useEffect(() => {
    if (!activo || !uid || empezado.current) return;
    empezado.current = true;
    void recargarLibro();
    void recargarInv(false);
  }, [activo, uid, recargarLibro, recargarInv]);
  // Al cambiar de profesión hay que pedir las ofertas de sus objetos.
  const idsPedidos = useRef(idsLibro);
  useEffect(() => {
    if (idsPedidos.current === idsLibro) return;
    idsPedidos.current = idsLibro;
    if (empezado.current) void recargarLibro();
  }, [idsLibro, recargarLibro]);

  const actualizar = async () => {
    setRefrescando(true);
    setMensajeRef(null);
    try {
      const estado = await refrescarPreciosJuego();
      const nuevo = await recargarPrecioJuego(datosCtx);
      setDatosLocal(nuevo);
      await Promise.all([recargarLibro(), recargarInv(true)]);
      setMensajeRef({
        texto: estado === 'reciente' ? tr('Los precios del juego ya se habían recalculado hace un momento; se han vuelto a leer.')
          : estado === 'en curso' ? tr('Los precios del juego se estaban recalculando justo ahora; se muestra lo último disponible.')
          : tr('Precios actualizados.'),
        error: false,
      });
    } catch (e) {
      setMensajeRef({ texto: tr('No se pudieron actualizar los precios: {error}', { error: mensajeError(e) }), error: true });
    } finally {
      setRefrescando(false);
    }
  };

  // Plan fijado antes de que existieran las tandas: crea la suya con la hora en que se fijó.
  useEffect(() => {
    if (!uid || !fijado || fijado.tanda !== undefined) return;
    void enlazarFijadoAntiguo(datos, Date.now()).then((creada) => { if (creada) setFijado(leerFijado()); });
  }, [uid, fijado, datos]);

  const fijarPlan = (p: Plan, salida?: { valorPropio: number }) => {
    const f = crearFijado(p, Date.now(), salida ? 'salida' : undefined);
    guardarFijado(f);
    setFijado(f);
    setAvisoTanda(null);
    if (!uid) return;
    // La tanda guarda la previsión completa; si falla, el plan queda fijado igualmente.
    const nombre = (id: number) => nombreObjeto(id, datos.objetos.get(id));
    registrarTanda(f, planATanda(p, f.t, nombre, false, salida))
      .then((id) => { if (id !== null) setFijado(leerFijado()); })
      .catch((e) => setAvisoTanda(mensajeError(e)));
  };

  const mercado = useMemo<Mercado>(() => ({ porCasa: datos.porCasa, objetos: datos.objetos, libro }), [datos, libro]);
  const vendedor = useMemo(() => vendedorConfirmado(datos.vendedorItems.values()), [datos]);
  const resultados = useMemo(() => calcularRecetas(mercado, ahora, vendedor, profesion), [mercado, ahora, vendedor, profesion]);
  const presCobre = presupuesto.trim() !== '' && Number(presupuesto) > 0 ? Math.round(Number(presupuesto) * 10000) : null;

  const exist = useMemo(() => agruparExistencias(inv ?? []), [inv]);
  const hayExist = exist.filas > 0;
  // Lo que tienes, solo objetos de alquimia (lo usa "Dar salida a lo que tengo")
  const stock = useMemo(() => stockAlquimia(exist.total), [exist]);
  const existSalida = useMemo<Existencias>(() => ({ ...exist, total: stock, filas: stock.size }), [exist, stock]);
  const antig = useMemo(() => antiguedadExistencias(inv ?? [], ahora), [inv, ahora]);
  const ctxCompra = useMemo<CtxCompra>(() => ({ mercado, anterior: datosCtx, existencias: usarExist && hayExist ? exist.total : null }), [mercado, datosCtx, usarExist, hayExist, exist]);

  // Personaje de esta profesión: el elegido, o el de mayor nivel. Sin filas de `habilidad`, se avisa y se usa el nivel 300 (solo en Beneficio).
  const listaPj = useMemo(() => personajesDeLinea(habilidadFilas, LINEA_PROFESION[profesion]), [habilidadFilas, profesion]);
  const pjSel = elegirPersonaje(listaPj, pjs[profesion]);
  const sinNivel = pjSel === null;
  const nivel = pjSel?.nivel ?? 300;
  const maximo = pjSel?.maximo ?? null;
  const vistaClave = `${profesion}|${pjSel?.pj ?? ''}`;
  const vista: 'subir' | 'beneficio' = vistaSel?.clave === vistaClave ? vistaSel.v : nivel < (maximo ?? 300) ? 'subir' : 'beneficio';
  const textoDePj = (pj: string) => (listaPj.filter((x) => nombrePj(x.pj) === nombrePj(pj)).length > 1 ? pj : nombrePj(pj));
  // Recetas aprendidas: las del personaje elegido; si no hay personaje o no tiene recetas de esta profesión leídas, el supuesto de siempre.
  const hechizosProf = useMemo(() => new Set(recetasProf.map((r) => r.hechizo)), [recetasProf]);
  const sabidas = useMemo<Sabidas>(
    () => (pjSel ? sabidasDePj(sabidasFilas, pjSel.pj, hechizosProf) : resumirSabidas(sabidasFilas.filter((f) => hechizosProf.has(f.hechizo)))),
    [sabidasFilas, pjSel, hechizosProf],
  );
  const tengo = useCallback((r: Receta) => tengoReceta(r, sabidas.hechizos), [sabidas]);

  const candidatas = useMemo(() => {
    return seleccionarCandidatas(resultados, nivel, tengo, soloFiable, margenMin);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [resultados, nivel, soloFiable, margenMin, sabidas]);

  /** Recetas que no tengo, con lo que ganaría si las tuviera y lo que cuesta aprenderlas. */
  const aprender = useMemo(() => {
    const out: FilaAprender[] = [];
    for (const r of resultados) {
      if (r.receta.skill > nivel + 25 || tengo(r.receta)) continue;
      const opcion = mejorOpcion(r.opciones, soloFiable);
      if (!opcion || opcion.beneficioUnidad <= 0 || opcion.margen * 100 < margenMin) continue;
      const coste = costeAprender(r.receta, datos);
      const oro = opcion.oroDia;
      out.push({ receta: r.receta, opcion, coste, dias: coste && oro > 0 ? coste.precio / oro : null });
    }
    return out.sort((a, b) => (a.dias ?? Infinity) - (b.dias ?? Infinity) || b.opcion.oroDia - a.opcion.oroDia);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [resultados, nivel, soloFiable, margenMin, sabidas, datos]);

  const plan = useMemo(() => planificar(candidatas, presCobre ?? Infinity, ctxCompra), [candidatas, presCobre, ctxCompra]);

  // Plan fijado: mismas recetas y unidades que se fijaron, con los precios y existencias de ahora.
  const fijadoSalida = fijado?.modo === 'salida';
  const existFijado = fijadoSalida ? (stock.size > 0 ? stock : null) : hayExist ? exist.total : null;
  const ctxFijado = useMemo<CtxCompra>(() => ({ mercado, anterior: datosCtx, existencias: existFijado }), [mercado, datosCtx, existFijado]);
  const planFijado = useMemo(() => (fijado ? planDeFilas(restaurarFilas(fijado, resultados), ctxFijado) : null), [fijado, resultados, ctxFijado]);
  const progreso = useMemo(
    () => (fijado && planFijado ? new Map(progresoFijado(fijado, planFijado.compra, existFijado).map((p) => [p.id, p])) : null),
    [fijado, planFijado, existFijado],
  );

  // Con lo que ya tienes
  const conocidas = useMemo(() => recetasProf.filter((r) => r.skill <= nivel && tengo(r)), [recetasProf, nivel, tengo]);
  const yaFilas = useMemo(
    () => (hayExist ? conLoQueTienes(conocidas, exist.total, mercado, (id) => costeMaterial(id, 1, null, mercado, vendedor)?.coste ?? null) : []),
    [hayExist, conocidas, exist, mercado, vendedor],
  );
  const terminados = useMemo(() => (hayExist ? productosTerminados(recetasProf, exist.total, mercado) : []), [hayExist, exist, mercado, recetasProf]);

  const filasBase: FilaTabla[] = useMemo(() => candidatas.map((c) => ({
    ...c,
    unidades: presCobre ? (plan.filas.find((f) => f.receta.hechizo === c.receta.hechizo)?.unidades ?? 0) : c.opcion.unidades,
  })), [candidatas, presCobre, plan]);
  const movil = useEsMovil();
  const { ordenados: filas, selector, orden } = useOrden(filasBase, [
    { k: 'oroDia', titulo: T('Oro/día'), valor: (f: FilaTabla) => f.opcion.oroDia },
    { k: 'beneficio', titulo: T('Beneficio por unidad'), valor: (f: FilaTabla) => f.opcion.beneficioUnidad },
    { k: 'margen', titulo: T('Margen'), valor: (f: FilaTabla) => f.opcion.margen },
    { k: 'unidades', titulo: T('Unidades a fabricar'), valor: (f: FilaTabla) => f.unidades },
    { k: 'objeto', titulo: T('Objeto'), valor: (f: FilaTabla) => normalizar(nombreObjeto(f.receta.producto, datos.objetos.get(f.receta.producto))), desc: false },
    { k: 'nivel', titulo: T('Nivel'), valor: (f: FilaTabla) => f.receta.skill, desc: false },
    { k: 'casa', titulo: T('Vender en'), valor: (f: FilaTabla) => CASAS[f.opcion.casa].nombre, desc: false },
    { k: 'coste', titulo: T('Coste/u'), valor: (f: FilaTabla) => f.opcion.costeUnidad, desc: false },
    { k: 'venta', titulo: T('Venta neta/u'), valor: (f: FilaTabla) => f.opcion.ventaNeta },
    { k: 'ventas', titulo: T('Ventas/día'), valor: (f: FilaTabla) => f.opcion.ventasDia },
    { k: 'inversion', titulo: T('Inversión'), valor: (f: FilaTabla) => f.opcion.costeUnidad * f.unidades },
    { k: 'fiab', titulo: T('Fiabilidad'), valor: (f: FilaTabla) => nivelFiab(f.opcion.producto) },
  ], 'oroDia');
  const { ordenados: aprenderOrd, orden: ordenAprender } = useOrden(aprender, [
    { k: 'objeto', titulo: T('Objeto'), valor: (a: FilaAprender) => normalizar(nombreObjeto(a.receta.producto, datos.objetos.get(a.receta.producto))), desc: false },
    { k: 'nivel', titulo: T('Nivel'), valor: (a: FilaAprender) => a.receta.skill, desc: false },
    { k: 'coste', titulo: T('Coste de aprenderla'), valor: (a: FilaAprender) => a.coste?.precio ?? null, desc: false },
    { k: 'oro', titulo: T('Oro/día'), valor: (a: FilaAprender) => a.opcion.oroDia },
    { k: 'dias', titulo: T('Se paga sola en'), valor: (a: FilaAprender) => a.dias, desc: false },
    { k: 'fiab', titulo: T('Fiabilidad'), valor: (a: FilaAprender) => nivelFiab(a.opcion.producto) },
  ], '');

  const sinDatos = resultados.filter((r) => r.motivo !== null && r.receta.skill <= nivel);

  const precioReceta = (id: number | false): number | null => {
    if (id === false) return null;
    const ps = [113, 116].map((c) => datos.porCasa.get(c)?.get(id)?.precio_min).filter((p): p is number => typeof p === 'number' && p > 0);
    return ps.length ? Math.min(...ps) : null;
  };
  const nombre = (id: number) => nombreObjeto(id, datos.objetos.get(id));
  const alternar = (h: number) =>
    setAbiertas((s) => {
      const n = new Set(s);
      if (n.has(h)) n.delete(h);
      else n.add(h);
      return n;
    });

  const filaPlan = (f: FilaTabla): FilaPlan => ({ receta: f.receta, opcion: f.opcion, unidades: f.unidades });

  const costeAprenderPrecio = useCallback((r: Receta) => costeAprender(r, datos)?.precio ?? null, [datos]);
  const modoEf: Modo = esAlq ? modo : 'hoy'; // "Dar salida a lo que tengo" solo existe para alquimia
  const verHoy = vista === 'beneficio' && modoEf === 'hoy';
  const verSalida = vista === 'beneficio' && modoEf === 'salida';
  const cambiarProfesion = (p: Profesion) => { setProfesion(p); guardarLS('fyt.fab.prof', p); };
  const cambiarPj = (pj: string) => { setPjs((o) => ({ ...o, [profesion]: pj })); guardarLS(`fyt.fab.pj.${profesion}`, pj); };
  const cambiarModo = (m: Modo) => { setModo(m); guardarLS('fyt.fab.modo', m); };
  const botonActualizar = (
    <button type="button" onClick={actualizar} disabled={refrescando}>{refrescando ? tr('Actualizando...') : tr('Actualizar precios ahora')}</button>
  );
  const vistaComun = { datos, nombre, existencias: exist, estadoLibro };
  const ctxVista = (p: Plan, conExist: boolean) => ({ ...vistaComun, plan: p, conExistencias: conExist });

  const tarjetaFijado = fijado && planFijado ? (
  <div className="tarjeta plan plan-fijado">
    <h3>{tr('Plan fijado')} <span className="muted" style={{ fontWeight: 400 }}>{tr('(fijado el {fecha})', { fecha: new Date(fijado.t).toLocaleString(undefined, { hourCycle: 'h23', day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }) })}</span></h3>
    <p className="muted">{tr('Este plan no cambia aunque cambien los precios: es el que decidiste seguir. Los materiales que ya tienes cuentan como comprados.')}</p>
    <p>
      <button type="button" onClick={() => { guardarFijado(null); setFijado(null); }}>{tr('Soltar plan y recalcular')}</button>{' '}
      {botonActualizar}
    </p>
    {fijado.tanda !== undefined && <p className="muted">{trx('Este plan tiene su tanda: en {enlace} verás cómo va frente a lo previsto.', { enlace: <a href="#resultados">{tr('Resultados')}</a> })}</p>}
    {avisoTanda && <p className="muted">{tr('No se pudo guardar la tanda ({error}). El plan sí está fijado.', { error: avisoTanda })}</p>}
    {planFijado.filas.length === 0 ? (
      <p className="muted">{tr('Ya no se puede calcular este plan (faltan datos de sus recetas). Suéltalo y recalcula.')}</p>
    ) : (
      <PlanVista {...(fijadoSalida ? { ...vistaComun, existencias: existSalida } : vistaComun)} plan={planFijado} conExistencias={fijadoSalida ? stock.size > 0 : hayExist} salida={fijadoSalida} progreso={progreso} onCrear={() => setConfirmar({ filas: planFijado.filas, ctx: ctxFijado })} />
    )}
  </div>
  ) : null;

  return (
    <section>
      <h2>{tr('Fabricar')}</h2>
      <div className="filtros">
        <label>{tr('Profesión')}
          <select value={profesion} onChange={(e) => cambiarProfesion(e.target.value as Profesion)}>
            {PROFESIONES.map((p) => <option key={p} value={p}>{nombreProfesion(p)}</option>)}
          </select>
        </label>
        {listaPj.length > 0 && (
          <label>{tr('Personaje')}
            <select value={pjSel?.pj ?? ''} onChange={(e) => cambiarPj(e.target.value)}>
              {listaPj.map((x) => <option key={x.pj} value={x.pj}>{textoDePj(x.pj)} ({x.nivel}/{x.maximo ?? '?'})</option>)}
            </select>
          </label>
        )}
      </div>
      <div className="modos" role="group" aria-label={tr('Qué quieres hacer')}>
        <button type="button" className={vista === 'subir' ? 'on' : ''} aria-pressed={vista === 'subir'} onClick={() => setVistaSel({ clave: vistaClave, v: 'subir' })}>{tr('Subir')}</button>
        <button type="button" className={vista === 'beneficio' ? 'on' : ''} aria-pressed={vista === 'beneficio'} onClick={() => setVistaSel({ clave: vistaClave, v: 'beneficio' })}>{tr('Beneficio')}</button>
      </div>
      {vista === 'beneficio' && esAlq && (
      <div className="modos" role="group" aria-label={tr('Qué quieres hacer')}>
        <button type="button" className={modo === 'hoy' ? 'on' : ''} aria-pressed={modo === 'hoy'} onClick={() => cambiarModo('hoy')}>{tr('Plan de hoy')}</button>
        <button type="button" className={modo === 'salida' ? 'on' : ''} aria-pressed={modo === 'salida'} onClick={() => cambiarModo('salida')}>{tr('Dar salida a lo que tengo')}</button>
      </div>
      )}
      {vista === 'beneficio' && (
      <div className="nota">
        {modoEf === 'hoy'
          ? <><b>{tr('Compra solo hasta el precio máximo indicado y no fabriques más de lo sugerido:')}</b> {tr('solo contamos con llevarnos el 25 % de las ventas diarias de cada poción.')}</>
          : <><b>{tr('Aquí lo que ya gastaste no cuenta:')}</b> {tr('el plan busca sacar el máximo oro de lo que tienes comprando lo mínimo, y solo cuenta con vender lo que el mercado aguanta cada día.')}</>}
      </div>
      )}

      {sinNivel && (
        <p className="ambar">{tr('Aún no he leído tu nivel de {prof}: abre la ventana de la profesión en el juego con el personaje (con el addon) y se rellena solo.', { prof: nombreProfesion(profesion).toLowerCase() })}</p>
      )}
      <p className={sabidas.hechizos.size > 0 ? 'muted' : 'ambar'}>
        {sabidas.hechizos.size > 0
          ? tr('Recetas aprendidas leídas del juego: {n} (de {pjs}, hace {t})', { n: num(sabidas.hechizos.size), pjs: pjSel ? textoDePj(pjSel.pj) : sabidas.personajes.join(', '), t: duracion(ahora - (sabidas.ultima ?? ahora)) })
          : pjSel
          ? tr('Aún no he leído las recetas de {prof} de {pj}: doy por sabidas las de instructor. Con el addon, abre la ventana de la profesión con ese personaje una vez y se corrige solo.', { prof: nombreProfesion(profesion).toLowerCase(), pj: textoDePj(pjSel.pj) })
          : tr('Aún no sé qué recetas tienes aprendidas: doy por sabidas las de instructor. Con el addon, abre la ventana de la profesión en el juego una vez y se corrige solo.')}
      </p>

      <div className="tarjeta barra-precios">
        <p className="fila-actualizar">
          {botonActualizar}
          {mensajeRef && <span className={mensajeRef.error ? 'neg' : 'muted'}> {mensajeRef.texto}</span>}
        </p>
        <FotosLibro libro={libro} estado={estadoLibro} error={errorLibro} ahora={ahora} />
        <p className="muted">
          {tr('Los precios de arriba son los de la última foto de Blizzard (se renueva cada hora). Si alguien compra lo barato entre una foto y otra, en el juego lo verás más caro: antes de comprar, pulsa Actualizar precios ahora.')}
        </p>
      </div>

      <div className="filtros">
        {verHoy && (
          <>
            <label>{tr('Presupuesto de oro (vacío = sin límite)')}
              <input type="number" min={0} step="any" value={presupuesto}
                onChange={(e) => { setPresupuesto(e.target.value); guardarLS('fyt.fab.presupuesto', e.target.value); }} />
            </label>
            <label>{tr('Margen mínimo (%)')}
              <input type="number" min={0} value={margenMin} onChange={(e) => setMargenMin(Number(e.target.value) || 0)} />
            </label>
          </>
        )}
        {vista === 'beneficio' && (
        <label className="check">
          <input type="checkbox" checked={soloFiable} onChange={(e) => setSoloFiable(e.target.checked)} />
          {tr('Solo fiabilidad media o alta')}
        </label>
        )}
        {(verHoy || vista === 'subir') && (
          <label className="check">
            <input type="checkbox" checked={usarExist} onChange={(e) => { setUsarExist(e.target.checked); guardarLS('fyt.fab.existencias', e.target.checked ? '1' : '0'); }} />
            {tr('Tener en cuenta mis existencias')}
          </label>
        )}
      </div>

      {esAlq && <Transmutaciones resultados={resultados} tengo={tengo} precioReceta={costeAprenderPrecio} objetos={datos.objetos} />}

      {vista === 'subir' && sinNivel && <p className="muted">{tr('Para ver cómo subir la profesión hace falta tu nivel: se lee del juego (ver el aviso de arriba).')}</p>}
      {vista !== 'subir' && !sinNivel && (
        <AvisoRango linea={LINEA_PROFESION[profesion]} profesion={nombreProfesion(profesion).toLowerCase()} nivel={nivel} maximo={maximo} nivelPj={pjSel?.nivelPj ?? null} />
      )}
      {vista === 'subir' && !sinNivel && (
        <PanelSubir
          recetas={recetasProf} nivel={nivel} maximo={maximo} linea={LINEA_PROFESION[profesion]} nivelPj={pjSel?.nivelPj ?? null} profesion={nombreProfesion(profesion).toLowerCase()} mercado={mercado} vendedor={vendedor} objetos={datos.objetos}
          tengo={tengo} costeAprender={costeAprenderPrecio} existencias={usarExist && hayExist ? exist.total : null} actualizar={botonActualizar} />
      )}

      {verSalida && (
        <PanelSalida
          datos={datos} mercado={mercado} vendedor={vendedor} resultados={resultados} nivel={nivel} tengo={tengo}
          soloFiable={soloFiable} sabidas={sabidas.hechizos} exist={exist} existSalida={existSalida} stock={stock} inv={inv} errorInv={errorInv} antig={antig?.masVieja ?? null}
          estadoLibro={estadoLibro} anterior={datosCtx} botonActualizar={botonActualizar} nombre={nombre}
          fijado={tarjetaFijado}
          onFijar={(p, valorPropio) => fijarPlan(p, { valorPropio })}
          onCrear={(filasPlan, ctx) => setConfirmar({ filas: filasPlan, ctx })} />
      )}

      {verHoy && (
        <>
      <ConLoQueTienes
        inv={inv} error={errorInv} hayExist={hayExist} antig={antig?.masVieja ?? null} filas={yaFilas} terminados={terminados}
        exist={exist} datos={datos} nombre={nombre} />

      {tarjetaFijado ? (
        <>
          {tarjetaFijado}
          <details className="tarjeta plegable">
            <summary>{tr('Plan nuevo calculado ahora (no sustituye al fijado)')}</summary>
            <PlanVista {...ctxVista(plan, usarExist && hayExist)} progreso={null} onCrear={() => setConfirmar({ filas: plan.filas, ctx: ctxCompra })} />
          </details>
        </>
      ) : (
        <div className="tarjeta plan">
          <h3>{tr('Plan de hoy')}</h3>
          {plan.filas.length === 0 ? (
            <p className="muted">{tr('Con este presupuesto y estos filtros no sale ninguna fabricación.')}</p>
          ) : (
            <>
              <PlanVista {...ctxVista(plan, usarExist && hayExist)} progreso={null} onCrear={() => setConfirmar({ filas: plan.filas, ctx: ctxCompra })} />
              <p className="muted">{tr('Si vas a seguir este plan, fíjalo: así no cambia cuando cambien los precios y la web te dice cuánto te falta de cada material.')}</p>
              <p><button type="button" onClick={() => fijarPlan(plan)}>{tr('Fijar este plan')}</button> {botonActualizar}</p>
            </>
          )}
        </div>
      )}

      <div className="pie-tabla"><span>{tr('{n} recetas rentables', { n: num(filas.length) })}</span></div>
      {movil && selector}
      {movil ? (
        <div>
          {filas.map((f) => {
            const o = f.opcion;
            return (
              <TarjetaMovil key={f.receta.hechizo}
                titulo={<>
                  <Estrella item={f.receta.producto} /><EnlaceObjeto id={f.receta.producto} objeto={datos.objetos.get(f.receta.producto)} />
                  {o.viejo && <span className="neg" title={tr('Algún dato tiene más de 3 horas.')}> {tr('· dato viejo')}</span>}
                </>}
                cifras={[
                  { etiqueta: tr('Beneficio/u'), valor: <Precio v={Math.round(o.beneficioUnidad)} /> },
                  { etiqueta: tr('Fabricar'), valor: num(f.unidades) },
                  { etiqueta: tr('Oro/día'), valor: <Precio v={Math.round(o.beneficioUnidad * f.unidades)} /> },
                ]}
                extra={<Fiabilidad r={o.producto} />}
                acciones={<>
                  <button disabled={f.unidades <= 0} onClick={() => setConfirmar({ filas: [filaPlan(f)], ctx: ctxCompra })}>{tr('Crear órdenes')}</button>
                </>}
                detalle={<>
                  <DetalleMovil filas={[
                    { etiqueta: tr('Nivel'), valor: f.receta.skill },
                    { etiqueta: tr('Vender en'), valor: CASAS[o.casa].nombre },
                    { etiqueta: tr('Coste/u'), valor: <Precio v={Math.round(o.costeUnidad)} /> },
                    { etiqueta: tr('Venta neta/u'), valor: <Precio v={Math.round(o.ventaNeta)} /> },
                    { etiqueta: tr('Margen'), valor: pct(o.margen) },
                    { etiqueta: tr('Ventas/día'), valor: ventasTxt(o.ventasDia) },
                    { etiqueta: tr('Inversión'), valor: <Precio v={Math.round(o.costeUnidad * f.unidades)} /> },
                  ]} />
                  <Detalle f={f} nombre={nombre} datos={datos} />
                </>}
              />
            );
          })}
          {filas.length === 0 && <p className="muted">{tr('No hay recetas rentables con estos filtros.')}</p>}
        </div>
      ) : (
      <div className="tabla-caja">
        <table>
          <thead>
            <tr>
              <ThOrden o={orden} k="objeto" className="izq" title={tr(tip.pocion)}>{esAlq ? tr('Poción') : tr('Objeto')}</ThOrden>
              <ThOrden o={orden} k="nivel" title={tr(tip.nivel)}>{tr('Nivel')}</ThOrden>
              <ThOrden o={orden} k="casa" className="izq" title={tr(tip.vender)}>{tr('Vender en')}</ThOrden>
              <ThOrden o={orden} k="coste" title={tr(tip.coste)}>{tr('Coste/u')}</ThOrden>
              <ThOrden o={orden} k="venta" title={tr(tip.venta)}>{tr('Venta neta/u')}</ThOrden>
              <ThOrden o={orden} k="beneficio" title={tr(tip.beneficio)}>{tr('Beneficio/u')}</ThOrden>
              <ThOrden o={orden} k="margen" title={tr(tip.margen)}>{tr('Margen')}</ThOrden>
              <ThOrden o={orden} k="ventas" title={tr(tip.ventas)}>{tr('Ventas/día')}</ThOrden>
              <ThOrden o={orden} k="unidades" title={tr(tip.unidades)}>{tr('Fabricar')}</ThOrden>
              <ThOrden o={orden} k="inversion" title={tr(tip.inversion)}>{tr('Inversión')}</ThOrden>
              <ThOrden o={orden} k="oroDia" title={tr(tip.orodia)}>{tr('Oro/día')}</ThOrden>
              <ThOrden o={orden} k="fiab" title={tr(tip.fiab)}>{tr('Fiabilidad')}</ThOrden>
              <th>{tr('Orden')}</th>
            </tr>
          </thead>
          <tbody>
            {filas.map((f) => {
              const o = f.opcion;
              const abierta = abiertas.has(f.receta.hechizo);
              const pr = precioReceta(f.receta.objetoReceta);
              return (
                <Fragment key={f.receta.hechizo}>
                  <tr onClick={() => alternar(f.receta.hechizo)} style={f.unidades === 0 ? { opacity: 0.6 } : undefined}>
                    <td className="izq">
                      {abierta ? '▾ ' : '▸ '}
                      <Estrella item={f.receta.producto} />
                      <NombreObjeto id={f.receta.producto} objeto={datos.objetos.get(f.receta.producto)} />
                      {f.receta.objetoReceta !== false && (
                        <span className="muted" title={tr(tip.pocion)}> · {tr('requiere receta')}{pr !== null ? ` (${precioTexto(pr)})` : ''}</span>
                      )}
                      {f.receta.transmutacion && (
                        <span className="muted" title={tr('Tiene tiempo de reutilización compartido: solo una transmutación cada cierto tiempo. Elige la de mayor beneficio por unidad.')}> {tr('· Transmutación (1 al día)')}</span>
                      )}
                      {o.viejo && <span className="neg" title={tr('Algún dato tiene más de 3 horas.')}> {tr('· dato viejo')}</span>}
                    </td>
                    <td>{f.receta.skill}</td>
                    <td className="izq">{CASAS[o.casa].nombre}</td>
                    <td><Precio v={Math.round(o.costeUnidad)} /></td>
                    <td><Precio v={Math.round(o.ventaNeta)} /></td>
                    <td><Precio v={Math.round(o.beneficioUnidad)} /></td>
                    <td>{pct(o.margen)}</td>
                    <td>{ventasTxt(o.ventasDia)}</td>
                    <td>{num(f.unidades)}</td>
                    <td><Precio v={Math.round(o.costeUnidad * f.unidades)} /></td>
                    <td><Precio v={Math.round(o.beneficioUnidad * f.unidades)} /></td>
                    <td><Fiabilidad r={o.producto} /></td>
                    <td>
                      <button disabled={f.unidades <= 0} onClick={(e) => { e.stopPropagation(); setConfirmar({ filas: [filaPlan(f)], ctx: ctxCompra }); }}>{tr('Crear órdenes')}</button>
                    </td>
                  </tr>
                  {abierta && (
                    <tr className="detalle">
                      <td colSpan={13} className="izq">
                        <Detalle f={f} nombre={nombre} datos={datos} />
                      </td>
                    </tr>
                  )}
                </Fragment>
              );
            })}
            {filas.length === 0 && <tr><td colSpan={13} className="izq muted">{tr('No hay recetas rentables con estos filtros.')}</td></tr>}
          </tbody>
        </table>
      </div>
      )}

      <details className="tarjeta plegable">
        <summary>{tr('Qué receta aprender ({n})', { n: num(aprender.length) })}</summary>
        <p className="muted">
          {tr('Recetas que aún no tienes aprendidas (según lo que el addon lee del juego; sin lectura, las que se aprenden con un objeto). Se muestra lo que ganarías si las tuvieras, lo que cuesta aprenderlas y en cuántos días se pagan solas. Incluye recetas de hasta 25 niveles por encima del tuyo.')}
        </p>
        <div className="tabla-caja">
          <table className="sinclic">
            <thead>
              <tr>
                <ThOrden o={ordenAprender} k="objeto" className="izq">{esAlq ? tr('Poción') : tr('Objeto')}</ThOrden>
                <ThOrden o={ordenAprender} k="nivel" title={tr('Nivel de la profesión que pide la receta.')}>{tr('Nivel')}</ThOrden>
                <ThOrden o={ordenAprender} k="coste" title={tr('Precio mínimo actual del objeto de receta en subasta (casa más barata), o el precio del vendedor o instructor.')}>{tr('Coste de aprenderla')}</ThOrden>
                <ThOrden o={ordenAprender} k="oro" title={tr('Beneficio por unidad × unidades que fabricarías al día.')}>{tr('Oro/día')}</ThOrden>
                <ThOrden o={ordenAprender} k="dias" title={tr('Coste de aprenderla dividido entre el oro/día estimado.')}>{tr('Se paga sola en')}</ThOrden>
                <ThOrden o={ordenAprender} k="fiab">{tr('Fiabilidad')}</ThOrden>
                <th className="izq">{tr('Avisos')}</th>
                <th>{tr('Orden')}</th>
              </tr>
            </thead>
            <tbody>
              {aprenderOrd.map((a) => (
                <tr key={a.receta.hechizo}>
                  <td className="izq"><EnlaceObjeto id={a.receta.producto} objeto={datos.objetos.get(a.receta.producto)} /></td>
                  <td>{a.receta.skill}{a.receta.skill > nivel && <span className="ambar" title={tr('Necesitas {prof} {n}', { prof: nombreProfesion(profesionDe(a.receta)).toLowerCase(), n: a.receta.skill })}> · {tr('necesitas nivel {n}', { n: a.receta.skill })}</span>}</td>
                  <td>
                    {a.coste ? <><Precio v={a.coste.precio} /> <span className="muted">({a.coste.origen === 'subasta' && a.coste.casa ? tr('subasta {casa}', { casa: CASAS[a.coste.casa].nombre }) : tr(a.coste.origen)})</span></> : <span className="muted">{tr('sin precio')}</span>}
                  </td>
                  <td><Precio v={Math.round(a.opcion.oroDia)} /></td>
                  <td>{a.dias === null ? <span className="muted">-</span> : tr('{n} días', { n: num(a.dias, a.dias < 10 ? 1 : 0) })}</td>
                  <td><Fiabilidad r={a.opcion.producto} /></td>
                  <td className="izq">
                    {a.receta.seLiga && <span className="ambar" title={tr('Se liga al recogerla: si te equivocas, no la puedes revender.')}> {tr('se liga al recogerla (no se puede revender)')}</span>}
                  </td>
                  <td>
                    {a.coste?.casa && a.receta.objetoReceta !== false ? (
                      <button onClick={() => abrirOrden({ item: a.receta.objetoReceta as number, casa: a.coste!.casa!, lado: 'comprar', precio: a.coste!.precio, cantidad: 1 })}>{tr('Crear orden de compra de la receta')}</button>
                    ) : <span className="muted">-</span>}
                  </td>
                </tr>
              ))}
              {aprender.length === 0 && <tr><td colSpan={8} className="izq muted">{tr('Ninguna receta pendiente con estos filtros.')}</td></tr>}
            </tbody>
          </table>
        </div>
      </details>

      <details className="tarjeta" style={{ marginTop: 14 }}>
        <summary>{tr('{n} recetas no recomendadas (sin datos, sin ventas o servicios)', { n: num(sinDatos.length) })}</summary>
        <ul>
          {sinDatos.map((r) => (
            <li key={r.receta.hechizo}>
              {nombre(r.receta.producto)} ({tr('nivel {n}', { n: r.receta.skill })}):{' '}
              {r.motivo === 'sin-datos'
                ? tr('falta precio de {lista}', { lista: r.faltan.map(nombre).join(', ') })
                : r.motivo === 'servicio'
                  ? trx('servicio sin precio de mercado ni beneficio; materiales {coste}', { coste: <Precio v={Math.round(r.receta.mats.reduce((t, [id, n]) => t + n * (costeMaterial(id, n, null, mercado, vendedor)?.coste ?? 0), 0))} /> })
                  : tr('aún no hay ventas registradas, no se recomienda')}
            </li>
          ))}
        </ul>
      </details>

        </>
      )}

      {confirmar && (
        <Confirmar
          filas={confirmar.filas}
          ctx={confirmar.ctx}
          nombre={nombre}
          haySesion={!!sesion}
          onCerrar={() => setConfirmar(null)}
        />
      )}
    </section>
  );
}

interface FilaAprender {
  receta: Receta;
  opcion: OpcionVenta;
  coste: { precio: number; origen: string; casa: CasaId | null } | null;
  dias: number | null;
}

/** Lo más barato entre subasta (objeto de receta), vendedor e instructor. */
function costeAprender(r: Receta, datos: Datos): FilaAprender['coste'] {
  const opciones: NonNullable<FilaAprender['coste']>[] = [];
  if (r.objetoReceta !== false) {
    let mejor: { precio: number; casa: CasaId } | null = null;
    for (const c of CASA_IDS) {
      const res = datos.porCasa.get(c)?.get(r.objetoReceta);
      const p = res?.precio_min;
      // Solo cuenta un precio de subasta reciente (foto de la última semana) y con unidades a la venta.
      const reciente = !!res && res.listadas > 0 && Date.now() - new Date(res.t_foto).getTime() < 7 * 86400000;
      if (reciente && typeof p === 'number' && p > 0 && (!mejor || p < mejor.precio)) mejor = { precio: p, casa: c };
    }
    if (mejor) opciones.push({ precio: mejor.precio, origen: 'subasta', casa: mejor.casa });
  }
  if (typeof r.costeVendedor === 'number') opciones.push({ precio: r.costeVendedor, origen: 'vendedor', casa: null });
  if (typeof r.costeInstructor === 'number') opciones.push({ precio: r.costeInstructor, origen: 'instructor', casa: null });
  return opciones.sort((a, b) => a.precio - b.precio)[0] ?? null;
}

export function EnlaceObjeto({ id, objeto }: { id: number; objeto?: Objeto }) {
  if (esServicio(id)) return <NombreObjeto id={id} objeto={objeto} />; // sin página de objeto
  return <a href={`#objeto/${id}`} className="enlace-objeto"><NombreObjeto id={id} objeto={objeto} /></a>;
}

/** `2 × A + 1 × B → 1 × Poción`, con iconos; parte en líneas en pantallas estrechas. */
export function FormulaReceta({ receta, opcion, objetos }: { receta: Receta; opcion: OpcionVenta; objetos: Map<number, Objeto> }) {
  return (
    <div className="formula">
      {opcion.mats.map((m, i) => (
        <Fragment key={m.id}>
          {i > 0 && <span className="op">+</span>}
          <span className="term">{m.n} × <EnlaceObjeto id={m.id} objeto={objetos.get(m.id)} /></span>
        </Fragment>
      ))}
      <span className="op">→</span>
      <span className="term">{receta.cantidad} × <EnlaceObjeto id={receta.producto} objeto={objetos.get(receta.producto)} /></span>
    </div>
  );
}

/** Frase en lenguaje llano: qué comprar y dónde, qué fabricar, dónde venderlo y el beneficio neto. */
export function ResumenReceta({ receta, opcion, objetos }: { receta: Receta; opcion: OpcionVenta; objetos: Map<number, Objeto> }) {
  return (
    <p className="resumen-receta" aria-label={textoResumenReceta(receta, opcion, (id) => nombreObjeto(id, objetos.get(id)))}>
      {partesResumenReceta(receta, opcion).map((p, i) => {
        if (typeof p === 'string') return <Fragment key={i}>{p}</Fragment>;
        if ('objeto' in p) return <EnlaceObjeto key={i} id={p.objeto} objeto={objetos.get(p.objeto)} />;
        return <Precio key={i} v={p.precio} />;
      })}
    </p>
  );
}

function Detalle({ f, nombre, datos }: { f: FilaTabla; nombre: (id: number) => string; datos: ReturnType<typeof useDatosCtx>['datos'] }) {
  const o = f.opcion;
  const u = f.unidades || o.unidades;
  const lista = materialesNecesarios(f.receta, o, u);
  type LineaMat = (typeof lista)[number];
  const { ordenados: listaOrd, orden } = useOrden(lista, [
    { k: 'material', titulo: T('Material'), valor: (l: LineaMat) => normalizar(nombreObjeto(l.mat.id, datos.objetos.get(l.mat.id))), desc: false },
    { k: 'porReceta', titulo: T('Por receta'), valor: (l: LineaMat) => l.mat.n },
    { k: 'comprarEn', titulo: T('Comprar en'), valor: (l: LineaMat) => nombreOrigen(l.mat.origen), desc: false },
    { k: 'precio', titulo: T('Precio'), valor: (l: LineaMat) => l.mat.precio },
    { k: 'disponible', titulo: T('Disponible'), valor: (l: LineaMat) => (Number.isFinite(l.mat.profundidad) ? l.mat.profundidad : Number.MAX_SAFE_INTEGER) },
    { k: 'total', titulo: T('Total a comprar'), valor: (l: LineaMat) => l.cantidad },
  ], '');
  return (
    <div>
      <FormulaReceta receta={f.receta} opcion={o} objetos={datos.objetos} />
      <ResumenReceta receta={f.receta} opcion={o} objetos={datos.objetos} />
      <p className="muted">
        {tr(f.receta.cantidad > 1 ? 'Para {u} unidades ({c} fabricaciones de {q} unidades).' : 'Para {u} unidades ({c} fabricaciones de {q} unidad).', { u: num(u), c: num(Math.ceil(u / f.receta.cantidad)), q: f.receta.cantidad })}
        {' '}{tr('Tope por mercado: {a}/día (25 % de las ventas). Tope por materiales: {b}.', { a: num(o.maxDia), b: Number.isFinite(o.topeMat) ? num(o.topeMat) : tr('sin límite') })}
      </p>
      <div className="tabla-caja">
      <table className="sinclic">
        <thead>
          <tr>
            <ThOrden o={orden} k="material" className="izq">{tr('Material')}</ThOrden>
            <ThOrden o={orden} k="porReceta">{tr('Por receta')}</ThOrden>
            <ThOrden o={orden} k="comprarEn" className="izq">{tr('Comprar en')}</ThOrden>
            <ThOrden o={orden} k="precio">{tr('Precio')}</ThOrden>
            <ThOrden o={orden} k="disponible">{tr('Disponible')}</ThOrden>
            <ThOrden o={orden} k="total">{tr('Total a comprar')}</ThOrden>
          </tr>
        </thead>
        <tbody>
          {listaOrd.map(({ mat, cantidad }) => (
            <tr key={mat.id}>
              <td className="izq"><NombreObjeto id={mat.id} objeto={datos.objetos.get(mat.id)} /></td>
              <td>{mat.n}</td>
              <td className="izq">{nombreOrigen(mat.origen)}{mat.origen !== 'vendedor' && mat.origen !== o.casa ? ' ' + tr('(por correo)') : ''}</td>
              <td>{mat.resumen ? <PrecioMin r={mat.resumen} /> : <Precio v={mat.precio} />}</td>
              <td>{Number.isFinite(mat.profundidad) ? num(mat.profundidad) : tr('ilimitado')}</td>
              <td>{num(cantidad)}</td>
            </tr>
          ))}
        </tbody>
      </table>
      </div>
      <p>
        {trx('Vender en {casa}: venta neta {neta}, beneficio {ben} por unidad.', { casa: <b>{CASAS[o.casa].nombre}</b>, neta: <Precio v={Math.round(o.ventaNeta)} />, ben: <Precio v={Math.round(o.beneficioUnidad)} /> })}{' '}
        {f.otra ? (
          <>
            {trx('En {casa}: venta neta {neta}, coste {coste}, beneficio {ben}, margen {margen}, {u} unidades, oro/día {oro}.', {
              casa: <b>{CASAS[f.otra.casa].nombre}</b>, neta: <Precio v={Math.round(f.otra.ventaNeta)} />, coste: <Precio v={Math.round(f.otra.costeUnidad)} />,
              ben: <Precio v={Math.round(f.otra.beneficioUnidad)} />, margen: pct(f.otra.margen), u: num(f.otra.unidades), oro: <Precio v={Math.round(f.otra.oroDia)} />,
            })}
          </>
        ) : (
          <span className="muted">{tr('En la otra casa no hay ventas registradas de {nombre}.', { nombre: nombre(f.receta.producto) })}</span>
        )}
      </p>
    </div>
  );
}

function Confirmar({ filas, ctx, nombre, haySesion, onCerrar }: { filas: FilaPlan[]; ctx: CtxCompra; nombre: (id: number) => string; haySesion: boolean; onCerrar: () => void }) {
  const { ordenes, alVendedor } = useMemo(() => construirOrdenes(filas, nombre, Date.now(), ctx), [filas, nombre, ctx]);
  const [riesgo, setRiesgo] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [guardando, setGuardando] = useState(false);

  const comprometido = ordenes.filter((o) => o.lado === 'comprar').reduce((s, o) => s + (o.oro_max ?? 0), 0);
  const lineas = useMemo(() => lineasCompra(filas.filter((f) => f.unidades > 0), ctx), [filas, ctx]);
  const inversion = lineas.reduce((s, l) => s + l.compra.total, 0);
  const avisos: string[] = [];
  for (const l of lineas) if (l.suba) avisos.push(tr('{n}: ha subido mucho en la última hora (de {a} a {b}).', { n: nombre(l.id), a: precioTexto(l.suba.de), b: precioTexto(l.suba.a) }));
  for (const f of filas) {
    const n = nombre(f.receta.producto);
    if (f.opcion.viejo) avisos.push(tr('{n}: algún dato (producto o materiales) tiene más de 3 horas.', { n }));
    if (f.opcion.fiab === 'baja') avisos.push(tr('{n}: la fiabilidad de los datos de venta en {casa} es baja.', { n, casa: CASAS[f.opcion.casa].nombre }));
  }
  if (inversion > INVERSION_AVISO) avisos.push(tr('La inversión ({precio}) supera los 1000 oro.', { precio: precioTexto(Math.round(inversion)) }));

  const crear = async () => {
    setError(null);
    setGuardando(true);
    const res = await supabase.from('orden').insert(ordenes);
    setGuardando(false);
    if (res.error) setError(res.error.message);
    else {
      onCerrar();
      window.location.hash = '#ordenes';
    }
  };

  return (
    <div className="fondo-modal" onMouseDown={(e) => { if (e.target === e.currentTarget) onCerrar(); }}>
      <div className="modal" role="dialog" aria-label={tr('Crear órdenes de fabricación')}>
        <h2>{tr('Crear órdenes')}</h2>
        <p>
          {trx('Se crearán {n} órdenes ({c} de compra y {v} de venta), que caducan en 24 horas. Oro comprometido en compras (tope): {oro}.', {
            n: <b>{num(ordenes.length)}</b>, c: num(ordenes.filter((o) => o.lado === 'comprar').length), v: num(ordenes.filter((o) => o.lado === 'vender').length), oro: <b><Precio v={comprometido} /></b>,
          })}
        </p>
        {alVendedor.length > 0 && (
          <p>
            {tr('Comprar al vendedor (sin orden):')}{' '}
            {alVendedor.map((v) => tr('{n} × {nombre} ({precio} c/u)', { n: v.cantidad, nombre: nombre(v.id), precio: precioTexto(v.precio) })).join(', ')}.
          </p>
        )}
        {avisos.length > 0 && (
          <div className="avisos" role="alert">
            <b>{tr('Ojo, revisa esto antes de crear las órdenes:')}</b>
            <ul>{avisos.map((a) => <li key={a}>{a}</li>)}</ul>
            <label>
              <input type="checkbox" checked={riesgo} onChange={(e) => setRiesgo(e.target.checked)} />
              {tr('Entiendo el riesgo')}
            </label>
          </div>
        )}
        {error && <div className="error">{tr('No se pudieron crear: {error}', { error })}</div>}
        {!haySesion && <p className="muted">{tr('Tienes que entrar con tu email para crear órdenes.')}</p>}
        <div className="modal-pie">
          <button onClick={onCerrar}>{tr('Cancelar')}</button>
          <button className="primario" onClick={crear} disabled={guardando || !haySesion || ordenes.length === 0 || (avisos.length > 0 && !riesgo)}>
            {guardando ? tr('Creando...') : tr('Crear órdenes')}
          </button>
        </div>
      </div>
    </div>
  );
}

/** Hora de la última foto de ofertas de cada casa; en ámbar si tiene más de 70 minutos. */
export function FotosLibro({ libro, estado, error, ahora }: { libro: Libro | null; estado: EstadoCarga; error: string | null; ahora: number }) {
  if (estado === 'cargando' && !libro) return <p className="muted">{tr('Cargando las ofertas reales...')}</p>;
  if (!libro) return <p className="ambar">{tr('No se pudieron cargar las ofertas reales ({error}): los costes de abajo son orientativos.', { error: error ?? '?' })}</p>;
  return (
    <p>
      {CASA_IDS.map((c) => {
        const f = libro.fotos[c];
        if (!f) return null;
        const t = new Date(f).getTime();
        const vieja = ahora - t > FOTO_VIEJA_MS;
        return (
          <span key={c} className={vieja ? 'ambar' : 'muted'} style={{ marginRight: 14 }}
            title={vieja ? tr('Esta foto tiene más de 70 minutos: puede que ya haya otra más nueva.') : undefined}>
            {tr('Ofertas de {casa} de las {hora}', { casa: CASAS[c].nombre, hora: soloHoraMadrid.format(t) })}
            {vieja ? ' · ' + tr('hace {t}', { t: duracion(ahora - t) }) : ''}
          </span>
        );
      })}
      {estado === 'cargando' && <span className="muted">{tr('Actualizando...')}</span>}
    </p>
  );
}

interface VistaProps {
  plan: Plan;
  datos: Datos;
  nombre: (id: number) => string;
  existencias: Existencias;
  /** se están descontando las existencias del plan */
  conExistencias: boolean;
  estadoLibro: EstadoCarga;
  progreso: Map<number, ProgresoMaterial> | null;
  onCrear: () => void;
  /** plan de "Dar salida a lo que tengo" (las cifras de beneficio no se enseñan como en el plan de hoy) */
  salida?: boolean;
}

/** Plan en tres pasos (Comprar, Fabricar, Vender). */
function PlanVista({ plan, datos, nombre, existencias, conExistencias, estadoLibro, progreso, onCrear, salida }: VistaProps) {
  const nPociones = plan.filas.reduce((s, f) => s + f.unidades, 0);
  const orientativo = plan.compra.some((l) => l.orientativo);
  const ven = (l: LineaMaterial): CasaId | null => {
    const f = plan.filas.find((x) => l.usos.some((u) => u.producto === x.receta.producto));
    return f ? f.opcion.casa : null;
  };
  const tienesTexto = plan.yaTienes > 0;
  const resumen = tienesTexto
    ? trx(plan.filas.length === 1 ? 'Inviertes {inv} hoy (y usas {ya} que ya tienes), fabricas {n} pociones de {tipos} tipo y esperas ganar {ben} (si se vende todo al precio medio).' : 'Inviertes {inv} hoy (y usas {ya} que ya tienes), fabricas {n} pociones de {tipos} tipos y esperas ganar {ben} (si se vende todo al precio medio).', {
      inv: <b><Precio v={Math.round(plan.inversion)} /></b>, ya: <b><Precio v={Math.round(plan.yaTienes)} /></b>, n: <b>{num(nPociones)}</b>, tipos: <b>{num(plan.filas.length)}</b>, ben: <b><Precio v={Math.round(plan.beneficio)} /></b>,
    })
    : trx(plan.filas.length === 1 ? 'Inviertes {inv}, fabricas {n} pociones de {tipos} tipo y esperas ganar {ben} (si se vende todo al precio medio).' : 'Inviertes {inv}, fabricas {n} pociones de {tipos} tipos y esperas ganar {ben} (si se vende todo al precio medio).', {
      inv: <b><Precio v={Math.round(plan.inversion)} /></b>, n: <b>{num(nPociones)}</b>, tipos: <b>{num(plan.filas.length)}</b>, ben: <b><Precio v={Math.round(plan.beneficio)} /></b>,
    });
  return (
    <>
      {salida
        ? <p className="plan-resumen">{trx('Plan para dar salida a lo que tenías: compras {inv} y fabricas {n} pociones de {tipos}. Lo que ya tenías cuenta como comprado.', { inv: <b><Precio v={Math.round(plan.inversion)} /></b>, n: <b>{num(nPociones)}</b>, tipos: <b>{num(plan.filas.length)}</b> })}</p>
        : <p className="plan-resumen">{resumen}</p>}
      {orientativo && (
        <div className="nota" role="status">
          {estadoLibro === 'cargando'
            ? tr('Precios orientativos: se están cargando las ofertas reales de la última hora.')
            : tr('Precio orientativo: no tenemos las ofertas reales, así que lo que pagarás puede ser más. Pulsa Actualizar precios ahora.')}
        </div>
      )}

      <h4 className="paso"><span className="num-paso">1</span> {tr('Comprar')}</h4>
      <div className="recetas-plan">
        {plan.compra.map((l) => (
          <MaterialPlan key={l.id} l={l} datos={datos} nombre={nombre} existencias={existencias} conExistencias={conExistencias} ventaCasa={ven(l)} prog={progreso?.get(l.id) ?? null} />
        ))}
      </div>

      <h4 className="paso"><span className="num-paso">2</span> {tr('Fabricar')}</h4>
      <div className="recetas-plan">
        {plan.filas.map((f) => {
          const o = f.opcion;
          const crafts = Math.ceil(f.unidades / f.receta.cantidad);
          return (
            <div className="receta-plan" key={f.receta.hechizo}>
              <FormulaReceta receta={f.receta} opcion={o} objetos={datos.objetos} />
              <ResumenReceta receta={f.receta} opcion={o} objetos={datos.objetos} />
              <p>
                {trx(crafts === 1 ? 'Repite {n} vez → obtienes {u} pociones.' : 'Repite {n} veces → obtienes {u} pociones.', { n: <b>{num(crafts)}</b>, u: <b>{num(f.unidades)}</b> })}
                <span className="muted"> {nombreProfesion(profesionDe(f.receta))} {f.receta.skill}{f.receta.transmutacion ? tr(' · Transmutación (1 al día)') : ''}.</span>
              </p>
              <p className="muted">
                {trx('Coste {coste} → venta neta {neta} → beneficio {ben} por unidad.', { coste: <Precio v={Math.round(o.costeUnidad)} />, neta: <Precio v={Math.round(o.ventaNeta)} />, ben: <b><Precio v={Math.round(o.beneficioUnidad)} /></b> })}
              </p>
            </div>
          );
        })}
      </div>

      <h4 className="paso"><span className="num-paso">3</span> {tr('Vender')}</h4>
      <div className="recetas-plan">
        {plan.filas.map((f) => {
          const o = f.opcion;
          return (
            <div className="receta-plan" key={f.receta.hechizo}>
              <p>
                {trx('{n} × {objeto} en {casa}.', { n: <b>{num(f.unidades)}</b>, objeto: <EnlaceObjeto id={f.receta.producto} objeto={datos.objetos.get(f.receta.producto)} />, casa: <b>{CASAS[o.casa].nombre}</b> })}
                {' '}{trx('Ponlas a {precio} (precio medio de venta); no aceptes menos de {min}.', { precio: <Precio v={Math.round(o.precioVenta)} />, min: <Precio v={Math.max(1, Math.round(o.precioVenta * FACTOR_VENTA_MIN))} /> })}
              </p>
              <p className="muted">
                {tr('Se venden {n} al día en {casa}: tus {u} son el {p} de las ventas diarias.', { n: ventasTxt(o.ventasDia), casa: CASAS[o.casa].nombre, u: num(f.unidades), p: pct(o.ventasDia > 0 ? f.unidades / o.ventasDia : 0) })}
                {' '}{trx('Ingreso neto esperado: {precio}.', { precio: <Precio v={Math.round(o.ventaNeta * f.unidades)} /> })}
                {o.casa === 116 && ' ' + tr('Se envía por correo al alt.')}
              </p>
            </div>
          );
        })}
      </div>
      <p><button className="primario" onClick={onCrear}>{tr('Crear órdenes del plan')}</button></p>
    </>
  );
}

export function MaterialPlan({ l, datos, nombre, existencias, conExistencias, ventaCasa, prog }: {
  l: LineaMaterial; datos: Datos; nombre: (id: number) => string; existencias: Existencias; conExistencias: boolean; ventaCasa: CasaId | null; prog: ProgresoMaterial | null;
}) {
  const det = existencias.detalle.get(l.id);
  const totalTengo = existencias.total.get(l.id) ?? 0;
  const apil = datos.objetos.get(l.id)?.apilable ?? true;
  const c = l.compra;
  const hayExist = existencias.filas > 0;
  return (
    <div className="receta-plan mat-plan">
      <p>
        <b><EnlaceObjeto id={l.id} objeto={datos.objetos.get(l.id)} /></b>{' '}
        <span className="muted">{tr('· para {para}', { para: l.usos.slice(0, 3).map((d) => `${num(d.cantidad)} × ${nombre(d.producto)}`).join(', ') + (l.usos.length > 3 ? ' ' + tr('y {n} más', { n: l.usos.length - 3 }) : '') })}</span>
      </p>
      {conExistencias && hayExist ? (
        l.tienes > 0 ? (
          <p>
            {tr('Necesitas {n}. Tienes {t} ({det})', { n: num(l.necesaria), t: num(totalTengo), det: det ? textoDetalle(det) : '' })}
            {' → '}{l.comprar > 0 ? <b>{tr('compra solo {c}', { c: num(l.comprar) })}</b> : <b className="pos">{tr('ya los tienes todos, no compres')}</b>}.
          </p>
        ) : <p>{tr('Necesitas {n}. No tienes ninguno.', { n: num(l.necesaria) })}</p>
      ) : <p>{tr('Necesitas {n}.', { n: num(l.necesaria) })}</p>}

      {prog && (
        <p className={prog.pendiente > 0 ? 'ambar' : 'pos'}>
          {prog.pendiente > 0
            ? tr('Progreso: tienes {t} de {n}; te faltan {p}.', { t: num(prog.tienes), n: num(prog.necesaria), p: num(prog.pendiente) })
            : tr('Progreso: tienes {t} de {n}. Material completo.', { t: num(prog.tienes), n: num(prog.necesaria) })}
          {prog.precioRef !== null && <span className="muted"> {trx('Al fijar el plan lo mejor estaba a {precio}.', { precio: <Precio v={prog.precioRef} /> })}</span>}
        </p>
      )}

      {l.comprar > 0 && c.tramos.map((t) => {
        const extra = t.origen !== 'vendedor' && ventaCasa !== null && t.origen !== ventaCasa ? ' ' + tr('Más {c} de correo por unidad.', { c: precioTexto(Math.round(correoUnidad(apil))) }) : '';
        if (t.origen === 'vendedor') {
          return <p key="v">{trx('Compra {n} al vendedor a {precio} cada uno.', { n: <b>{num(t.n)}</b>, precio: <Precio v={t.desde} /> })}</p>;
        }
        if (l.orientativo) {
          return <p key={t.origen}>{trx('Compra {n} en {casa} a unos {precio} cada uno (precio orientativo).', { n: <b>{num(t.n)}</b>, casa: <b>{CASAS[t.origen].nombre}</b>, precio: <Precio v={t.desde} /> })}{extra}</p>;
        }
        return (
          <p key={t.origen}>
            {t.hasta > t.desde
              ? trx('Compra {n} en {casa}: de {desde} a {hasta} (media {media}).', { n: <b>{num(t.n)}</b>, casa: <b>{CASAS[t.origen].nombre}</b>, desde: <Precio v={t.desde} />, hasta: <Precio v={t.hasta} />, media: <Precio v={Math.round(t.sinCorreo / t.n)} /> })
              : trx('Compra {n} en {casa} a {precio} cada uno.', { n: <b>{num(t.n)}</b>, casa: <b>{CASAS[t.origen].nombre}</b>, precio: <Precio v={t.desde} /> })}
            {extra}
          </p>
        );
      })}
      {c.falta > 0 && l.comprar > 0 && (
        <p className="neg">{c.disponibles > 0 ? tr('Solo hay {d} a la venta: faltan {f}.', { d: num(c.disponibles), f: num(c.falta) }) : tr('Ahora no hay ninguno a la venta: faltan {f}.', { f: num(c.falta) })}</p>
      )}

      {l.comprar > 0 && l.noPagues !== null && l.noPagues > 0 && (
        <>
          <p>
            <b>{tr('No pagues más de')}</b> <b><Precio v={Math.floor(l.noPagues)} /></b> {tr('por unidad')} <Ayuda t="noPagues" />
            {l.hayHasta !== null && Number.isFinite(l.hayHasta) && <> {tr('Hay {m} a ese precio o menos.', { m: num(l.hayHasta) })}</>}
          </p>
          <p className="muted">{tr('Si en el juego lo ves más caro, no compres: avisa con Actualizar precios.')}</p>
        </>
      )}
      {l.comprar > 0 && l.noPagues !== null && l.noPagues <= 0 && <p className="neg">{tr('Con los precios de ahora este material ya no deja beneficio: no lo compres.')}</p>}

      {l.suba && (
        <div className="avisos" role="alert">
          <b>{trx('Ha subido mucho en la última hora (de {a} a {b}). Puede que alguien haya comprado todo lo barato.', { a: <Precio v={l.suba.de} />, b: <Precio v={l.suba.a} /> })}</b>
        </div>
      )}
      {prog?.caro && (
        <div className="avisos" role="alert">
          <b>
            {prog.actual === null
              ? tr('Ya no hay unidades a la venta a un precio razonable. No sigas comprando: suelta el plan y recalcula.')
              : trx('Ahora lo más barato está a {actual}, por encima de {limite}, lo máximo que se podía pagar al fijar el plan. No compres a ese precio: suelta el plan y recalcula.', { actual: <Precio v={prog.actual} />, limite: <Precio v={Math.floor(prog.noPagues ?? 0)} /> })}
          </b>
        </div>
      )}
      {l.comprar > 0 && (
        <p className="muted">
          {trx('Coste de lo que compras: {total}.', { total: <b><Precio v={Math.round(c.total)} /></b> })}
        </p>
      )}
    </div>
  );
}

function Venta({ s }: { s: { casa: CasaId | 0; neto: number; capacidad: number | null } }) {
  return <>{nombreCasa(s.casa)}: <b><Precio v={Math.round(s.neto)} /></b></>;
}

/** "Con lo que ya tienes": qué fabricar o vender con tus existencias, y dónde vender lo ya hecho. */
function ConLoQueTienes({ inv, error, hayExist, antig, filas, terminados, exist, datos, nombre }: {
  inv: FilaInventario[] | null; error: string | null; hayExist: boolean; antig: number | null; filas: FilaYaTienes[]; terminados: ProductoTerminado[];
  exist: Existencias; datos: Datos; nombre: (id: number) => string;
}) {
  const [verTodas, setVerTodas] = useState(false);
  const visibles = verTodas ? filas : filas.slice(0, 6);
  return (
    <div className="tarjeta ya-tienes">
      <h3>{tr('Con lo que ya tienes')}</h3>
      {error && <p className="neg">{tr('No se pudieron cargar tus existencias: {error}', { error })}</p>}
      {!inv && !error && <p className="muted">{tr('Cargando tus existencias...')}</p>}
      {inv && !hayExist && (
        <div className="nota">
          {tr('Todavía no sabemos qué tienes. Hace falta: addon 0.10.2 o superior, tu clave personal en config.txt (ORDENES_CLAVE, se crea en Órdenes → "Conectar con el addon") y entrar en el juego con cada personaje y abrir el banco y el buzón.')}
        </div>
      )}
      {hayExist && (
        <>
          {antig !== null && (
            <p className={antig > 24 * 3600000 ? 'ambar' : 'muted'}>
              {tr('Tus existencias son de hace {t} (la lectura más antigua). Entra al juego y abre banco y buzón para ponerlas al día.', { t: duracion(antig) })}
            </p>
          )}
          <h4>{tr('Qué hacer con lo que tienes')}</h4>
          {filas.length === 0 ? (
            <p className="muted">{tr('Con lo que tienes ahora no puedes fabricar ninguna receta de las que sabes (ni te falta solo un material).')}</p>
          ) : (
            <div className="recetas-plan">
              {visibles.map((f) => (
                <div className="receta-plan" key={f.receta.hechizo}>
                  <p>
                    <b>{num(f.unidades)} × <EnlaceObjeto id={f.receta.producto} objeto={datos.objetos.get(f.receta.producto)} /></b>{' '}
                    {f.falta
                      ? <span className="ambar">{trx('· casi: te falta {n} × {mat}{coste}', {
                        n: num(f.falta.n), mat: <EnlaceObjeto id={f.falta.id} objeto={datos.objetos.get(f.falta.id)} />,
                        coste: f.falta.coste !== null ? <> (≈ <Precio v={Math.round(f.falta.coste)} />)</> : '',
                      })}</span>
                      : <span className="pos">{tr('· ya puedes fabricarlas')}</span>}
                  </p>
                  {f.mejor === null ? (
                    <p className="muted">{tr('No hay precios para comparar.')}</p>
                  ) : (
                    <p>
                      {f.mejor === 'fabricar'
                        ? <b>{tr('Fabrícalas y vende')}</b>
                        : <b>{tr('Mejor vende los materiales tal cual')}</b>}
                      {f.salida && f.netoFabricar !== null && <> · {trx('fabricar y vender en {sitio}: te quedan {neto}', { sitio: nombreCasa(f.salida.casa), neto: <Precio v={Math.round(f.netoFabricar)} /> })}</>}
                      {' · '}{trx('vender los materiales: {neto}', { neto: <Precio v={Math.round(f.netoMateriales)} /> })}
                      {f.materialesSinPrecio > 0 && <span className="muted"> {tr('(algún material no tiene precio)')}</span>}
                    </p>
                  )}
                  {f.salida && f.salida.capacidad !== null && (
                    <p className="muted">{tr('En {casa} aguanta unas {n} al día.', { casa: nombreCasa(f.salida.casa), n: num(f.salida.capacidad) })}</p>
                  )}
                </div>
              ))}
            </div>
          )}
          {filas.length > 6 && <p><button type="button" onClick={() => setVerTodas((v) => !v)}>{verTodas ? tr('Ver menos') : tr('Ver las {n} recetas', { n: num(filas.length) })}</button></p>}

          {terminados.length > 0 && (
            <>
              <h4>{tr('Pociones ya hechas que tienes')}</h4>
              <div className="recetas-plan">
                {terminados.map((t) => (
                  <div className="receta-plan" key={t.item}>
                    <p>
                      <b>{num(t.n)} × <EnlaceObjeto id={t.item} objeto={datos.objetos.get(t.item)} /></b>{' '}
                      <span className="muted">({textoDetalle(exist.detalle.get(t.item) ?? [])})</span>
                    </p>
                    {t.salidas.length === 0 ? (
                      <p className="muted">{tr('No hay precios de venta de {nombre}.', { nombre: nombre(t.item) })}</p>
                    ) : (
                      <p>
                        {trx('Véndelas mejor en {sitio}', { sitio: <b><Venta s={t.salidas[0]} /></b> })}
                        {t.salidas[1] && <span className="muted"> · {tr('la otra opción:')} <Venta s={t.salidas[1]} /></span>}
                        {' '}<span className="muted">{tr('(neto por unidad, tras comisión)')}</span>
                        {t.salidas[0].capacidad !== null && <span className="muted"> · {tr('aguanta unas {n} al día', { n: num(t.salidas[0].capacidad) })}</span>}
                      </p>
                    )}
                  </div>
                ))}
              </div>
            </>
          )}
        </>
      )}
    </div>
  );
}
