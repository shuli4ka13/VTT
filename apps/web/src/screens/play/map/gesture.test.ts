import { describe, it, expect } from 'vitest';
import { gesture, IDLE, HOLD_AFTER } from './gesture.ts';
import type { GestureOut, GestureState, PointerIn } from './gesture.ts';

const run = (inputs: PointerIn[], from: GestureState = IDLE): [GestureState, GestureOut[]] => {
  let state = from;
  const out: GestureOut[] = [];
  for (const input of inputs) {
    const [next, more] = gesture(state, input);
    state = next;
    out.push(...more);
  }
  return [state, out];
};

const down = (pointer: number, x: number, y: number, extra: Partial<Extract<PointerIn, { kind: 'down' }>> = {}): PointerIn =>
  ({ kind: 'down', pointer, x, y, t: 0, piece: null, movable: false, cell: { x: 1, y: 1 }, ...extra });
const move = (pointer: number, x: number, y: number, cell: { x: number; y: number } | null = { x: 2, y: 2 }, t = 10): PointerIn =>
  ({ kind: 'move', pointer, x, y, t, cell });
const up = (pointer: number, x: number, y: number, cell: { x: number; y: number } | null = { x: 1, y: 1 }): PointerIn =>
  ({ kind: 'up', pointer, x, y, t: 20, cell });

describe('жесты поля', () => {
  it('касание пустой клетки', () => {
    const [state, out] = run([down(1, 50, 50), up(1, 50, 50)]);
    expect(out).toEqual([{ type: 'tapCell', cell: { x: 1, y: 1 } }]);
    expect(state).toEqual(IDLE);
  });

  it('касание фишки', () => {
    const [, out] = run([down(1, 50, 50, { piece: 'а' }), up(1, 52, 51)]);
    expect(out).toEqual([{ type: 'tapPiece', id: 'а' }]);
  });

  it('сдвиг пустого места — панорама, до сдвига больше 8 px её нет', () => {
    expect(run([down(1, 50, 50), move(1, 55, 54)])[1]).toEqual([]);
    const [, out] = run([down(1, 50, 50), move(1, 70, 50), move(1, 80, 60), up(1, 80, 60)]);
    expect(out).toEqual([{ type: 'pan', dx: 20, dy: 0 }, { type: 'pan', dx: 10, dy: 10 }]);
  });

  it('сдвиг своей фишки — перенос: тень идёт за пальцем, отпустили — «с — на»', () => {
    const [state, out] = run([
      down(1, 50, 50, { piece: 'а', movable: true, cell: { x: 1, y: 1 } }),
      move(1, 90, 90, { x: 2, y: 2 }),
      move(1, 130, 90, { x: 3, y: 2 }),
      up(1, 130, 90, { x: 3, y: 2 }),
    ]);
    expect(out).toEqual([
      { type: 'carry', id: 'а', x: 90, y: 90, cell: { x: 2, y: 2 } },
      { type: 'carry', id: 'а', x: 130, y: 90, cell: { x: 3, y: 2 } },
      { type: 'carried' },
      { type: 'move', id: 'а', from: { x: 1, y: 1 }, to: { x: 3, y: 2 } },
    ]);
    expect(state).toEqual(IDLE);
  });

  it('отпустили в той же клетке или за полем — переноса нет', () => {
    const start = down(1, 50, 50, { piece: 'а', movable: true });
    expect(run([start, move(1, 70, 70, { x: 1, y: 1 }), up(1, 52, 52, { x: 1, y: 1 })])[1].some(out => out.type === 'move')).toBe(false);
    expect(run([start, move(1, 70, 70), up(1, 900, 900, null)])[1].some(out => out.type === 'move')).toBe(false);
  });

  it('чужую фишку игрок не тянет — сдвиг двигает поле', () => {
    const [, out] = run([down(1, 50, 50, { piece: 'б', movable: false }), move(1, 80, 50), up(1, 80, 50)]);
    expect(out).toEqual([{ type: 'pan', dx: 30, dy: 0 }]);
  });

  it('удержание фишки через 500 мс, и отпускание после него не считается касанием', () => {
    const [state, held] = run([down(1, 50, 50, { piece: 'а' }), { kind: 'tick', t: HOLD_AFTER - 1 }]);
    expect(held).toEqual([]);
    const [after, out] = run([{ kind: 'tick', t: HOLD_AFTER }, up(1, 50, 50)], state);
    expect(out).toEqual([{ type: 'hold', id: 'а' }]);
    expect(after).toEqual(IDLE);
  });

  it('удержание пустого места ничего не делает; сдвиг больше 8 px отменяет удержание', () => {
    expect(run([down(1, 50, 50), { kind: 'tick', t: 600 }])[1]).toEqual([]);
    const [, out] = run([down(1, 50, 50, { piece: 'б' }), move(1, 70, 50), { kind: 'tick', t: 600 }]);
    expect(out).toEqual([{ type: 'pan', dx: 20, dy: 0 }]);
  });

  it('два пальца — масштаб щипком и панорама серединой, потом поле ждёт, пока все пальцы подняты', () => {
    const [state, out] = run([down(1, 100, 100), down(2, 200, 100), move(2, 300, 100)]);
    expect(out).toEqual([{ type: 'pan', dx: 50, dy: 0 }, { type: 'zoom', factor: 2, x: 200, y: 100 }]);
    const [mid, none] = run([up(2, 300, 100)], state);
    expect(none).toEqual([]);
    expect(mid.mode).toBe('spent');
    expect(run([move(1, 150, 100), up(1, 150, 100)], mid)[0]).toEqual(IDLE);
  });

  it('второй палец во время переноса отменяет тень', () => {
    const [, out] = run([down(1, 50, 50, { piece: 'а', movable: true }), move(1, 90, 90), down(2, 300, 300)]);
    expect(out.at(-1)).toEqual({ type: 'carried' });
  });

  it('колесо — масштаб к курсору, вверх приближает', () => {
    const [, out] = run([{ kind: 'wheel', x: 10, y: 20, delta: -100 }, { kind: 'wheel', x: 10, y: 20, delta: 100 }]);
    expect(out[0]).toMatchObject({ type: 'zoom', x: 10, y: 20 });
    expect((out[0] as { factor: number }).factor).toBeGreaterThan(1);
    expect((out[1] as { factor: number }).factor).toBeLessThan(1);
  });

  it('отмена возвращает в покой', () => {
    expect(run([down(1, 50, 50), { kind: 'cancel', pointer: 1 }])[0]).toEqual(IDLE);
  });
});
