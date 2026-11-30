import { useEffect, useMemo, useState } from 'react';
import { useDatosCtx, useSesion } from './contexto';
import { vendedorConfirmado, type OrigenMat } from './fabricar';
import { NombreObjeto, Precio, num, nombreObjeto, pct } from './formato';
import { cargarRecetasSabidas } from './datos';
import { CASAS, CASA_IDS, type CasaId } from './tipos';
import { costeCadena, TRANSMUTACIONES, type ContextoCadena, type MatCadena } from './cadena';
import { cargarRecetas, costeReceta, recetasQueProducen, recetasQueUsan, vendedorTodas, type RecetaTodas } from './recetasTodas';
import { T, tr, trx } from './i18n';
import { ThOrden, useOrden } from './movil';
import { normalizar } from './calculos';

const LINEA_ALQUIMIA = 171;
const MAX_USA = 30;
const nombreOrigen = (o: OrigenMat) => (o === 'vendedor' ? tr('Vendedor') : CASAS[o].nombre);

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
  if (fallo) return <div className="tarjeta"><p className="muted">{tr('No se pudieron cargar las recetas.')}</p></div>;
  if (!listo) return null;
  const producen = recetasQueProducen(id);
  const usan = recetasQueUsan(id);
  return (
    <>
      {producen.length > 0 && (
        <div className="tarjeta">
          <h3>{tr('Fabricarlo')}</h3>
          {producen.map((r) => <RecetaCard key={r.hechizo} r={r} />)}
        </div>
      )}
      {usan.length > 0 && <SeUsa recetas={usan} />}
    </>
  );
}

