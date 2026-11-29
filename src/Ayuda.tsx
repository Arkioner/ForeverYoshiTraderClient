import { useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import { GLOSARIO, type ClaveGlosario } from './glosario';
import { tr } from './i18n';

const ANCHO = 280;
const MARGEN = 8;

/** Botón "?" con una explicación corta: toque en móvil, ratón o foco en escritorio. Se cierra al tocar fuera o con Escape. */
export default function Ayuda({ t }: { t: ClaveGlosario }) {
  const e = GLOSARIO[t];
  const [abierto, setAbierto] = useState(false);
  const [pos, setPos] = useState<{ left: number; top: number; ancho: number } | null>(null);
  const raiz = useRef<HTMLSpanElement>(null);
  const boton = useRef<HTMLButtonElement>(null);
  const pop = useRef<HTMLSpanElement>(null);
  const porRaton = useRef(false);
  const id = useId();

  useLayoutEffect(() => {
    if (!abierto || !boton.current) { setPos(null); return; }
    const b = boton.current.getBoundingClientRect();
    const vw = document.documentElement.clientWidth;
    const vh = window.innerHeight;
    const ancho = Math.min(ANCHO, vw - 2 * MARGEN);
    const left = Math.min(Math.max(b.left + b.width / 2 - ancho / 2, MARGEN), vw - ancho - MARGEN);
    const alto = pop.current?.offsetHeight ?? 120;
    const arriba = b.bottom + 6 + alto > vh - MARGEN && b.top - 6 - alto > MARGEN;
    setPos({ left, top: arriba ? b.top - 6 - alto : b.bottom + 6, ancho });
  }, [abierto]);

  useEffect(() => {
    if (!abierto) return;
    const fuera = (ev: Event) => { if (!raiz.current?.contains(ev.target as Node)) setAbierto(false); };
    const tecla = (ev: KeyboardEvent) => { if (ev.key === 'Escape') setAbierto(false); };
    const cierra = () => setAbierto(false);
    document.addEventListener('pointerdown', fuera);
    document.addEventListener('keydown', tecla);
    window.addEventListener('scroll', cierra, true);
    window.addEventListener('resize', cierra);
    return () => {
      document.removeEventListener('pointerdown', fuera);
      document.removeEventListener('keydown', tecla);
      window.removeEventListener('scroll', cierra, true);
      window.removeEventListener('resize', cierra);
    };
  }, [abierto]);

  return (
    <span className="ayuda-raiz" ref={raiz} onClick={(ev) => ev.stopPropagation()}
      onPointerEnter={(ev) => { if (ev.pointerType === 'mouse') { porRaton.current = true; setAbierto(true); } }}
      onPointerLeave={(ev) => { if (ev.pointerType === 'mouse') { porRaton.current = false; setAbierto(false); } }}>
      <button ref={boton} type="button" className="ayuda-boton" aria-label={tr('Qué significa: {titulo}', { titulo: tr(e.titulo) })} aria-expanded={abierto} aria-describedby={abierto ? id : undefined}
        onClick={() => setAbierto((a) => (porRaton.current ? true : !a))}
        onFocus={(ev) => { if (ev.currentTarget.matches(':focus-visible')) setAbierto(true); }}>?</button>
      {abierto && (
        <span ref={pop} id={id} role="tooltip" className="ayuda-pop"
          style={{ left: pos?.left ?? 0, top: pos?.top ?? 0, width: pos?.ancho ?? ANCHO, visibility: pos ? 'visible' : 'hidden' }}>
          <b>{tr(e.titulo)}</b>
          <span>{tr(e.texto)}</span>
          {e.ejemplo && <span className="ayuda-ej">{tr('Ejemplo:')} {tr(e.ejemplo)}</span>}
        </span>
      )}
    </span>
  );
}
