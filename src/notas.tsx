import { useEffect, useState } from 'react';
import { cargarNotas, guardarNota, borrarNota } from './datos';
import { tr } from './i18n';

/** Notas compartidas de objetos (tabla `nota_item`): se cargan una vez y todos los componentes ven los cambios. */
let notas: Map<number, { nota: string; t: string }> = new Map();
let cargando: Promise<void> | null = null;
const oyentes = new Set<() => void>();
const avisar = () => oyentes.forEach((f) => f());

function asegurar() {
  if (!cargando) {
    cargando = cargarNotas().then((m) => { notas = m; avisar(); }).catch(() => { cargando = null; });
  }
}

export function useNotas(): Map<number, { nota: string; t: string }> {
  const [, set] = useState(0);
  useEffect(() => {
    const f = () => set((n) => n + 1);
    oyentes.add(f);
    asegurar();
    return () => { oyentes.delete(f); };
  }, []);
  return notas;
}

/** Guarda (o quita si va vacía) la nota de un objeto y avisa a quien la esté mostrando. */
export async function cambiarNota(item: number, texto: string): Promise<void> {
  const t = texto.trim().slice(0, 500);
  if (!t) {
    await borrarNota(item);
    notas = new Map(notas); notas.delete(item);
  } else {
    const iso = new Date().toISOString();
    await guardarNota(item, t, iso);
    notas = new Map(notas); notas.set(item, { nota: t, t: iso });
  }
  avisar();
}

/** Iconito con la nota de un objeto como texto emergente (nada si no tiene). */
export function IconoNota({ id }: { id: number }) {
  const n = useNotas().get(id);
  if (!n) return null;
  return <span className="icono-nota" title={tr('Nota: {nota}', { nota: n.nota })} aria-label={tr('Nota: {nota}', { nota: n.nota })}> 📝</span>;
}
