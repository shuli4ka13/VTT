import { describe, it, expect } from 'vitest';
import { cellAt, clamp, fit, panBy, toCell, toScreen, zoomAt, ZOOM_MAX, ZOOM_MIN, READABLE } from './camera.ts';

const field = { cols: 20, rows: 12 };
const view = { w: 800, h: 480 };

describe('камера', () => {
  it('экран и клетка обратимы', () => {
    const camera = { x: 30, y: -10, zoom: 40 };
    const at = toScreen(camera, 3.5, 2.25);
    expect(toCell(camera, at.x, at.y)).toEqual({ x: 3.5, y: 2.25 });
  });

  it('клетка под точкой; вне поля — ничего', () => {
    const camera = { x: 0, y: 0, zoom: 40 };
    expect(cellAt(camera, field, 130, 50)).toEqual({ x: 3, y: 1 });
    expect(cellAt(camera, field, -1, 50)).toBeNull();
    expect(cellAt(camera, field, 801, 50)).toBeNull();
  });

  it('«вписать»: поле целиком по центру, масштаб в пределах 16–96', () => {
    expect(fit(view, field)).toEqual({ x: 0, y: 0, zoom: 40 });
    const wide = fit({ w: 1600, h: 480 }, field);
    expect(wide.zoom).toBe(40);
    expect(wide.x).toBe(400);
    expect(fit({ w: 100, h: 100 }, field).zoom).toBe(READABLE);
    const phone = fit({ w: 360, h: 500 }, field, { x: 3, y: 4 });
    expect(phone.zoom).toBe(READABLE);
    expect(phone.x + 3.5 * READABLE).toBe(180);
    expect(phone.y + 4.5 * READABLE).toBe(250);
    expect(fit({ w: 9000, h: 9000 }, { cols: 5, rows: 5 }).zoom).toBe(ZOOM_MAX);
  });

  it('масштаб держится в пределах и не сдвигает точку под курсором', () => {
    const start = { x: 0, y: 0, zoom: 40 };
    const bigger = zoomAt(start, 400, 240, 1.5, view, field);
    expect(bigger.zoom).toBe(60);
    expect(toCell(bigger, 400, 240)).toEqual(toCell(start, 400, 240));
    expect(zoomAt(start, 400, 240, 100, view, field).zoom).toBe(ZOOM_MAX);
    expect(zoomAt(start, 400, 240, 0.001, view, field).zoom).toBe(ZOOM_MIN);
  });

  it('панорама — краями поля с запасом в две клетки', () => {
    const camera = { x: 0, y: 0, zoom: 80 };
    expect(panBy(camera, 5000, 5000, view, field)).toMatchObject({ x: 160, y: 160 });
    const far = panBy(camera, -5000, -5000, view, field);
    expect(far.x).toBe(800 - 20 * 80 - 160);
    expect(far.y).toBe(480 - 12 * 80 - 160);
  });

  it('малое поле стоит по центру, сдвинуть нельзя', () => {
    const small = { cols: 4, rows: 3 };
    const camera = clamp({ x: 500, y: 500, zoom: 40 }, view, small);
    expect(camera).toEqual({ zoom: 40, x: 320, y: 180 });
  });
});
