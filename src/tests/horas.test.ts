import { describe, expect, it } from 'vitest';
import { MAX_HORAS_FILA_HORARIA, analizarHoras, avisoPocosDias, fraseHoras, mejorTramo, relojMadrid, type Franja } from '../horas';
import type { Perfil } from '../tipos';
import { AHORA, H, fila } from './fixtures';

describe('relojMadrid', () => {
  it('invierno: UTC+1', () => {
    expect(relojMadrid(Date.UTC(2026, 2, 10, 12))).toEqual({ hora: 13, dia: 1, fecha: '2026-03-10' }); // martes
  });
  it('verano: UTC+2', () => {
    expect(relojMadrid(Date.UTC(2026, 6, 15, 12))).toEqual({ hora: 14, dia: 2, fecha: '2026-07-15' }); // miércoles
  });
  it('la medianoche UTC ya es el día siguiente en Madrid', () => {
    expect(relojMadrid(Date.UTC(2026, 2, 10, 23, 30))).toEqual({ hora: 0, dia: 2, fecha: '2026-03-11' });
  });
  it('lunes = 0 y domingo = 6', () => {
    expect(relojMadrid(Date.UTC(2026, 2, 9, 12)).dia).toBe(0);
    expect(relojMadrid(Date.UTC(2026, 2, 15, 12)).dia).toBe(6);
  });
  it('cambio de hora de marzo: 00:59 UTC es 01:59 y 01:00 UTC ya es 03:00', () => {
    expect(relojMadrid(Date.UTC(2026, 2, 29, 0, 59)).hora).toBe(1);
    expect(relojMadrid(Date.UTC(2026, 2, 29, 1, 0)).hora).toBe(3);
  });
  it('cambio de hora de octubre: 24 horas de reloj únicas', () => {
    const horas = new Set<number>();
    for (let i = 0; i < 25; i++) horas.add(relojMadrid(Date.UTC(2026, 9, 24, 22) + i * H).hora);
    expect(horas.size).toBe(24);
  });
});

/** 48 filas horarias hasta AHORA: 1 venta por hora, 10 a las 20 y 21 h de Madrid (a 300 de media; el resto a 100). */
function dosDias() {
  return Array.from({ length: 48 }, (_, i) => {
    const t = AHORA - i * H;
    const alta = [20, 21].includes(relojMadrid(t).hora);
    const vend = alta ? 10 : 1;
    return fila({ t: new Date(t).toISOString(), vend, oro: vend * (alta ? 300 : 100) });
  });
}

