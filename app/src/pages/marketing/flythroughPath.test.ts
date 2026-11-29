// The flythrough's geometry: the sheet lies flat, bends up, and its rows meet.
import { describe, expect, it } from 'vitest';
import { placeRow, pointAt, rowStarts, rowVisible, sectionAt, type Bend } from './flythroughPath';

const bend: Bend = { flat: 1000, radius: 800, angle: Math.PI / 3 };

describe('the sheet', () => {
  it('lies flat up to the bend, behind the camera too', () => {
    expect(pointAt(-200, bend)).toEqual({ ahead: -200, up: 0 });
    expect(pointAt(1000, bend)).toEqual({ ahead: 1000, up: 0 });
  });

  it('rises along the bend, then carries on straight at its last angle', () => {
    const top = pointAt(1000 + 800 * (Math.PI / 3), bend);
    expect(top.ahead).toBeCloseTo(1000 + 800 * Math.sin(Math.PI / 3));
    expect(top.up).toBeCloseTo(400);
    const beyond = pointAt(1000 + 800 * (Math.PI / 3) + 100, bend);
    expect(beyond.ahead - top.ahead).toBeCloseTo(50);
    expect(beyond.up - top.up).toBeCloseTo(100 * Math.sin(Math.PI / 3));
  });

  it('draws a flat row at its full length, and a row on the bend tilted up', () => {
    const flatRow = placeRow(100, 400, 0, bend);
    expect(flatRow.tilt).toBe(0);
    expect(flatRow.length).toBe(300);
    const steep = placeRow(2000, 2300, 0, bend);
    expect(steep.tilt).toBeCloseTo(Math.PI / 3);
    expect(steep.length).toBeCloseTo(300);
  });

  it('leaves no gap between neighbouring rows on the bend', () => {
    const a = placeRow(900, 1200, 0, bend);
    const b = placeRow(1200, 1500, 0, bend);
    const aFarAhead = a.near.ahead + a.length * Math.cos(a.tilt);
    const aFarUp = a.near.up + a.length * Math.sin(a.tilt);
    expect(aFarAhead).toBeCloseTo(b.near.ahead);
    expect(aFarUp).toBeCloseTo(b.near.up);
  });

  it('moves rows towards the camera as it travels', () => {
    expect(placeRow(500, 600, 300, bend).near.ahead).toBe(200);
  });
});

describe('rows and sections', () => {
  it('puts each row straight after the one before', () => {
    expect(rowStarts([100, 250, 50])).toEqual([0, 100, 350, 400]);
  });

  it('skips rows well behind the camera or past the top of the screen', () => {
    expect(rowVisible(0, 100, 2000, 500, 3000)).toBe(false);
    expect(rowVisible(1600, 1700, 2000, 500, 3000)).toBe(true);
    expect(rowVisible(5100, 5200, 2000, 500, 3000)).toBe(false);
  });

  it('knows which section the reader is in', () => {
    expect(sectionAt([0, 800, 2000], 0, 300)).toBe(0);
    expect(sectionAt([0, 800, 2000], 600, 300)).toBe(1);
    expect(sectionAt([0, 800, 2000], 5000, 300)).toBe(2);
  });
});
