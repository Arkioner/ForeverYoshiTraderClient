import { useState } from 'react';
import { partesPrecio } from './formato';

/** Campos oro / plata / cobre. Devuelve el total en cobre en `onCambio`. */
export default function EntradaPrecio({ inicial, onCambio, etiqueta }: { inicial: number; onCambio: (cobre: number) => void; etiqueta: string }) {
  const p = partesPrecio(inicial);
  const [oro, setOro] = useState(String(p.o));
  const [plata, setPlata] = useState(String(p.p));
  const [cobre, setCobre] = useState(String(p.c));
  const emitir = (o: string, pl: string, c: string) => onCambio((Number(o) || 0) * 10000 + (Number(pl) || 0) * 100 + (Number(c) || 0));
  return (
    <div className="campo">
      {etiqueta}
      <div className="precio-input">
        <input type="number" min={0} aria-label="Oro" value={oro} onChange={(e) => { setOro(e.target.value); emitir(e.target.value, plata, cobre); }} /><span className="oro">oro</span>
        <input type="number" min={0} max={99} aria-label="Plata" value={plata} onChange={(e) => { setPlata(e.target.value); emitir(oro, e.target.value, cobre); }} /><span className="plata">plata</span>
        <input type="number" min={0} max={99} aria-label="Cobre" value={cobre} onChange={(e) => { setCobre(e.target.value); emitir(oro, plata, e.target.value); }} /><span className="cobre">cobre</span>
      </div>
    </div>
  );
}
