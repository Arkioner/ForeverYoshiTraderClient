import { useEffect, useMemo, useState } from 'react';
import { filtrarTodas, rentabilidadTodas, resumenPorProfesion, type FilaTodas } from './cadena';
import { useDatosCtx } from './contexto';
import { vendedorConfirmado } from './fabricar';
import { Fiabilidad, NombreObjeto, Precio, num } from './formato';
import { DetalleMovil, TarjetaMovil, useEsMovil, useOrden } from './movil';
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

  const profesiones = useMemo(() => (recetas ? [...new Set(recetas.map((r) => r.profesion))].sort((a, b) => a.localeCompare(b, 'es')) : []), [recetas]);
  const sinProfesion = useMemo(
    () => (todas ? filtrarTodas(todas, { profesion: '', ventasMin, ocultarIncompletas, soloFiable }) : []),
    [todas, ventasMin, ocultarIncompletas, soloFiable],
  );
  const resumen = useMemo(() => resumenPorProfesion(sinProfesion), [sinProfesion]);
  const filtradas = useMemo(() => (profesion ? sinProfesion.filter((f) => f.receta.profesion === profesion) : sinProfesion), [sinProfesion, profesion]);

  const { ordenados: filas, selector } = useOrden(filtradas, [
    { k: 'oro', titulo: 'Oro/día prudente', valor: (f: FilaTodas) => f.oroDia },
    { k: 'benef', titulo: 'Beneficio por unidad', valor: (f: FilaTodas) => f.beneficio },
    { k: 'ventas', titulo: 'Ventas/día', valor: (f: FilaTodas) => f.ventasDia },
    { k: 'coste', titulo: 'Coste por unidad', valor: (f: FilaTodas) => f.costeUnidad, desc: false },
    { k: 'nivel', titulo: 'Nivel de profesión', valor: (f: FilaTodas) => f.receta.skill, desc: false },
  ], 'oro');

  const paginas = Math.max(1, Math.ceil(filas.length / POR_PAGINA));
  const pag = Math.min(pagina, paginas - 1);
  const visibles = filas.slice(pag * POR_PAGINA, (pag + 1) * POR_PAGINA);
  const cambia = <T,>(set: (v: T) => void) => (v: T) => { set(v); setPagina(0); };

  if (fallo) return <p className="error">No se pudieron cargar las recetas.</p>;
  if (!todas) return <div className="cargando">Cargando recetas...</div>;

  const nombreProd = (f: FilaTodas) => (
    <a href={`#objeto/${f.receta.producto}`} className="enlace-objeto"><NombreObjeto id={f.receta.producto} objeto={datos.objetos.get(f.receta.producto)} /></a>
  );
  const marcas = (f: FilaTodas) => (
    <>
      {f.incompleto && <span className="neg" title="Algún material no tiene precio: el coste real es mayor."> · incompleta</span>}
      {f.transmutacion && <span className="muted"> · con tiempo de reutilización</span>}
    </>
  );

  return (
    <div>
      <div className="nota">
        <b>Para fabricarlas necesitas la profesión y la receta; el oro/día supone que vendes al precio actual.</b>
        {' '}El "oro/día prudente" es el beneficio por unidad por el 25 % de lo que se vende al día. Es una guía para comparar, no una promesa de ganancia.
      </div>

      <div className="resumen-prof">
        <h3>Qué profesión compensa subir</h3>
        {resumen.length === 0 ? <p className="muted">Ninguna receta cumple los filtros ahora mismo.</p> : (
          <ul className="lista-simple">
            {resumen.map((p) => (
              <li key={p.profesion}>
                <button type="button" className={`enlace-boton ${profesion === p.profesion ? 'on' : ''}`} onClick={() => cambia(setProfesion)(profesion === p.profesion ? '' : p.profesion)}>{p.profesion}</button>
                : {num(p.recetas)} {p.recetas === 1 ? 'receta rentable' : 'recetas rentables'}, hasta unos <Precio v={Math.round(p.mejorOroDia)} />/día
              </li>
            ))}
          </ul>
        )}
      </div>

      <div className="filtros">
        <label>Profesión
          <select value={profesion} onChange={(e) => cambia(setProfesion)(e.target.value)}>
            <option value="">Todas</option>
            {profesiones.map((p) => <option key={p} value={p}>{p}</option>)}
          </select>
        </label>
        <label>Ventas/día mínimas
          <input type="number" min={0} step={0.5} value={ventasMin} onChange={(e) => cambia(setVentasMin)(Number(e.target.value) || 0)} />
        </label>
        <label className="check">
          <input type="checkbox" checked={ocultarIncompletas} onChange={(e) => cambia(setOcultarIncompletas)(e.target.checked)} />
          Ocultar incompletas (materiales sin precio)
        </label>
        <label className="check">
          <input type="checkbox" checked={soloFiable} onChange={(e) => cambia(setSoloFiable)(e.target.checked)} />
          Solo fiabilidad media o alta
        </label>
      </div>
      <div className="pie-tabla"><span>{num(filas.length)} recetas rentables</span></div>
      {movil && selector}
      {movil ? (
        <div>
          {visibles.map((f) => (
            <TarjetaMovil key={f.receta.hechizo}
              titulo={<>{nombreProd(f)}<span className="muted"> · {f.receta.profesion} {f.receta.skill}</span>{marcas(f)}</>}
              cifras={[
                { etiqueta: 'Coste/u', valor: <Precio v={Math.round(f.costeUnidad)} /> },
                { etiqueta: 'Beneficio/u', valor: <Precio v={Math.round(f.beneficio)} /> },
                { etiqueta: 'Oro/día', valor: <Precio v={Math.round(f.oroDia)} /> },
              ]}
              detalle={<DetalleMovil filas={[
                { etiqueta: 'Mejor casa de venta', valor: CASAS[f.casa].nombre },
                { etiqueta: 'Precio mínimo', valor: <Precio v={f.precioVenta} /> },
                { etiqueta: 'Neto/u', valor: <Precio v={Math.round(f.neto)} /> },
                { etiqueta: 'Ventas/día', valor: num(f.ventasDia, 1) },
                { etiqueta: 'Unidades/día prudentes', valor: num(f.unidadesDia) },
                { etiqueta: 'Fiabilidad', valor: <Fiabilidad r={f.producto} /> },
              ]} />}
            />
          ))}
          {visibles.length === 0 && <p className="muted">No hay recetas con estos filtros.</p>}
        </div>
      ) : (
        <div className="tabla-caja">
          <table>
            <thead>
              <tr>
                <th className="izq">Producto</th>
                <th className="izq" title="Profesión y nivel de profesión que pide la receta.">Profesión</th>
                <th title="Lo que cuestan los materiales por unidad fabricada (con el correo de lo que viene de la otra casa).">Coste/u</th>
                <th className="izq" title="Casa donde sale más oro al día.">Vender en</th>
                <th title="Precio mínimo actual menos la comisión de la casa.">Neto/u</th>
                <th title="Neto menos coste por unidad.">Beneficio/u</th>
                <th title="Unidades que se venden de media cada día.">Ventas/día</th>
                <th title="Beneficio por unidad × el 25 % de las ventas diarias.">Oro/día prudente</th>
                <th>Fiabilidad</th>
              </tr>
            </thead>
            <tbody>
              {visibles.map((f) => (
                <tr key={f.receta.hechizo} onClick={() => { window.location.hash = `#objeto/${f.receta.producto}`; }}>
                  <td className="izq">{nombreProd(f)}{marcas(f)}</td>
                  <td className="izq">{f.receta.profesion} {f.receta.skill}</td>
                  <td><Precio v={Math.round(f.costeUnidad)} /></td>
                  <td className="izq">{CASAS[f.casa].nombre}</td>
                  <td><Precio v={Math.round(f.neto)} /></td>
                  <td><Precio v={Math.round(f.beneficio)} /></td>
                  <td>{num(f.ventasDia, 1)}</td>
                  <td><b><Precio v={Math.round(f.oroDia)} /></b></td>
                  <td><Fiabilidad r={f.producto} /></td>
                </tr>
              ))}
              {visibles.length === 0 && <tr><td colSpan={9} className="izq muted">No hay recetas con estos filtros.</td></tr>}
            </tbody>
          </table>
        </div>
      )}
      <div className="pie-tabla">
        <span>Página {pag + 1} de {paginas}</span>
        <span>
          <button disabled={pag === 0} onClick={() => setPagina(pag - 1)}>Anterior</button>{' '}
          <button disabled={pag >= paginas - 1} onClick={() => setPagina(pag + 1)}>Siguiente</button>
        </span>
      </div>
    </div>
  );
}
