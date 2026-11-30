import { useCallback, useEffect, useMemo, useState } from 'react';
import { useSesion } from './contexto';
import { supabase, type Datos } from './datos';
import BalanceBuzon from './BalanceBuzon';
import Tandas, { type CtxTandas } from './TandasFabricacion';
import { referenciasDeposito } from './balance';
import { asignar, type Tanda } from './tandas';
import { cargarTandas, enlazarFijadoAntiguo } from './tandasDatos';
import type { Buzon } from './tipos';
import { tr } from './i18n';

export default function Resultados({ datos, ahora }: { datos: Datos | null; ahora: number }) {
  const { sesion } = useSesion();
  const [buzon, setBuzon] = useState<Buzon[] | null>(null);
  const [errorBuzon, setErrorBuzon] = useState<string | null>(null);
  const uid = sesion?.user.id;

  const [versionBuzon, setVersionBuzon] = useState(0);
  useEffect(() => {
    if (!uid) { setBuzon(null); return; }
    let vivo = true;
    void supabase.from('buzon').select('*').order('t', { ascending: false }).limit(5000).then((r) => {
      if (!vivo) return;
      if (r.error) setErrorBuzon(r.error.message);
      else { setErrorBuzon(null); setBuzon((r.data ?? []) as Buzon[]); }
    });
    return () => { vivo = false; };
  }, [uid, versionBuzon]);

  // Tandas de fabricación (se asignan solas)
  const [tandas, setTandas] = useState<Tanda[] | null>(null);
  const [errorTandas, setErrorTandas] = useState<string | null>(null);
  const [versionTandas, setVersionTandas] = useState(0);
  useEffect(() => {
    if (!uid) { setTandas(null); return; }
    let vivo = true;
    void (async () => {
      try {
        const t = await cargarTandas();
        if (!vivo) return;
        setErrorTandas(null); setTandas(t);
      } catch (e) {
        if (vivo) setErrorTandas(e instanceof Error ? e.message : String(e));
      }
    })();
    return () => { vivo = false; };
  }, [uid, versionTandas]);
  // Un plan fijado antes de que existieran las tandas crea la suya al abrir Resultados.
  useEffect(() => {
    if (uid && datos) void enlazarFijadoAntiguo(datos, Date.now()).then((creada) => { if (creada) setVersionTandas((v) => v + 1); });
  }, [uid, datos]);
  const idPorNombre = useMemo(() => {
    const m = new Map<string, number>();
    if (datos) for (const o of datos.objetos.values()) {
      if (o.nombre) m.set(o.nombre.trim().toLowerCase(), o.id);
      if (o.nombre_en) m.set(o.nombre_en.trim().toLowerCase(), o.id);
    }
    return (n: string) => m.get(n.trim().toLowerCase()) ?? null;
  }, [datos]);
  const asig = useMemo(() => (tandas && (buzon || errorBuzon) ? asignar(tandas, buzon ?? [], idPorNombre) : null), [tandas, buzon, errorBuzon, idPorNombre]);
  const ctxTandas = useMemo<CtxTandas | null>(() => (tandas && asig ? { tandas, asig } : null), [tandas, asig]);
  const estimar = useMemo(() => referenciasDeposito(buzon ?? []), [buzon]);
  const recargarTandas = useCallback(() => setVersionTandas((v) => v + 1), []);

  if (!sesion) return null;

  return (
    <section>
      <h2>{tr('Resultados')}</h2>
      <Tandas ctx={ctxTandas} datos={datos} cargando={(!tandas || !ctxTandas) && !errorTandas} error={errorTandas} estimar={estimar} onRecargar={recargarTandas} />
      <BalanceBuzon buzon={buzon} datos={datos} ahora={ahora} error={errorBuzon} onRecargar={() => setVersionBuzon((v) => v + 1)} />
    </section>
  );
}
