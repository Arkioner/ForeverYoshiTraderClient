import { useEffect, useMemo, useState } from 'react';
import { filtrarTodas, rentabilidadTodas, resumenPorProfesion, type FilaTodas } from './cadena';
import { useDatosCtx } from './contexto';
import { vendedorConfirmado } from './fabricar';
import { T, comparar, tr, trx } from './i18n';
import { Fiabilidad, NombreObjeto, Precio, nombreObjeto, num, ventasTxt } from './formato';
import { nivelFiab, normalizar } from './calculos';
import { DetalleMovil, TarjetaMovil, ThOrden, useEsMovil, useOrden } from './movil';
import { cargarRecetas, vendedorTodas, type RecetaTodas } from './recetasTodas';
import { CASAS } from './tipos';

const POR_PAGINA = 100;

/** Pestaña "Fabricar (todas las profesiones)": las recetas más rentables de todas las profesiones con los precios de ahora. */
export default function FabricarTodas() {
  const { datos } = useDatosCtx();
  const movil = useEsMovil();
  const [recetas, setRecetas] = useState<RecetaTodas[] | null>(null);
  const [fallo, setFallo] = useState(false);
  const [profesion, setProfesion] = useState('');
  const [ventasMin, setVentasMin] = useState(3);
  const [ocultarIncompletas, setOcultarIncompletas] = useState(true);
  const [soloFiable, setSoloFiable] = useState(true);
  const [pagina, setPagina] = useState(0);

  useEffect(() => {
    let vivo = true;
    cargarRecetas().then((i) => vivo && setRecetas(i.todas)).catch(() => vivo && setFallo(true));
    return () => { vivo = false; };
  }, []);

  // El cálculo pesado (todas las recetas) solo se rehace cuando cambian los datos, no con los filtros.
  const todas = useMemo(() => {
    if (!recetas) return null;
    const vendedor = { ...vendedorTodas(), ...vendedorConfirmado(datos.vendedorItems.values()) };
    return rentabilidadTodas(recetas, datos, vendedor);
  }, [recetas, datos]);

  const profesionesBase = useMemo(() => (recetas ? [...new Set(recetas.map((r) => r.profesion))] : []), [recetas]);
  const profesiones = [...profesionesBase].sort((a, b) => comparar(tr(a), tr(b)));
  const sinProfesion = useMemo(
    () => (todas ? filtrarTodas(todas, { profesion: '', ventasMin, ocultarIncompletas, soloFiable }) : []),
    [todas, ventasMin, ocultarIncompletas, soloFiable],
  );
  const resumen = useMemo(() => resumenPorProfesion(sinProfesion), [sinProfesion]);
  const filtradas = useMemo(() => (profesion ? sinProfesion.filter((f) => f.receta.profesion === profesion) : sinProfesion), [sinProfesion, profesion]);

  const { ordenados: filas, selector, orden } = useOrden(filtradas, [
    { k: 'oro', titulo: T('Oro/día prudente'), valor: (f: FilaTodas) => f.oroDia },
    { k: 'benef', titulo: T('Beneficio por unidad'), valor: (f: FilaTodas) => f.beneficio },
    { k: 'ventas', titulo: T('Ventas/día'), valor: (f: FilaTodas) => f.ventasDia },
    { k: 'coste', titulo: T('Coste por unidad'), valor: (f: FilaTodas) => f.costeUnidad, desc: false },
    { k: 'nivel', titulo: T('Nivel de profesión'), valor: (f: FilaTodas) => f.receta.skill, desc: false },
    { k: 'producto', titulo: T('Producto'), valor: (f: FilaTodas) => normalizar(nombreObjeto(f.receta.producto, datos.objetos.get(f.receta.producto))), desc: false },
    { k: 'profesion', titulo: T('Profesión'), valor: (f: FilaTodas) => tr(f.receta.profesion).toLowerCase(), desc: false },
    { k: 'casa', titulo: T('Vender en'), valor: (f: FilaTodas) => CASAS[f.casa].nombre, desc: false },
    { k: 'neto', titulo: T('Neto por unidad'), valor: (f: FilaTodas) => f.neto },
    { k: 'fiab', titulo: T('Fiabilidad'), valor: (f: FilaTodas) => nivelFiab(f.producto) },
  ], 'oro');

  const paginas = Math.max(1, Math.ceil(filas.length / POR_PAGINA));
  const pag = Math.min(pagina, paginas - 1);
  const visibles = filas.slice(pag * POR_PAGINA, (pag + 1) * POR_PAGINA);
  const cambia = <T,>(set: (v: T) => void) => (v: T) => { set(v); setPagina(0); };

  if (fallo) return <p className="error">{tr('No se pudieron cargar las recetas.')}</p>;
  if (!todas) return <div className="cargando">{tr('Cargando recetas...')}</div>;

  const nombreProd = (f: FilaTodas) => (
    <a href={`#objeto/${f.receta.producto}`} className="enlace-objeto"><NombreObjeto id={f.receta.producto} objeto={datos.objetos.get(f.receta.producto)} /></a>
  );
  const marcas = (f: FilaTodas) => (
    <>
      {f.incompleto && <span className="neg" title={tr('Algún material no tiene precio: el coste real es mayor.')}> {tr('· incompleta')}</span>}
      {f.transmutacion && <span className="muted"> {tr('· con tiempo de reutilización')}</span>}
    </>
  );

  return (
    <div>
      <div className="nota">
        <b>{tr('Para fabricarlas necesitas la profesión y la receta; el oro/día supone que vendes al precio actual.')}</b>
        {' '}{tr('El "oro/día prudente" es el beneficio por unidad por el 25 % de lo que se vende al día. Es una guía para comparar, no una promesa de ganancia.')}
        {' '}{tr('El precio de venta es prudente: el menor entre el precio mínimo actual y el precio medio al que se ha vendido (si ya hay ventas).')}
      </div>

      <div className="resumen-prof">
        <h3>{tr('Qué profesión compensa subir')}</h3>
        {resumen.length === 0 ? <p className="muted">{tr('Ninguna receta cumple los filtros ahora mismo.')}</p> : (
          <ul className="lista-simple">
            {resumen.map((p) => (
              <li key={p.profesion}>
                <button type="button" className={`enlace-boton ${profesion === p.profesion ? 'on' : ''}`} onClick={() => cambia(setProfesion)(profesion === p.profesion ? '' : p.profesion)}>{tr(p.profesion)}</button>
                : {trx(p.recetas === 1 ? '{n} receta rentable, hasta unos {precio}/día' : '{n} recetas rentables, hasta unos {precio}/día', { n: num(p.recetas), precio: <Precio v={Math.round(p.mejorOroDia)} /> })}
              </li>
            ))}
          </ul>
        )}
      </div>

      <div className="filtros">
        <label>{tr('Profesión')}
          <select value={profesion} onChange={(e) => cambia(setProfesion)(e.target.value)}>
            <option value="">{tr('Todas')}</option>
            {profesiones.map((p) => <option key={p} value={p}>{tr(p)}</option>)}
          </select>
        </label>
        <label>{tr('Ventas/día mínimas')}
          <input type="number" min={0} step={0.5} value={ventasMin} onChange={(e) => cambia(setVentasMin)(Number(e.target.value) || 0)} />
        </label>
        <label className="check">
          <input type="checkbox" checked={ocultarIncompletas} onChange={(e) => cambia(setOcultarIncompletas)(e.target.checked)} />
          {tr('Ocultar incompletas (materiales sin precio)')}
        </label>
        <label className="check">
          <input type="checkbox" checked={soloFiable} onChange={(e) => cambia(setSoloFiable)(e.target.checked)} />
          {tr('Solo fiabilidad media o alta')}
        </label>
      </div>
      <div className="pie-tabla"><span>{tr('{n} recetas rentables', { n: num(filas.length) })}</span></div>
      {movil && selector}
      {movil ? (
        <div>
          {visibles.map((f) => (
            <TarjetaMovil key={f.receta.hechizo}
              titulo={<>{nombreProd(f)}<span className="muted"> · {tr(f.receta.profesion)} {f.receta.skill}</span>{marcas(f)}</>}
              cifras={[
                { etiqueta: tr('Coste/u'), valor: <Precio v={Math.round(f.costeUnidad)} /> },
                { etiqueta: tr('Beneficio/u'), valor: <Precio v={Math.round(f.beneficio)} /> },
                { etiqueta: tr('Oro/día'), valor: <Precio v={Math.round(f.oroDia)} /> },
              ]}
              detalle={<DetalleMovil filas={[
                { etiqueta: tr('Mejor casa de venta'), valor: CASAS[f.casa].nombre },
                { etiqueta: tr('Precio de venta usado'), valor: <Precio v={f.precioVenta} /> },
                { etiqueta: tr('Neto/u'), valor: <Precio v={Math.round(f.neto)} /> },
                { etiqueta: tr('Ventas/día'), valor: ventasTxt(f.ventasDia) },
                { etiqueta: tr('Unidades/día prudentes'), valor: num(f.unidadesDia) },
                { etiqueta: tr('Fiabilidad'), valor: <Fiabilidad r={f.producto} /> },
              ]} />}
            />
          ))}
          {visibles.length === 0 && <p className="muted">{tr('No hay recetas con estos filtros.')}</p>}
        </div>
      ) : (
        <div className="tabla-caja">
          <table>
            <thead>
              <tr>
                <ThOrden o={orden} k="producto" className="izq">{tr('Producto')}</ThOrden>
                <ThOrden o={orden} k="profesion" className="izq" title={tr('Profesión y nivel de profesión que pide la receta.')}>{tr('Profesión')}</ThOrden>
                <ThOrden o={orden} k="coste" title={tr('Lo que cuestan los materiales por unidad fabricada (con el correo de lo que viene de la otra casa).')}>{tr('Coste/u')}</ThOrden>
                <ThOrden o={orden} k="casa" className="izq" title={tr('Casa donde sale más oro al día.')}>{tr('Vender en')}</ThOrden>
                <ThOrden o={orden} k="neto" title={tr('Precio de venta prudente (el menor entre el mínimo actual y el precio medio de venta) menos la comisión de la casa.')}>{tr('Neto/u')}</ThOrden>
                <ThOrden o={orden} k="benef" title={tr('Neto menos coste por unidad.')}>{tr('Beneficio/u')}</ThOrden>
                <ThOrden o={orden} k="ventas" title={tr('Unidades que se venden de media cada día.')}>{tr('Ventas/día')}</ThOrden>
                <ThOrden o={orden} k="oro" title={tr('Beneficio por unidad × el 25 % de las ventas diarias.')}>{tr('Oro/día prudente')}</ThOrden>
                <ThOrden o={orden} k="fiab">{tr('Fiabilidad')}</ThOrden>
              </tr>
            </thead>
            <tbody>
              {visibles.map((f) => (
                <tr key={f.receta.hechizo} onClick={() => { window.location.hash = `#objeto/${f.receta.producto}`; }}>
                  <td className="izq">{nombreProd(f)}{marcas(f)}</td>
                  <td className="izq">{tr(f.receta.profesion)} {f.receta.skill}</td>
                  <td><Precio v={Math.round(f.costeUnidad)} /></td>
                  <td className="izq">{CASAS[f.casa].nombre}</td>
                  <td><Precio v={Math.round(f.neto)} /></td>
                  <td><Precio v={Math.round(f.beneficio)} /></td>
                  <td>{ventasTxt(f.ventasDia)}</td>
                  <td><b><Precio v={Math.round(f.oroDia)} /></b></td>
                  <td><Fiabilidad r={f.producto} /></td>
                </tr>
              ))}
              {visibles.length === 0 && <tr><td colSpan={9} className="izq muted">{tr('No hay recetas con estos filtros.')}</td></tr>}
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
    </div>
  );
}