function RecetaCard({ r }: { r: RecetaTodas }) {
  const { datos } = useDatosCtx();
  const { sesion } = useSesion();
  const uid = sesion?.user.id;
  // Recetas aprendidas que el addon leyó del juego (de cualquier personaje); sin lectura, se dan por sabidas las que no piden objeto.
  const [sabidas, setSabidas] = useState<Set<number> | null>(null);
  useEffect(() => {
    if (!uid) { setSabidas(null); return; }
    let vivo = true;
    void cargarRecetasSabidas(uid).then((f) => { if (vivo) setSabidas(new Set(f.map((x) => x.hechizo))); });
    return () => { vivo = false; };
  }, [uid]);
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
    const tengo = sabidas && sabidas.size > 0 ? sabidas.has(r.hechizo) : !r.objetoReceta;
    etiqueta = tengo ? T('la tienes') : T('no la tienes');
  }

  const casas = CASA_IDS.map((k) => {
    const f = datos.porCasa.get(k)?.get(r.producto);
    const pm = f && f.precio_min !== null && f.precio_min > 0 && f.listadas > 0 ? f.precio_min : null;
    const coste = c.porUnidadCasa[k] ?? c.porUnidad;
    const neta = pm === null ? null : pm * (1 - CASAS[k].comision);
    return { casa: k as CasaId, pm, coste, neta, beneficio: neta === null || c.incompleto ? null : neta - coste };
  });
  type MatFila = (typeof c.mats)[number];
  const { ordenados: matsOrd, orden: ordenMats } = useOrden(c.mats, [
    { k: 'material', titulo: T('Material'), valor: (m: MatFila) => normalizar(nombreObjeto(m.id, datos.objetos.get(m.id))), desc: false },
    { k: 'cant', titulo: T('Cant.'), valor: (m: MatFila) => m.n },
    { k: 'precio', titulo: T('Precio u.'), valor: (m: MatFila) => m.coste?.precio ?? null },
    { k: 'subtotal', titulo: T('Subtotal'), valor: (m: MatFila) => (m.coste ? m.coste.precio * m.n : null) },
  ], '');
  type CasaFila = (typeof casas)[number];
  const { ordenados: casasOrd, orden: ordenCasas } = useOrden(casas, [
    { k: 'casa', titulo: T('Venderlo en'), valor: (x: CasaFila) => CASAS[x.casa].nombre, desc: false },
    { k: 'min', titulo: T('Mín'), valor: (x: CasaFila) => x.pm },
    { k: 'neto', titulo: T('Neto'), valor: (x: CasaFila) => x.neta },
    { k: 'benef', titulo: T('Benef./u'), valor: (x: CasaFila) => x.beneficio },
  ], '');
  const hecho = casas.filter((x) => x.pm !== null).sort((a, b) => a.pm! - b.pm!)[0];
  const masBarato = hecho && !c.incompleto && c.porUnidad > hecho.pm!;

  return (
    <div className="receta-obj">
      <p className="receta-cab">
        <b>{tr(r.profesion)} {r.skill}</b>
        <span className="muted"> · {r.cantidad === 1 ? tr('da {n} unidad por fabricación', { n: num(r.cantidad, Number.isInteger(r.cantidad) ? 0 : 1) }) : tr('da {n} unidades por fabricación', { n: num(r.cantidad, Number.isInteger(r.cantidad) ? 0 : 1) })}</span>
        {transm && <span className="muted"> {tr('(con tiempo de reutilización)')}</span>}
        {etiqueta && <span className={`etiqueta-tengo ${etiqueta === 'la tienes' ? 'si' : ''}`}>{tr(etiqueta)}</span>}
      </p>
      {r.objetoReceta > 0 && (
        <p className="muted receta-aprender">
          {trx('Se aprende con {objeto}', { objeto: <a href={`#objeto/${r.objetoReceta}`}>{nombreObjeto(r.objetoReceta, objRec)}</a> })}
          {isFinite(minRec) && <> {trx('(en subasta desde {precio})', { precio: <Precio v={minRec} /> })}</>}
        </p>
      )}
      <div className="tabla-caja">
        <table className="sinclic">
          <thead>
            <tr>
              <ThOrden o={ordenMats} k="material" className="izq">{tr('Material')}</ThOrden>
              <ThOrden o={ordenMats} k="cant">{tr('Cant.')}</ThOrden>
              <ThOrden o={ordenMats} k="precio">{tr('Precio u.')}</ThOrden>
              <ThOrden o={ordenMats} k="subtotal">{tr('Subtotal')}</ThOrden>
            </tr>
          </thead>
          <tbody>
            {matsOrd.map((m) => (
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
                  <td colSpan={2} className="muted">{tr('sin precio')}</td>
                )}
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr>
              <td className="izq" colSpan={3}><b>{c.incompleto ? tr('Total por fabricación (incompleto)') : tr('Total por fabricación')}</b></td>
              <td><b><Precio v={Math.round(c.total)} /></b>{c.incompleto && <div className="neg origen-mat">{tr('faltan precios')}</div>}</td>
            </tr>
          </tfoot>
        </table>
      </div>
      {cadena.hayAhorro && !c.incompleto && (
        <p>{trx('Coste por unidad fabricando también los materiales que compensan: {precio}', { precio: <b><Precio v={Math.round(cadena.porUnidadOptimo)} /></b> })}
          <span className="muted"> {trx('(en vez de {precio} comprándolos todos; sin contar correo)', { precio: <Precio v={Math.round(cadena.porUnidadComprando)} /> })}</span>
        </p>
      )}
      {c.mats.some((m) => m.coste?.origen === 'vendedor') && (
        <p className="muted">{tr('Precio de vendedor según ForeverRecipes; algunos vendedores tienen existencias limitadas.')}</p>
      )}
      <p>
        {trx(c.incompleto ? 'Coste por unidad (sin contar lo que no tiene precio): {precio}' : 'Coste por unidad: {precio}', { precio: <b><Precio v={Math.round(c.porUnidad)} /></b> })}
      </p>
      <div className="tabla-caja">
        <table className="sinclic">
          <thead>
            <tr>
              <ThOrden o={ordenCasas} k="casa" className="izq">{tr('Venderlo en')}</ThOrden>
              <ThOrden o={ordenCasas} k="min">{tr('Mín')}</ThOrden>
              <ThOrden o={ordenCasas} k="neto">{tr('Neto')}</ThOrden>
              <ThOrden o={ordenCasas} k="benef" title={tr('Venta neta menos coste por unidad')}>{tr('Benef./u')}</ThOrden>
            </tr>
          </thead>
          <tbody>
            {casasOrd.map((x) => (
              <tr key={x.casa}>
                <td className="izq" style={{ whiteSpace: 'normal' }}>{CASAS[x.casa].nombre} <span className="muted">({pct(CASAS[x.casa].comision)})</span></td>
                <td>{x.pm === null ? <span className="muted">{tr('sin ventas')}</span> : <Precio v={x.pm} />}</td>
                <td>{x.neta === null ? <span className="muted">-</span> : <Precio v={Math.round(x.neta)} />}</td>
                <td className={x.beneficio === null ? '' : x.beneficio >= 0 ? 'pos' : 'neg'}>
                  {x.beneficio === null ? <span className="muted">-</span> : <Precio v={Math.round(x.beneficio)} />}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="muted">{tr('El coste por casa suma el correo de lo que hay que traer de la otra casa; la tabla de materiales no lo cuenta.')}</p>
      {masBarato && (
        <p className="neg">{tr('Ahora sale más barato comprarlo hecho en {casa}.', { casa: CASAS[hecho.casa].nombre })}</p>
      )}
    </div>
  );
}

/** Bajo un material que también se fabrica: ¿compensa fabricarlo o es mejor comprarlo? Sin precio de compra no se opina. */
function ConsejoMaterial({ m }: { m: MatCadena | undefined }) {
  if (!m || !m.fabricar || m.comprar === null) return null;
  const f = m.fabricar;
  if (!m.compensa) return <div className="muted consejo-mat">{tr('Mejor comprarlo.')}</div>;
  return (
    <div className="consejo-mat">
      {trx('Fabricarlo tú sale a {coste} ({profesion} {skill}): ahorras {ahorro} por unidad.', { coste: <Precio v={Math.round(f.coste)} />, profesion: tr(f.receta.profesion), skill: f.receta.skill, ahorro: <Precio v={Math.round(m.ahorro)} /> })}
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
      <summary>{tr('Se usa para fabricar ({n})', { n: productos.length })}</summary>
      <ul className="se-usa">
        {productos.slice(0, MAX_USA).map((r) => (
          <li key={r.hechizo}>
            <a href={`#objeto/${r.producto}`}><NombreObjeto id={r.producto} objeto={datos.objetos.get(r.producto)} /></a>
            <span className="muted"> · {tr(r.profesion)} {r.skill}</span>
          </li>
        ))}
      </ul>
      {productos.length > MAX_USA && <p className="muted">{tr('y {n} más', { n: productos.length - MAX_USA })}</p>}
    </details>
  );
}
