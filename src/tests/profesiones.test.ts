import { describe, expect, it } from 'vitest';
import { LINEA_PROFESION, PROFESIONES, RECETAS_PROFESION, calcularReceta, nombreProfesion, profesionDe, type Mercado, type Profesion } from '../fabricar';
import { proximoRango, rangoSinInstructor, siguienteRango } from '../rangos';
import { esServicio, nombreServicio } from '../servicios';
import { nombreObjeto } from '../formato';
import { candidatasSubida } from '../subirDatos';
import { planSubida } from '../subir';
import { AHORA, objeto, porCasa, resumen } from './fixtures';

const NUEVAS: Profesion[] = ['herreria', 'sastreria', 'ingenieria', 'encantamiento', 'mineria', 'herboristeria', 'desuello', 'pesca'];

describe('las 12 profesiones', () => {
  it('hay 12, con línea y nombre distintos', () => {
    expect(PROFESIONES).toHaveLength(12);
    expect(new Set(PROFESIONES.map((p) => LINEA_PROFESION[p])).size).toBe(12);
    expect(new Set(PROFESIONES.map(nombreProfesion)).size).toBe(12);
  });
  it.each(PROFESIONES)('%s carga con recetas', (p) => {
    expect(RECETAS_PROFESION[p].recetas.length).toBeGreaterThan(0);
  });
  it('ningún hechizo está en dos profesiones y profesionDe lo encuentra', () => {
    const vistos = new Set<number>();
    for (const p of PROFESIONES) {
      for (const r of RECETAS_PROFESION[p].recetas) {
        expect(vistos.has(r.hechizo)).toBe(false);
        vistos.add(r.hechizo);
        expect(profesionDe(r)).toBe(p);
      }
    }
  });
  it.each(NUEVAS)('profesionDe de la primera receta de %s', (p) => {
    expect(profesionDe(RECETAS_PROFESION[p].recetas[0])).toBe(p);
  });
});

describe('servicios de encantamiento', () => {
  const servicios = RECETAS_PROFESION.encantamiento.recetas.filter((r) => esServicio(r.producto));
  const mats = new Set(servicios.flatMap((r) => r.mats.map(([id]) => id)));
  const m: Mercado = {
    porCasa: porCasa(...[...mats].map((id) => resumen({ casa: 113, item: id, precio_min: 100 }))),
    objetos: new Map([...mats].map((id) => [id, objeto({ id })])),
  };

  it('hay servicios y todos tienen nombre propio', () => {
    expect(servicios.length).toBe(170);
    for (const r of servicios) {
      expect(r.producto).toBe(-r.hechizo);
      expect(nombreServicio(r.producto)).toBeTruthy();
      expect(nombreObjeto(r.producto)).toBe(nombreServicio(r.producto));
    }
  });
  it('un id negativo desconocido sigue saliendo como objeto sin nombre', () => {
    expect(nombreServicio(-1)).toBeNull();
  });
  it('calcularReceta no da opciones de venta y lo marca como servicio', () => {
    const r = calcularReceta(servicios[0], m, AHORA, {}, true);
    expect(r.motivo).toBe('servicio');
    expect(r.opciones).toEqual([]);
  });
  it('sin precio de algún material sigue siendo sin-datos', () => {
    const r = calcularReceta(servicios[0], { porCasa: porCasa(), objetos: new Map() }, AHORA, {}, true);
    expect(r.motivo).toBe('sin-datos');
  });
  it('Subir los cuenta con recuperación 0 y no rompe el plan', () => {
    const cands = candidatasSubida(servicios, m, {}, () => true, () => null, true, 7);
    expect(cands.length).toBeGreaterThan(0);
    for (const c of cands) {
      expect(c.netoSubasta).toBe(0);
      expect(c.vendedor).toBe(0);
      expect(c.cupo).toBe(0);
      expect(c.coste).toBeGreaterThan(0);
    }
    const plan = planSubida(cands, 1, 100);
    expect(plan.tramos.length).toBeGreaterThan(0);
    expect(plan.recupera).toBe(0);
    expect(Number.isFinite(plan.neto)).toBe(true);
  });
});

describe('rangos de pesca y encantamiento', () => {
  it('pesca: tras 150 el siguiente rango es el libro, no el Artesano', () => {
    expect(proximoRango(LINEA_PROFESION.pesca, 150)).toBeNull();
    expect(rangoSinInstructor(LINEA_PROFESION.pesca, 150)).toMatchObject({ max: 225, libro: 'Expert Fishing - The Bass and You' });
    expect(siguienteRango(LINEA_PROFESION.pesca, 150, 150, 60)).toBeNull();
  });
  it('pesca: con tope 225 sí toca el Artesano de instructor y con 75 el Oficial', () => {
    expect(proximoRango(LINEA_PROFESION.pesca, 225)?.max).toBe(300);
    expect(rangoSinInstructor(LINEA_PROFESION.pesca, 225)).toBeNull();
    expect(proximoRango(LINEA_PROFESION.pesca, 75)?.max).toBe(150);
  });
  it('encantamiento: tras 225 el Artesano lo enseña Annora en Uldaman', () => {
    expect(proximoRango(LINEA_PROFESION.encantamiento, 225)).toBeNull();
    expect(rangoSinInstructor(LINEA_PROFESION.encantamiento, 225)).toMatchObject({ max: 300, npc: 'Annora', sitio: 'Uldaman' });
    expect(proximoRango(LINEA_PROFESION.encantamiento, 150)?.max).toBe(225);
  });
  it('alquimia sigue igual y no tiene rangos sin instructor', () => {
    expect(proximoRango(171, 150)?.max).toBe(225);
    expect(rangoSinInstructor(171, 225)).toBeNull();
  });
});
