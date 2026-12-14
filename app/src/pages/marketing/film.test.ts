import { describe, expect, it } from 'vitest';
import { filmAt, filmData, filmFit } from './film';

// A film of 3 opening pictures and 5 along the journey, the last two after the page reached the end.
const film = filmData({
  fps: 30, w: 1600, h: 1000, near: 0.9, lead: 3, says: ['Your truck', '3 pallets'],
  f: [
    [0, 0, 0, 0, 0.6, 400, 300, 0], [0, 0, 0, 0, 0.7, 400, 300, 0], [0, 0, 0, 0, 0.9, 400, 300, 0],
    [10, 2, 0, 0, 0.9, 400, 300, 0], [20, 9, 0, 0, 0.9, 400, 300, 1], [30, 20, 0, 0, 0.9, 400, 300, 1],
    [30, 27, 0, 0, 0.9, 400, 300, 1], [30, 30, 0, 0, 0.9, 400, 300, 1],
  ],
});

describe('the film', () => {
  it('reads its records', () => {
    expect(film.frames).toHaveLength(8);
    expect(film.frames[4].says).toBe('3 pallets');
  });
  it('goes through the opening by how far it is scrolled', () => {
    expect(filmAt(film, 0, 0)).toBe(0);
    expect(filmAt(film, 0.5, 0)).toBe(1);
    expect(filmAt(film, 0.999, 0)).toBeCloseTo(1.998);
  });
  it('goes along the journey by the moment the page asks for, between pictures', () => {
    expect(filmAt(film, 1, 0)).toBe(3);
    expect(filmAt(film, 1, 15)).toBeCloseTo(3.5);
    expect(filmAt(film, 1, 25)).toBeCloseTo(4.5);
  });
  it('plays on to the truck arrived at the end', () => {
    expect(filmAt(film, 1, 30)).toBe(7);
    expect(filmAt(film, 1, 99)).toBe(7);
  });
  it('is laid over a window at the camera scale there, never leaving an edge bare', () => {
    expect(filmFit(film, 1600, 1000, 0.9)).toBe(1);
    expect(filmFit(film, 1920, 1080, 1.0)).toBeCloseTo(1.2);
    expect(filmFit(film, 1440, 900, 0.86)).toBeCloseTo(0.9556, 3);
  });
});
