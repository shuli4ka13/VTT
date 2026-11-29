import { describe, it, expect } from 'vitest';
import type { Sheet } from '@vtt/schema';
import { mapFrame, fieldSize } from './frame.ts';
import type { FrameInput } from './frame.ts';

const sheet = (id: string, name: string): Sheet => ({ id, systemId: 'x', name, values: {}, has: [], effects: [] }) as unknown as Sheet;
const a = sheet('а', 'Арвен');
const b = sheet('б', 'Мирра');
const c = sheet('в', 'Огр');

const input = (extra: Partial<FrameInput> = {}): FrameInput => ({
  sheets: [a, b, c],
  places: { а: { x: 3, y: 1 }, б: { x: 4, y: 2 } },
  rows: { top: [{ sheet: c, hidden: false }, { sheet: b, hidden: true }], bottom: [{ sheet: a, hidden: false }] },
  from: null, to: [], turn: null, me: null, party: new Set(),
  notes: {}, healthOf: () => null, statesOf: () => [], faceOf: () => undefined,
  ...extra,
});

describe('кадр поля', () => {
  it('на поле — те, у кого есть место; остальные в «не на поле»', () => {
    const frame = mapFrame(input());
    expect(frame.pieces.map(one => [one.id, one.x, one.y])).toEqual([['б', 4, 2], ['а', 3, 1]]);
    expect(frame.off).toEqual(['в']);
    expect(frame.pieces[0]!.hidden).toBe(true);
  });

  it('ярлыки: ты, цель, выбран, ход, сторона', () => {
    const frame = mapFrame(input({ me: 'а', from: 'а', to: ['б'], turn: 'б', party: new Set(['а']) }));
    const one = (id: string) => frame.pieces.find(piece => piece.id === id)!;
    expect(one('а')).toMatchObject({ mine: true, picked: true, target: false, turn: false, side: 'ally' });
    expect(one('б')).toMatchObject({ mine: false, picked: false, target: true, turn: true, side: 'foe' });
    expect(mapFrame(input()).pieces[0]!.side).toBe('none');
  });

  it('здоровье по видимости, значки до трёх и «+N», строка исхода', () => {
    const states = ['1', '2', '3', '4', '5'].map(key => ({ key, label: key, icon: undefined, left: null }));
    const frame = mapFrame(input({
      healthOf: id => (id === 'а' ? { value: 5, max: 10 } : id === 'б' ? { share: 140 } : null),
      statesOf: one => (one.id === 'а' ? states : []),
      notes: { б: 'промах' },
    }));
    const one = (id: string) => frame.pieces.find(piece => piece.id === id)!;
    expect(one('а').health).toEqual({ share: 50 });
    expect(one('б').health).toEqual({ share: 100 });
    expect(one('а').icons.map(icon => icon.key)).toEqual(['5', '4', '3']);
    expect(one('а').more).toBe(2);
    expect(one('б').note).toBe('промах');
    expect(one('б').icons).toEqual([]);
  });

  it('размер поля: без клетки 20 на 12, с клеткой — по картинке, не больше 200', () => {
    expect(mapFrame(input()).cols).toBe(20);
    expect(mapFrame(input()).rows).toBe(12);
    expect(fieldSize({ art: 'u', cell: 70 }, { width: 1400, height: 700 }, [])).toEqual({ cols: 20, rows: 10 });
    expect(fieldSize({ art: 'u', cell: 8 }, { width: 5000, height: 100 }, [])).toEqual({ cols: 200, rows: 13 });
    expect(fieldSize({ art: 'u', cell: 70 }, null, [])).toEqual({ cols: 20, rows: 12 });
    expect(fieldSize({ art: 'u' }, { width: 1400, height: 700 }, [])).toEqual({ cols: 20, rows: 12 });
    expect(fieldSize(undefined, null, [{ x: 24, y: 1 }])).toEqual({ cols: 25, rows: 12 });
  });

  it('картинка и клетка попадают в кадр', () => {
    expect(mapFrame(input({ backdrop: { art: 'u', cell: 50 } })).picture).toEqual({ art: 'u', cell: 50 });
    expect(mapFrame(input({ backdrop: { art: 'u' } })).picture).toEqual({ art: 'u' });
    expect(mapFrame(input()).picture).toBeUndefined();
  });
});
