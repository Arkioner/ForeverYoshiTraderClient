import { describe, expect, it } from 'vitest';
import { avisosCompetencia, textoConsejo, type OrdenCompetencia } from '../competencia';
import { AHORA, H, porCasa, resumen } from './fixtures';

const orden = (o: Partial<OrdenCompetencia> = {}): OrdenCompetencia => ({
  id: 1, item: 1, casa: 113, lado: 'vender', precio: 1000, estado: 'activa', caduca: new Date(AHORA + 10 * H).toISOString(), ...o,
});
const mercado = (min: number | null, o = {}) => porCasa(resumen({ casa: 113, item: 1, precio_min: min, ...o }));

describe('avisosCompetencia: ventas', () => {
  it('sin coste conocido sugiere mínimo - 1 y pide comprobar', () => {
    const [a] = avisosCompetencia([orden()], mercado(900), AHORA);
    expect(a).toMatchObject({ tipo: 'rebajado', minimo: 900, sugerido: 899, consejo: 'comprobar' });
    expect(a.bajada).toBeCloseTo(0.1);
  });
  it('no avisa si el mínimo es igual o mayor que tu precio', () => {
    expect(avisosCompetencia([orden()], mercado(1000), AHORA)).toEqual([]);
    expect(avisosCompetencia([orden()], mercado(1500), AHORA)).toEqual([]);
  });
  it('con margen suficiente sobre el coste (neto tras comisión) todo bien', () => {
    // sugerido 899 * 0.95 = 854,05
    expect(avisosCompetencia([orden()], mercado(900), AHORA, () => 700)[0].consejo).toBe('ok-coste');
  });
  it('poco margen: neto entre coste y coste + 10 %', () => {
    const [a] = avisosCompetencia([orden()], mercado(900), AHORA, () => 800);
    expect(a.consejo).toBe('poco-margen');
    expect(a.sugerido).toBe(899);
  });
  it('pérdidas: no se recomienda rebajar', () => {
    const [a] = avisosCompetencia([orden()], mercado(900), AHORA, () => 900);
    expect(a).toMatchObject({ consejo: 'perdidas', sugerido: null });
  });
  it('la comisión depende de la casa', () => {
    // Aguasnegras 15 %: 899 * 0.85 = 764 < 800
    const o = orden({ casa: 116 });
    const [a] = avisosCompetencia([o], porCasa(resumen({ casa: 116, item: 1, precio_min: 900 })), AHORA, () => 800);
    expect(a.consejo).toBe('perdidas');
  });
  it('bajada de más del 20 %: esperar', () => {
    const [a] = avisosCompetencia([orden()], mercado(700), AHORA, () => 100);
    expect(a).toMatchObject({ consejo: 'esperar', sugerido: null });
  });
  it('sin coste, un mercado muy por debajo del precio de referencia: esperar', () => {
    const [a] = avisosCompetencia([orden({ precio_ref: 1500 })], mercado(900), AHORA);
    expect(a.consejo).toBe('esperar');
  });
  it('mínimo de 1 cobre: no hay precio sugerido', () => {
    const [a] = avisosCompetencia([orden()], mercado(1), AHORA);
    expect(a).toMatchObject({ sugerido: null, consejo: 'esperar' });
  });
});

describe('avisosCompetencia: compras y filtros', () => {
  it('compra comprable si el mínimo es igual o menor que tu límite', () => {
    const o = orden({ lado: 'comprar', precio: 500 });
    expect(avisosCompetencia([o], mercado(500), AHORA)[0]).toMatchObject({ tipo: 'comprable', minimo: 500, sugerido: null, consejo: null });
    expect(avisosCompetencia([o], mercado(501), AHORA)).toEqual([]);
  });
  it('ignora órdenes inactivas, caducadas y mercados sin datos', () => {
    expect(avisosCompetencia([orden({ estado: 'hecha' })], mercado(900), AHORA)).toEqual([]);
    expect(avisosCompetencia([orden({ caduca: new Date(AHORA - 1).toISOString() })], mercado(900), AHORA)).toEqual([]);
    expect(avisosCompetencia([orden()], mercado(null), AHORA)).toEqual([]);
    expect(avisosCompetencia([orden()], mercado(900, { listadas: 0 }), AHORA)).toEqual([]);
    expect(avisosCompetencia([orden({ item: 2 })], mercado(900), AHORA)).toEqual([]);
  });
});

describe('textoConsejo', () => {
  const base = { tipo: 'rebajado' as const, orden: orden(), minimo: 800, sugerido: null, bajada: 0.25 };
  it('una frase por consejo', () => {
    expect(textoConsejo({ ...base, consejo: 'esperar' })).toContain('un 25 % menos');
    expect(textoConsejo({ ...base, consejo: 'comprobar' })).toContain('Comprueba');
    expect(textoConsejo({ ...base, consejo: 'poco-margen' })).toContain('poco margen');
    expect(textoConsejo({ ...base, consejo: 'perdidas' })).toContain('mejor no rebajar');
  });
  it('sin consejo o con ok-coste no hay frase', () => {
    expect(textoConsejo({ ...base, consejo: null })).toBeNull();
    expect(textoConsejo({ ...base, consejo: 'ok-coste' })).toBeNull();
  });
});
