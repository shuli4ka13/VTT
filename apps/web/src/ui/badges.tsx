import { useEffect, useRef } from 'react';
import type { ReactNode, TouchEvent } from 'react';

export interface BadgeItem<T extends string> { key: T; label: string; count?: number }

export const SWIPE_MIN = 48;

const KEEP = 'input, textarea, select, [role="slider"], [data-noswipe], .badges__row, .v-stepper, .v-slider, .v-pips, .v-charges, .field-board';

export function swipeBlocked(target: EventTarget | null, stop: Element): boolean {
  if (!(target instanceof Element)) return false;
  if (target.closest(KEEP)) return true;
  for (let at: Element | null = target; at && at !== stop; at = at.parentElement) {
    if (typeof window.getComputedStyle !== 'function') break;
    const flow = window.getComputedStyle(at).overflowX;
    if ((flow === 'auto' || flow === 'scroll') && at.scrollWidth > at.clientWidth + 1) return true;
  }
  return false;
}

export function swipeStep(dx: number, dy: number): -1 | 0 | 1 {
  if (Math.abs(dx) < SWIPE_MIN || Math.abs(dx) < Math.abs(dy) * 2) return 0;
  return dx < 0 ? 1 : -1;
}

export function Badges<T extends string>({ items, value, onChange, label, lead, trail, still, children }: {
  items: readonly BadgeItem<T>[];
  value: T;
  onChange: (key: T) => void;
  label?: string;
  lead?: ReactNode;
  trail?: ReactNode;
  still?: boolean;
  children: ReactNode;
}) {
  const start = useRef<{ x: number; y: number } | null>(null);
  const on = useRef<HTMLButtonElement>(null);
  useEffect(() => { if (!still) on.current?.scrollIntoView?.({ block: 'nearest', inline: 'nearest' }); }, [value, still]);
  const at = items.findIndex(item => item.key === value);

  const down = (event: TouchEvent<HTMLDivElement>) => {
    const touch = event.touches[0];
    start.current = event.touches.length === 1 && touch && !swipeBlocked(event.target, event.currentTarget)
      ? { x: touch.clientX, y: touch.clientY } : null;
  };
  const up = (event: TouchEvent<HTMLDivElement>) => {
    const from = start.current;
    start.current = null;
    const touch = event.changedTouches[0];
    if (!from || !touch) return;
    const step = swipeStep(touch.clientX - from.x, touch.clientY - from.y);
    const next = items[at + step];
    if (step !== 0 && next) onChange(next.key);
  };

  return (
    <div className="badges">
      <div className="badges__row" role="tablist" aria-label={label}>
        {items.map(item => (
          <button
            key={item.key}
            ref={item.key === value ? on : undefined}
            type="button"
            role="tab"
            className={`badge${item.key === value ? ' badge--on' : ''}`}
            aria-selected={item.key === value}
            onClick={() => onChange(item.key)}
          >
            <span>{item.label}</span>
            {item.count ? <span className="badge__n">{item.count}</span> : null}
          </button>
        ))}
        {trail}
      </div>
      {lead}
      <div className="badges__body" role="tabpanel" onTouchStart={down} onTouchEnd={up} onTouchCancel={() => { start.current = null; }}>
        {children}
      </div>
    </div>
  );
}
