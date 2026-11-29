import { useEffect, useMemo, useState } from 'react';
import { useDatosCtx } from './contexto';
import { vendedorConfirmado, type OrigenMat } from './fabricar';
import { NombreObjeto, Precio, num, nombreObjeto, pct } from './formato';
import { leerLS } from './almacen';
import { CASAS, CASA_IDS, type CasaId } from './tipos';
import { costeCadena, TRANSMUTACIONES, type ContextoCadena, type MatCadena } from './cadena';
import { cargarRecetas, costeReceta, recetasQueProducen, recetasQueUsan, vendedorTodas, type RecetaTodas } from './recetasTodas';

const LINEA_ALQUIMIA = 171;
const MAX_USA = 30;
const nombreOrigen = (o: OrigenMat) => (o === 'vendedor' ? 'Vendedor' : CASAS[o].nombre);

/** Secciones "Fabricarlo" y "Se usa para fabricar" de la página de un objeto. El JSON de recetas se carga aparte. */
export default function Fabricarlo({ id }: { id: number }) {
  const [listo, setListo] = useState(false);
  const [fallo, setFallo] = useState(false);
  useEffect(() => {
    let vivo = true;
    setListo(false);
    setFallo(false);
    cargarRecetas().then(() => vivo && setListo(true)).catch(() => vivo && setFallo(true));
    return () => { vivo = false; };
  }, [id]);
  if (fallo) return <div className="tarjeta"><p className="muted">No se pudieron cargar las recetas.</p></div>;
  if (!listo) return null;
  const producen = recetasQueProducen(id);
  const usan = recetasQueUsan(id);
  return (
    <>
      {producen.length > 0 && (
        <div className="tarjeta">
          <h3>Fabricarlo</h3>
          {producen.map((r) => <RecetaCard key={r.hechizo} r={r} />)}
        </div>
      )}
      {usan.length > 0 && <SeUsa recetas={usan} />}
    </>
  );
}

