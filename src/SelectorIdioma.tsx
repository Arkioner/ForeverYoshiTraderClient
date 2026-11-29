import { setIdioma, tr, type Idioma, useIdioma } from './i18n';

const OPCIONES: { k: Idioma; texto: string; nombre: string }[] = [
  { k: 'es', texto: 'ES', nombre: 'Español' },
  { k: 'en', texto: 'EN', nombre: 'English' },
];

/** Botón compacto "ES | EN" para cambiar el idioma de toda la web. El nombre de cada idioma va siempre en su propio idioma. */
export default function SelectorIdioma() {
  const actual = useIdioma();
  return (
    <span className="selector-idioma" role="group" aria-label={tr('Idioma')}>
      {OPCIONES.map((o, i) => (
        <span key={o.k} className="selector-idioma-opcion">
          {i > 0 && <span className="selector-idioma-sep" aria-hidden="true">|</span>}
          <button type="button" lang={o.k} className={actual === o.k ? 'on' : ''} aria-pressed={actual === o.k} title={o.nombre} aria-label={o.nombre}
            onClick={() => setIdioma(o.k)}>{o.texto}</button>
        </span>
      ))}
    </span>
  );
}
