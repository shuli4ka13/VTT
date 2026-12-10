export const HOLD_AFTER = 500;
export const MOVE_SLOP = 8;

export interface Cell { x: number; y: number }

export type PointerIn =
  | { kind: 'down'; pointer: number; x: number; y: number; t: number; piece: string | null; movable: boolean; cell: Cell | null }
  | { kind: 'move'; pointer: number; x: number; y: number; t: number; cell: Cell | null }
  | { kind: 'up'; pointer: number; x: number; y: number; t: number; cell: Cell | null }
  | { kind: 'cancel'; pointer: number }
  | { kind: 'tick'; t: number }
  | { kind: 'wheel'; x: number; y: number; delta: number };

export type GestureOut =
  | { type: 'pan'; dx: number; dy: number }
  | { type: 'zoom'; factor: number; x: number; y: number }
  | { type: 'carry'; id: string; x: number; y: number; cell: Cell | null }
  | { type: 'carried' }
  | { type: 'move'; id: string; from: Cell; to: Cell }
  | { type: 'tapPiece'; id: string }
  | { type: 'tapCell'; cell: Cell }
  | { type: 'hold'; id: string };

interface Spot { x: number; y: number }

export type GestureState =
  | { mode: 'idle' }
  | { mode: 'press'; pointer: number; from: Spot; at: number; piece: string | null; movable: boolean; cell: Cell | null; held: boolean }
  | { mode: 'pan'; pointer: number; last: Spot }
  | { mode: 'carry'; pointer: number; id: string; origin: Cell }
  | { mode: 'pinch'; points: Record<number, Spot>; distance: number; middle: Spot }
  | { mode: 'spent'; down: number[] };

export const IDLE: GestureState = { mode: 'idle' };

const WHEEL_RATE = 0.0015;

const between = (a: Spot, b: Spot): number => Math.hypot(a.x - b.x, a.y - b.y);
const middleOf = (a: Spot, b: Spot): Spot => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });

export function gesture(state: GestureState, input: PointerIn): [GestureState, GestureOut[]] {
  if (input.kind === 'wheel') {
    return [state, [{ type: 'zoom', factor: Math.exp(-input.delta * WHEEL_RATE), x: input.x, y: input.y }]];
  }
  if (input.kind === 'tick') {
    if (state.mode === 'press' && state.piece && !state.held && input.t - state.at >= HOLD_AFTER) {
      return [{ ...state, held: true }, [{ type: 'hold', id: state.piece }]];
    }
    return [state, []];
  }
  if (input.kind === 'cancel') {
    if (state.mode === 'carry' && state.pointer === input.pointer) return [IDLE, [{ type: 'carried' }]];
    if ('pointer' in state && state.pointer === input.pointer) return [IDLE, []];
    if (state.mode === 'pinch' && input.pointer in state.points) return [spentAfter(state, input.pointer), []];
    if (state.mode === 'spent') return [dropped(state, input.pointer), []];
    return [state, []];
  }
  if (input.kind === 'down') {
    const here = { x: input.x, y: input.y };
    if (state.mode === 'idle') {
      return [{ mode: 'press', pointer: input.pointer, from: here, at: input.t, piece: input.piece, movable: input.movable, cell: input.cell, held: false }, []];
    }
    if (state.mode === 'press' || state.mode === 'pan' || state.mode === 'carry') {
      const first = state.mode === 'press' ? state.from : state.mode === 'pan' ? state.last : { x: input.x, y: input.y };
      const out: GestureOut[] = state.mode === 'carry' ? [{ type: 'carried' }] : [];
      const points = { [state.pointer]: first, [input.pointer]: here };
      return [{ mode: 'pinch', points, distance: Math.max(1, between(first, here)), middle: middleOf(first, here) }, out];
    }
    if (state.mode === 'pinch') return [{ mode: 'spent', down: [...Object.keys(state.points).map(Number), input.pointer] }, []];
    return [{ mode: 'spent', down: [...state.down, input.pointer] }, []];
  }
  if (input.kind === 'move') {
    const here = { x: input.x, y: input.y };
    if (state.mode === 'press' && state.pointer === input.pointer) {
      if (state.held) return [state, []];
      if (between(state.from, here) <= MOVE_SLOP) return [state, []];
      if (state.piece && state.movable && state.cell) {
        return [
          { mode: 'carry', pointer: input.pointer, id: state.piece, origin: state.cell },
          [{ type: 'carry', id: state.piece, x: input.x, y: input.y, cell: input.cell }],
        ];
      }
      return [
        { mode: 'pan', pointer: input.pointer, last: here },
        [{ type: 'pan', dx: input.x - state.from.x, dy: input.y - state.from.y }],
      ];
    }
    if (state.mode === 'pan' && state.pointer === input.pointer) {
      return [{ ...state, last: here }, [{ type: 'pan', dx: input.x - state.last.x, dy: input.y - state.last.y }]];
    }
    if (state.mode === 'carry' && state.pointer === input.pointer) {
      return [state, [{ type: 'carry', id: state.id, x: input.x, y: input.y, cell: input.cell }]];
    }
    if (state.mode === 'pinch' && input.pointer in state.points) {
      const points = { ...state.points, [input.pointer]: here };
      const [a, b] = Object.values(points) as [Spot, Spot];
      const distance = Math.max(1, between(a, b));
      const middle = middleOf(a, b);
      const out: GestureOut[] = [];
      if (middle.x !== state.middle.x || middle.y !== state.middle.y) out.push({ type: 'pan', dx: middle.x - state.middle.x, dy: middle.y - state.middle.y });
      if (distance !== state.distance) out.push({ type: 'zoom', factor: distance / state.distance, x: middle.x, y: middle.y });
      return [{ mode: 'pinch', points, distance, middle }, out];
    }
    return [state, []];
  }
  if (state.mode === 'press' && state.pointer === input.pointer) {
    if (state.held) return [IDLE, []];
    if (state.piece) return [IDLE, [{ type: 'tapPiece', id: state.piece }]];
    return [IDLE, input.cell ? [{ type: 'tapCell', cell: input.cell }] : []];
  }
  if (state.mode === 'pan' && state.pointer === input.pointer) return [IDLE, []];
  if (state.mode === 'carry' && state.pointer === input.pointer) {
    const out: GestureOut[] = [{ type: 'carried' }];
    if (input.cell && (input.cell.x !== state.origin.x || input.cell.y !== state.origin.y)) {
      out.push({ type: 'move', id: state.id, from: state.origin, to: input.cell });
    }
    return [IDLE, out];
  }
  if (state.mode === 'pinch' && input.pointer in state.points) return [spentAfter(state, input.pointer), []];
  if (state.mode === 'spent') return [dropped(state, input.pointer), []];
  return [state, []];
}

function spentAfter(state: Extract<GestureState, { mode: 'pinch' }>, lifted: number): GestureState {
  const left = Object.keys(state.points).map(Number).filter(one => one !== lifted);
  return left.length ? { mode: 'spent', down: left } : IDLE;
}

function dropped(state: Extract<GestureState, { mode: 'spent' }>, lifted: number): GestureState {
  const left = state.down.filter(one => one !== lifted);
  return left.length ? { mode: 'spent', down: left } : IDLE;
}
