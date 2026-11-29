import { useEffect, useRef } from 'react';
import type { MouseEvent, PointerEvent } from 'react';

export const HOLD_MS = 500;
export const HOLD_SLOP = 8;
export const SWALLOW_MS = 700;
const TWICE_MS = 400;

let heldAt = -Infinity;

export const justHeld = (): boolean => Date.now() - heldAt < SWALLOW_MS;

export function useHold(fire: () => void): {
  handlers: {
    onPointerDown: (event: PointerEvent<HTMLElement>) => void;
    onPointerMove: (event: PointerEvent<HTMLElement>) => void;
    onPointerUp: () => void;
    onPointerCancel: () => void;
    onPointerLeave: () => void;
    onContextMenu: (event: MouseEvent<HTMLElement>) => void;
  };
  consumed: () => boolean;
} {
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const forget = useRef<ReturnType<typeof setTimeout> | null>(null);
  const origin = useRef<{ x: number; y: number } | null>(null);
  const fired = useRef(false);
  const openedAt = useRef(-Infinity);
  const latest = useRef(fire);
  latest.current = fire;
  const stop = () => {
    if (timer.current !== null) clearTimeout(timer.current);
    timer.current = null;
    origin.current = null;
  };
  const unfire = () => {
    if (forget.current !== null) clearTimeout(forget.current);
    forget.current = null;
    fired.current = false;
  };
  const open = () => {
    openedAt.current = Date.now();
    heldAt = openedAt.current;
    latest.current();
  };
  useEffect(() => () => { stop(); unfire(); }, []);
  return {
    handlers: {
      onPointerDown: event => {
        if (event.pointerType === 'mouse' && event.button !== 0) return;
        stop();
        unfire();
        origin.current = { x: event.clientX, y: event.clientY };
        timer.current = setTimeout(() => {
          timer.current = null;
          origin.current = null;
          fired.current = true;
          forget.current = setTimeout(unfire, SWALLOW_MS);
          open();
        }, HOLD_MS);
      },
      onPointerMove: event => {
        const from = origin.current;
        if (from && Math.hypot(event.clientX - from.x, event.clientY - from.y) > HOLD_SLOP) stop();
      },
      onPointerUp: stop,
      onPointerCancel: stop,
      onPointerLeave: stop,
      onContextMenu: event => {
        event.preventDefault();
        stop();
        if (Date.now() - openedAt.current < TWICE_MS) return;
        open();
      },
    },
    consumed: () => {
      const was = fired.current;
      unfire();
      return was;
    },
  };
}
