import { Precio } from './formato';
import { idioma, tr, trx, useIdioma } from './i18n';
import { lugarInstructor, nombreRango, proximoRango, rangoSinInstructor, siguienteRango, type InstructorRango } from './rangos';

interface Props {
  /** línea de habilidad de la profesión (171 alquimia, 165 peletería, 185 cocina, 129 primeros auxilios, 164 herrería, 197 sastrería, 202 ingeniería, 333 encantamiento, 186 minería, 182 herboristería, 393 desuello, 356 pesca) */
  linea: number;
  profesion: string;
  nivel: number;
  maximo: number | null;
  /** nivel del personaje; null = no lo conocemos */
  nivelPj: number | null;
  /** nivel objetivo del plan de subida, si lo hay: avisa de que pasa del tope */
  objetivo?: number;
}

function Instructor({ i }: { i: InstructorRango }) {
  return <>{i.nombre} &lt;{i.titulo}&gt;, {lugarInstructor(i)}</>;
}

/**
 * Aviso de "ya puedes aprender el siguiente rango de la profesión", con el instructor y dónde está.
 * Sin siguiente rango (tope 300 o dato desconocido) no pinta nada.
 */
export default function AvisoRango(p: Props) {
  useIdioma();
  const prox = proximoRango(p.linea, p.maximo);
  if (p.maximo === null) return null;
  const pasaDelTope = p.objetivo !== undefined && p.objetivo > p.maximo;
  if (!prox) {
    // El siguiente rango no lo enseña un instructor normal (libro de vendedor o NPC de mazmorra): se dice en vez de saltar al siguiente.
    const ni = rangoSinInstructor(p.linea, p.maximo);
    if (!ni || (p.nivel < ni.habilidad && !pasaDelTope)) return null;
    const rango = idioma() === 'en' ? ni.rangoEn : ni.rango;
    return (
      <p className={pasaDelTope && p.nivel < ni.habilidad ? 'ambar' : 'nota aviso-rango'}>
        {ni.libro
          ? tr('El rango {rango} de {prof} se aprende con el libro {libro} (se compra a un vendedor), no con un instructor.', { rango, prof: p.profesion, libro: ni.libro })
          : tr('El rango {rango} de {prof} lo enseña {npc}, dentro de {sitio}: no es un instructor normal.', { rango, prof: p.profesion, npc: ni.npc ?? '', sitio: ni.sitio ?? '' })}
      </p>
    );
  }
  const sig = siguienteRango(p.linea, p.nivel, p.maximo, p.nivelPj);
  const nombre = nombreRango(prox);
  const primero = prox.instructores[0];

  // Aún no llega la habilidad: nada que avisar; si el plan pasa del tope, se explica por qué
  if (!sig) {
    if (pasaDelTope) {
      return (
        <p className="ambar">
          {tr('Para pasar de {max} necesitas {rango}: se aprende con habilidad {hab} en {instructor}.', {
            max: p.maximo, rango: nombre, hab: prox.habilidad, instructor: `${primero.nombre} <${primero.titulo}>, ${lugarInstructor(primero)}`,
          })}
        </p>
      );
    }
    return <p className="muted aviso-rango-suave">{tr('Siguiente rango ({rango}) a partir de habilidad {hab}.', { rango: nombre, hab: prox.habilidad })}</p>;
  }

  const otros = prox.instructores.slice(1);
  return (
    <div className="nota aviso-rango">
      {pasaDelTope && <p>{tr('Tu objetivo ({obj}) pasa de tu tope actual ({max}): para seguir tienes que aprender el siguiente rango.', { obj: p.objetivo ?? 0, max: p.maximo })}</p>}
      <p>
        {sig.estado === 'puede'
          ? <b>{tr('Ya puedes aprender {rango} ({prof}, tope {max})', { rango: nombre, prof: p.profesion, max: prox.max })}</b>
          : <b>{tr('Tu habilidad ya llega para {rango} ({prof}, tope {max})', { rango: nombre, prof: p.profesion, max: prox.max })}</b>}
        {' '}{trx('por {coste}: {instructor}.', { coste: <Precio v={prox.coste} />, instructor: <Instructor i={primero} /> })}
      </p>
      {sig.estado === 'falta_nivel'
        ? <p className="ambar">{tr('Requiere nivel {n} (tienes {m}).', { n: prox.nivelPj, m: p.nivelPj ?? '?' })}</p>
        : p.nivelPj === null && <p className="muted">{tr('Requiere nivel {n}.', { n: prox.nivelPj })}</p>}
      {otros.length > 0 && (
        <details className="plegable">
          <summary>{tr('Otros instructores ({n})', { n: otros.length })}</summary>
          <ul>
            {otros.map((i) => <li key={i.npc}><Instructor i={i} /></li>)}
          </ul>
        </details>
      )}
      <p className="muted">{tr('En el juego, el addon te marca el instructor en el mapa (Oportunidades → Subir → Marcar en el mapa).')}</p>
    </div>
  );
}

