import { describe, expect, it } from 'vitest';
import { VENTANA_MS, puntosChispa, zonaPrecio } from '../chispas';
import { AHORA, H } from './fixtures';

const iso = (ms: number) => new Date(AHORA - ms).toISOString();

describe('puntosChispa', () => {
  it('línea escalonada: cada precio dura hasta el siguiente cambio y el último hasta ahora', () => {
    const r = puntosChispa([iso(12 * H), iso(3 * H)], [100, 200], AHORA);
    expect(r.tramos).toEqual([[{ x: 0.5, y: 100 }, { x: 0.875, y: 100 }, { x: 0.875, y: 200 }, { x: 1, y: 200 }]]);
    expect(r.min).toBe(100);
    expect(r.max).toBe(200);
    expect(r.ultimo).toBe(200);
  });
  it('un precio 0 corta la línea en tramos', () => {
    const r = puntosChispa([iso(18 * H), iso(12 * H), iso(6 * H)], [100, 0, 300], AHORA);
    expect(r.tramos).toHaveLength(2);
    expect(r.tramos[0]).toEqual([{ x: 0.25, y: 100 }, { x: 0.5, y: 100 }]);
    expect(r.tramos[1]).toEqual([{ x: 0.75, y: 300 }, { x: 1, y: 300 }]);
    expect(r.ultimo).toBe(300);
  });
  it('si el último es 0 no hay precio actual', () => {
    const r = puntosChispa([iso(12 * H), iso(H)], [100, 0], AHORA);
    expect(r.ultimo).toBeNull();
    expect(r.max).toBe(100);
  });
  it('sin datos', () => {
    expect(puntosChispa([], [], AHORA)).toEqual({ tramos: [], min: null, max: null, ultimo: null });
  });
  it('lo anterior a la ventana se pega al borde y no cuenta para el rango si no dura nada', () => {
    const r = puntosChispa([iso(30 * H), iso(26 * H), iso(10 * H)], [999, 50, 70], AHORA);
    expect(r.min).toBe(50); // el 999 dura 0 dentro de la ventana; el 50 se mantiene hasta el siguiente cambio
    expect(r.max).toBe(70);
    expect(r.tramos[0][0].x).toBe(0);
  });
  it('ordena filas desordenadas e ignora valores no válidos', () => {
    const r = puntosChispa([iso(H), 'no es fecha', iso(12 * H)], [200, 5, NaN], AHORA);
    expect(r.min).toBe(200);
    expect(r.ultimo).toBe(200);
  });
  it('usa la longitud menor si los arrays no coinciden', () => {
    expect(puntosChispa([iso(H), iso(2 * H)], [10], AHORA).ultimo).toBe(10);
  });
  it('la ventana es de 24 h', () => {
    expect(VENTANA_MS).toBe(24 * H);
  });
});

describe('zonaPrecio', () => {
  it('tercios del rango', () => {
    expect(zonaPrecio(100, 100, 400)).toBe('bajo');
    expect(zonaPrecio(200, 100, 400)).toBe('bajo'); // límite inclusive
    expect(zonaPrecio(250, 100, 400)).toBe('medio');
    expect(zonaPrecio(300, 100, 400)).toBe('alto');
    expect(zonaPrecio(400, 100, 400)).toBe('alto');
  });
  it('rango plano o sin datos es medio', () => {
    expect(zonaPrecio(100, 100, 100)).toBe('medio');
    expect(zonaPrecio(null, 100, 200)).toBe('medio');
    expect(zonaPrecio(undefined, 100, 200)).toBe('medio');
    expect(zonaPrecio(150, null, null)).toBe('medio');
    expect(zonaPrecio(Infinity, 100, 200)).toBe('medio');
  });
});