describe('analizarHoras', () => {
  it('sin filas: sin-datos', () => {
    const a = analizarHoras([], 113);
    expect(a.estado).toBe('sin-datos');
    expect(a.franjas).toHaveLength(24);
    expect(a.tramo).toBeNull();
  });
  it('filas de otra casa no cuentan', () => {
    expect(analizarHoras(dosDias(), 116).estado).toBe('sin-datos');
  });
  it('pocas horas o ventas: insuficiente', () => {
    const a = analizarHoras(dosDias().slice(0, 10), 113);
    expect(a.estado).toBe('insuficiente');
    expect(a.horasDatos).toBe(10);
  });
  it('con dos días de datos: estado ok, orientativo y tramo de la tarde', () => {
    const a = analizarHoras(dosDias(), 113);
    expect(a.estado).toBe('ok');
    expect(a.horasDatos).toBe(48);
    expect(a.dias).toBe(2);
    expect(a.ventas).toBe(22 * 2 + 2 * 20);
    expect(a.orientativo).toBe(true);
    expect(a.franjas[20]).toMatchObject({ horasObs: 2, vend: 20, ventasHora: 10, precioMedio: 300 });
    expect(a.franjas[3].precioMedio).toBeNull(); // 2 ventas < mínimo 5
  });
  it('el tramo cubre las horas de más ventas', () => {
    const a = analizarHoras(dosDias(), 113);
    expect(a.tramo).toMatchObject({ desde: 20, hasta: 22, n: 2, precioTramo: 300, precioResto: 100 });
  });
  it('menos de 14 días: no hay análisis por día de la semana', () => {
    const a = analizarHoras(dosDias(), 113);
    expect(a.semana).toBeNull();
    expect(a.mejorDia).toBeNull();
  });
  it('las filas diarias (horas > 3) no se reparten por hora', () => {
    const filas = [...dosDias(), fila({ t: new Date(AHORA - 5 * 24 * H).toISOString(), horas: 24, vend: 100 })];
    const a = analizarHoras(filas, 113);
    expect(a.ventas).toBeGreaterThan(100);
    expect(a.franjas[20].vend).toBe(20);
  });
  it('una foto sin comparar (horas null) no cuenta como hora observada', () => {
    const filas = [...dosDias(), fila({ t: new Date(AHORA + H).toISOString(), horas: null, vend: 500 })];
    const a = analizarHoras(filas, 113);
    expect(a.horasDatos).toBe(48);
    expect(a.ventas).toBe(22 * 2 + 40);
  });
  it('una fila de varias horas reparte sus ventas a partes iguales', () => {
    const filas = [fila({ t: new Date(AHORA).toISOString(), horas: 3, vend: 30 })];
    const a = analizarHoras(filas, 113);
    expect(a.horasDatos).toBe(3);
    expect(a.ventas).toBe(30);
    expect(a.franjas.filter((f) => f.vend === 10)).toHaveLength(3);
  });
  it('el perfil acumulado suma ventas y horas observadas', () => {
    const perfil: Perfil = {
      horas: [{ casa: 113, hora: 5, vend: 100, oro: 5000 }],
      dias: [{ casa: 113, dow: 1, vend: 100 }],
      obs: Array.from({ length: 24 }, (_, hora) => ({ casa: 113 as const, hora, dow: 1, n: 3 })),
      precios: [],
    };
    const a = analizarHoras([], 113, perfil);
    expect(a.estado).toBe('ok');
    expect(a.horasDatos).toBe(72);
    expect(a.dias).toBe(3);
    expect(a.franjas[5]).toMatchObject({ vend: 100, horasObs: 3, precioMedio: 50 });
    expect(a.orientativo).toBe(false);
    expect(a.tramo).toMatchObject({ desde: 5, hasta: 6, n: 1 });
  });
  it('MAX_HORAS_FILA_HORARIA es 3', () => {
    expect(MAX_HORAS_FILA_HORARIA).toBe(3);
  });
});

describe('mejorTramo', () => {
  const franjas = (v: (h: number) => number): Franja[] => Array.from({ length: 24 }, (_, hora) => ({ hora, horasObs: 1, vend: v(hora), oro: v(hora) * 10, ventasHora: v(hora), precioMedio: null }));
  it('reparto plano: sin tramo', () => {
    expect(mejorTramo(franjas(() => 5))).toBeNull();
  });
  it('sin ventas: sin tramo', () => {
    expect(mejorTramo(franjas(() => 0))).toBeNull();
  });
  it('un tramo que cruza la medianoche', () => {
    const t = mejorTramo(franjas((h) => (h >= 22 || h < 2 ? 20 : 1)))!;
    expect(t).toMatchObject({ desde: 22, hasta: 2, n: 4 });
  });
  it('si la mitad del día o más está en el tramo, no se recomienda', () => {
    expect(mejorTramo(franjas((h) => (h < 12 ? 10 : 1)))).toBeNull();
  });
  it('elige el tramo contiguo con más ventas', () => {
    const t = mejorTramo(franjas((h) => (h === 3 ? 40 : h === 4 ? 39 : h === 15 ? 50 : 1)))!;
    expect(t.desde).toBe(3); // 3 y 4 suman 79 > 50
    expect(t.n).toBe(2);
  });
});

describe('fraseHoras / avisoPocosDias', () => {
  it('frases en español', () => {
    const a = analizarHoras(dosDias(), 113);
    expect(fraseHoras(a)).toBe('Se vende más entre las 20 y las 22 h. Pon tus subastas un poco antes.');
    expect(fraseHoras(analizarHoras([], 113))).toContain('Aún no hay datos suficientes');
    expect(fraseHoras({ ...a, tramo: null })).toContain('No se nota una hora mejor');
  });
  it('aviso solo si hay pocos días', () => {
    const a = analizarHoras(dosDias(), 113);
    expect(avisoPocosDias(a)).toContain('Solo hay 2 días de datos');
    expect(avisoPocosDias({ ...a, orientativo: false })).toBeNull();
    expect(avisoPocosDias({ ...a, estado: 'insuficiente' })).toBeNull();
    expect(avisoPocosDias({ ...a, dias: 1 })).toContain('Solo hay 1 día de datos');
  });
});
