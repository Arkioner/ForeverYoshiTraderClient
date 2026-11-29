import { useMemo, useState } from 'react';
import { coincideNombre, normalizar } from './calculos';
import type { Datos } from './datos';
import { NombreObjeto, nombreObjeto } from './formato';
import { tr } from './i18n';

/** Buscador de objeto por nombre o id entre los objetos con datos de mercado o catálogo. */
export default function BuscadorObjeto({ datos, valor, onElegir }: { datos: Datos; valor: number | null; onElegir: (id: number | null) => void }) {
  const [q, setQ] = useState('');
  const resultados = useMemo(() => {
    const t = normalizar(q.trim());
    if (t.length < 2) return [];
    const out: number[] = [];
    for (const o of datos.objetos.values()) {
      if (coincideNombre(o, t) || String(o.id) === t) {
        out.push(o.id);
        if (out.length >= 10) break;
      }
    }
    return out;
  }, [q, datos]);
  if (valor !== null) {
    return (
      <div className="campo">
        {tr('Objeto')}
        <span><NombreObjeto id={valor} objeto={datos.objetos.get(valor)} /> <button type="button" onClick={() => onElegir(null)}>{tr('Cambiar')}</button></span>
      </div>
    );
  }
  return (
    <div className="campo">
      {tr('Objeto (escribe al menos 2 letras)')}
      <input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder={tr('Ej. hierro')} />
      {resultados.length > 0 && (
        <ul className="resultados-busca">
          {resultados.map((id) => (
            <li key={id}><button type="button" onClick={() => onElegir(id)}>{nombreObjeto(id, datos.objetos.get(id))}</button></li>
          ))}
        </ul>
      )}
    </div>
  );
}