function RecetaCard({ r }: { r: RecetaTodas }) {
  const { datos } = useDatosCtx();
  const vendedor = useMemo(() => ({ ...vendedorTodas(), ...vendedorConfirmado(datos.vendedorItems.values()) }), [datos]);
  const c = useMemo(() => costeReceta(r, datos, vendedor), [r, datos, vendedor]);
  const cadena = useMemo(() => {
    const ctx: ContextoCadena = { mercado: datos, vendedor, producen: recetasQueProducen };
    return costeCadena(r, ctx);
  }, [r, datos, vendedor]);
  const catMat = new Map(cadena.mats.map((m) => [m.id, m]));
  const transm = TRANSMUTACIONES.has(r.hechizo);
  const objRec = r.objetoReceta ? datos.objetos.get(r.objetoReceta) : undefined;
  const minRec = r.objetoReceta
    ? Math.min(...CASA_IDS.map((k) => {
      const f = datos.porCasa.get(k)?.get(r.objetoReceta);
      return f && f.precio_min !== null && f.precio_min > 0 && f.listadas > 0 ? f.precio_min : Infinity;
    }))
    : Infinity;
  let etiqueta: string | null = null;
  if (r.linea === LINEA_ALQUIMIA) {
    const v = leerLS(`fyt.fab.tengo.${r.hechizo}`, '');
    const tengo = v === '1' ? true : v === '0' ? false : !r.objetoReceta;
    etiqueta = tengo ? 'la tienes' : 'no la tienes';
  }

  const casas = CASA_IDS.map((k) => {
    const f = datos.porCasa.get(k)?.get(r.producto);
    const pm = f && f.precio_min !== null && f.precio_min > 0 && f.listadas > 0 ? f.precio_min : null;
    const coste = c.porUnidadCasa[k] ?? c.porUnidad;
    const neta = pm === null ? null : pm * (1 - CASAS[k].comision);
    return { casa: k as CasaId, pm, coste, neta, beneficio: neta === null || c.incompleto ? null : neta - coste };
  });
  const hecho = casas.filter((x) => x.pm !== null).sort((a, b) => a.pm! - b.pm!)[0];
  const masBarato = hecho && !c.incompleto && c.porUnidad > hecho.pm!;

  return (
    <div className="receta-obj">
      <p className="receta-cab">
        <b>{r.profesion} {r.skill}</b>
        <span className="muted"> · da {num(r.cantidad, Number.isInteger(r.cantidad) ? 0 : 1)} {r.cantidad === 1 ? 'unidad' : 'unidades'} por fabricación</span>
        {transm && <span className="muted"> (con tiempo de reutilización)</span>}
        {etiqueta && <span className={`etiqueta-tengo ${etiqueta === 'la tienes' ? 'si' : ''}`}>{etiqueta}</span>}
      </p>
      {r.objetoReceta > 0 && (
        <p className="muted receta-aprender">
          Se aprende con <a href={`#objeto/${r.objetoReceta}`}>{nombreObjeto(r.objetoReceta, objRec)}</a>
          {isFinite(minRec) && <> (en subasta desde <Precio v={minRec} />)</>}
        </p>
      )}
      <div className="tabla-caja">
        <table className="sinclic">
          <thead>
            <tr><th className="izq">Material</th><th>Cant.</th><th>Precio u.</th><th>Subtotal</th></tr>
          </thead>
          <tbody>
            {c.mats.map((m) => (
              <tr key={m.id}>
                <td className="izq" style={{ whiteSpace: 'normal' }}>
                  <a href={`#objeto/${m.id}`}><NombreObjeto id={m.id} objeto={datos.objetos.get(m.id)} /></a>
                  <ConsejoMaterial m={catMat.get(m.id)} />
                </td>
                <td>{num(m.n, Number.isInteger(m.n) ? 0 : 1)}</td>
                {m.coste ? (
                  <>
                    <td><Precio v={m.coste.precio} /><div className="muted origen-mat">{nombreOrigen(m.coste.origen)}</div></td>
                    <td><Precio v={Math.round(m.coste.precio * m.n)} /></td>
                  </>
                ) : (
                  <td colSpan={2} className="muted">sin precio</td>
                )}
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr>
              <td className="izq" colSpan={3}><b>Total por fabricación{c.incompleto ? ' (incompleto)' : ''}</b></td>
              <td><b><Precio v={Math.round(c.total)} /></b>{c.incompleto && <div className="neg origen-mat">faltan precios</div>}</td>
            </tr>
          </tfoot>
        </table>
      </div>
      {cadena.hayAhorro && !c.incompleto && (
        <p>Coste por unidad fabricando también los materiales que compensan: <b><Precio v={Math.round(cadena.porUnidadOptimo)} /></b>
          <span className="muted"> (en vez de <Precio v={Math.round(cadena.porUnidadComprando)} /> comprándolos todos; sin contar correo)</span>
        </p>
      )}
      {c.mats.some((m) => m.coste?.origen === 'vendedor') && (
        <p className="muted">Precio de vendedor según ForeverRecipes; algunos vendedores tienen existencias limitadas.</p>
      )}
      <p>
        Coste por unidad{c.incompleto ? ' (sin contar lo que no tiene precio)' : ''}: <b><Precio v={Math.round(c.porUnidad)} /></b>
      </p>
      <div className="tabla-caja">
        <table className="sinclic">
          <thead>
            <tr><th className="izq">Venderlo en</th><th>Mín</th><th>Neto</th><th title="Venta neta menos coste por unidad">Benef./u</th></tr>
          </thead>
          <tbody>
            {casas.map((x) => (
              <tr key={x.casa}>
                <td className="izq" style={{ whiteSpace: 'normal' }}>{CASAS[x.casa].nombre} <span className="muted">({pct(CASAS[x.casa].comision)})</span></td>
                <td>{x.pm === null ? <span className="muted">sin ventas</span> : <Precio v={x.pm} />}</td>
                <td>{x.neta === null ? <span className="muted">-</span> : <Precio v={Math.round(x.neta)} />}</td>
                <td className={x.beneficio === null ? '' : x.beneficio >= 0 ? 'pos' : 'neg'}>
                  {x.beneficio === null ? <span className="muted">-</span> : <Precio v={Math.round(x.beneficio)} />}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="muted">El coste por casa suma el correo de lo que hay que traer de la otra casa; la tabla de materiales no lo cuenta.</p>
      {masBarato && (
        <p className="neg">Ahora sale más barato comprarlo hecho en {CASAS[hecho.casa].nombre}.</p>
      )}
    </div>
  );
}

/** Bajo un material que también se fabrica: ¿compensa fabricarlo o es mejor comprarlo? Sin precio de compra no se opina. */
function ConsejoMaterial({ m }: { m: MatCadena | undefined }) {
  if (!m || !m.fabricar || m.comprar === null) return null;
  const f = m.fabricar;
  if (!m.compensa) return <div className="muted consejo-mat">Mejor comprarlo.</div>;
  return (
    <div className="consejo-mat">
      Fabricarlo tú sale a <Precio v={Math.round(f.coste)} /> ({f.receta.profesion} {f.receta.skill}): ahorras <Precio v={Math.round(m.ahorro)} /> por unidad.
    </div>
  );
}

function SeUsa({ recetas }: { recetas: RecetaTodas[] }) {
  const { datos } = useDatosCtx();
  const productos = useMemo(() => {
    const vistos = new Set<string>();
    return recetas.filter((r) => {
      const k = `${r.producto}:${r.linea}`;
      if (vistos.has(k)) return false;
      vistos.add(k);
      return true;
    });
  }, [recetas]);
  return (
    <details className="tarjeta plegable">
      <summary>Se usa para fabricar ({productos.length})</summary>
      <ul className="se-usa">
        {productos.slice(0, MAX_USA).map((r) => (
          <li key={r.hechizo}>
            <a href={`#objeto/${r.producto}`}><NombreObjeto id={r.producto} objeto={datos.objetos.get(r.producto)} /></a>
            <span className="muted"> · {r.profesion} {r.skill}</span>
          </li>
        ))}
      </ul>
      {productos.length > MAX_USA && <p className="muted">y {productos.length - MAX_USA} más</p>}
    </details>
  );
}
