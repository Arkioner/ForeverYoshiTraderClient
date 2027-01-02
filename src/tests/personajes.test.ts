import { describe, expect, it } from 'vitest';
import { mismoPj, nombrePj, textoPj } from '../personajes';
import { elegirPersonaje, type PjProfesion } from '../sabidas';

const p = (pj: string): PjProfesion => ({ pj, nivel: 1, maximo: 75, nivelPj: 1, t: '2027-01-01T00:00:00Z' });

describe('personajes con apellido', () => {
  it('quita el reino, también vacío, y respeta guiones del apellido', () => {
    expect(['Ana Uno-', 'Ana Uno-Rn', 'Ana Uno-Dos-', 'Ana-Rn', 'Ana'].map(nombrePj)).toEqual(['Ana Uno', 'Ana Uno', 'Ana Uno-Dos', 'Ana', 'Ana']);
    expect(['Ana Uno-', 'Ana Uno-Rn'].map(textoPj)).toEqual(['Ana Uno', 'Ana Uno-Rn']);
  });
  it('la clave antigua vale por la nueva, pero dos apellidos no son el mismo', () => {
    expect(mismoPj('Ana-', 'Ana Uno-')).toBe(true);
    expect(mismoPj('Ana Dos-', 'Ana Uno-')).toBe(false);
  });
  it('el personaje recordado con la clave antigua sigue elegido', () => {
    const lista = [p('Eva Tres-'), p('Ana Uno-')];
    expect(elegirPersonaje(lista, 'Ana-')?.pj).toBe('Ana Uno-');
    expect(elegirPersonaje(lista, 'Ana Uno-')?.pj).toBe('Ana Uno-');
    expect(elegirPersonaje(lista, 'Zoe-')?.pj).toBe('Eva Tres-');
  });
});
