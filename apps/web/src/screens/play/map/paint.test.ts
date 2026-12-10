import { describe, it, expect } from 'vitest';
import { recordingBrush } from './brush.ts';
import type { Stroke } from './brush.ts';
import { INK, barTone, paintFrame } from './paint.ts';
import type { Frame, FramePiece } from './frame.ts';

const piece = (id: string, x: number, y: number, extra: Partial<FramePiece> = {}): FramePiece => ({
  id, x, y, name: id, face: undefined, side: 'none', mine: false, turn: false, target: false, picked: false, hidden: false, icons: [], more: 0, ...extra,
});
const frame = (pieces: FramePiece[], cols = 4, rows = 3): Frame => ({ cols, rows, pieces, off: [] });
const camera = { x: 10, y: 20, zoom: 50 };
const view = { w: 400, h: 300 };

const draw = (data: Frame, near = false, carry: Parameters<typeof paintFrame>[4]['carry'] = null): Stroke[] => {
  const brush = recordingBrush();
  paintFrame(brush, data, view, camera, { near, carry });
  return brush.strokes;
};
const lines = (strokes: Stroke[]) => strokes.filter((one): one is Extract<Stroke, { op: 'line' }> => one.op === 'line');
const circles = (strokes: Stroke[]) => strokes.filter((one): one is Extract<Stroke, { op: 'circle' }> => one.op === 'circle');
const rects = (strokes: Stroke[]) => strokes.filter((one): one is Extract<Stroke, { op: 'rect' }> => one.op === 'rect');

describe('рисование кадра', () => {
  it('начинается с размера холста, кончается концом; сетка — внутренние линии и рамка поля', () => {
    const strokes = draw(frame([]));
    expect(strokes[0]).toEqual({ op: 'begin', width: 400, height: 300 });
    expect(strokes.at(-1)).toEqual({ op: 'end' });
    const grid = lines(strokes).filter(one => one.color === INK.grid);
    expect(grid).toHaveLength(3 + 2);
    expect(grid[0]).toMatchObject({ x1: 60, y1: 20, x2: 60, y2: 170 });
    expect(lines(strokes).filter(one => one.color === INK.gridUnder)).toHaveLength(3 + 2);
    expect(rects(strokes)[0]).toMatchObject({ x: 10, y: 20, width: 200, height: 150, filled: false, color: INK.edge });
  });

  it('кольца: чей ход, цель, выбранная фишка — каждое своим цветом вокруг центра клетки', () => {
    const strokes = draw(frame([piece('а', 1, 1, { turn: true }), piece('б', 2, 1, { target: true }), piece('в', 0, 0, { picked: true })]));
    const ring = (color: string) => circles(strokes).filter(one => one.color === color);
    expect(ring(INK.turn)).toMatchObject([{ x: 85, y: 95 }]);
    expect(ring(INK.target)).toMatchObject([{ x: 135, y: 95 }]);
    expect(ring(INK.picked)).toMatchObject([{ x: 35, y: 45 }]);
  });

  it('«вплотную»: квадрат 3 на 3 вокруг выбранной фишки, только когда в действии есть такой вход', () => {
    const data = frame([piece('а', 1, 1, { picked: true })]);
    const near = rects(draw(data, true)).filter(one => one.color === INK.near);
    expect(near).toMatchObject([{ x: 10, y: 20, width: 150, height: 150, filled: false }]);
    expect(rects(draw(data, false)).filter(one => one.color === INK.near)).toEqual([]);
    expect(rects(draw(frame([piece('б', 1, 1)]), true)).filter(one => one.color === INK.near)).toEqual([]);
  });

  it('линия меры идёт от выбранной фишки к каждой цели', () => {
    const strokes = draw(frame([piece('а', 0, 0, { picked: true }), piece('б', 3, 2, { target: true }), piece('в', 2, 2)]));
    expect(lines(strokes).filter(one => one.color === INK.measure)).toMatchObject([{ x1: 35, y1: 45, x2: 185, y2: 145 }]);
  });

  it('полоса здоровья под фишкой: подложка и заливка по доле, цвет по доле', () => {
    const strokes = draw(frame([piece('а', 1, 0, { health: { share: 50 } })]));
    const bars = rects(strokes).filter(one => one.filled);
    expect(bars).toHaveLength(2);
    expect(bars[1]!.width).toBeCloseTo(bars[0]!.width / 2);
    expect(bars[1]!.color).toBe(barTone(50));
    expect(barTone(80)).toBe(INK.good);
    expect(barTone(30)).toBe(INK.warn);
    expect(barTone(10)).toBe(INK.bad);
    expect(rects(draw(frame([piece('а', 1, 0)]))).filter(one => one.filled)).toEqual([]);
  });

  it('полоса здоровья берёт цвет и толщину из оформления фишек модуля', () => {
    const brush = recordingBrush();
    paintFrame(brush, frame([piece('а', 1, 0, { health: { share: 50 } })]), { w: 400, h: 300 }, { x: 10, y: 20, zoom: 50 }, { near: false, carry: null, bars: { а: { color: 'rgb(1, 2, 3)', height: 9 } } });
    const fill = rects(brush.strokes).filter(one => one.filled).at(-1)!;
    expect(fill).toMatchObject({ color: 'rgb(1, 2, 3)', height: 9 });
  });

  it('тень переносимой фишки и клетка, куда она встанет', () => {
    const strokes = draw(frame([piece('а', 1, 1)]), false, { id: 'а', x: 150, y: 100, cell: { x: 2, y: 1 } });
    expect(circles(strokes).filter(one => one.filled)).toMatchObject([{ x: 150, y: 100, color: INK.shadow }]);
    expect(rects(strokes).filter(one => one.color === INK.landing)).toMatchObject([{ x: 110, y: 70, width: 50, height: 50, filled: true }]);
    expect(rects(draw(frame([]), false, { id: 'а', x: 1, y: 1, cell: null })).filter(one => one.color === INK.landing)).toEqual([]);
  });
});
