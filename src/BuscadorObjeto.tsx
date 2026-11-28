import { useMemo, useState } from 'react';
import { normalizar } from './calculos';
import type { Datos } from './datos';
import { NombreObjeto, nombreObjeto } from './formato';

/** Buscador de objeto por nombre o id entre los objetos con datos de mercado o catálogo. */
export default function BuscadorObjeto({ datos, valor, onElegir }: { datos: Datos; valor: number | null; onElegir: (id: number | null) => void }) {
  const [q, setQ] = useState('');
  const resultados = useMemo(() => {
    const t = normalizar(q.trim());
    if (t.length < 2) return [];
    const out: number[] = [];
    for (const o of datos.objetos.values()) {
      if (o.nombre && (normalizar(o.nombre).includes(t) || String(o.id) === t)) {
        out.push(o.id);
        if (out.length >= 10) break;
      }
    }
    return out;
  }, [q, datos]);
  if (valor !== null) {
    return (
      <div className="campo">
        Objeto
        <span><NombreObjeto id={valor} objeto={datos.objetos.get(valor)} /> <button type="button" onClick={() => onElegir(null)}>Cambiar</button></span>
      </div>
    );
  }
  return (
    <div className="campo">
      Objeto (escribe al menos 2 letras)
      <input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Ej. hierro" />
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
