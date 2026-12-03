import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import type { ReactNode, TouchEvent } from 'react';
import { createPortal } from 'react-dom';
import { useT } from '../i18n/index.ts';
import './sheet-drawer.css';

export type DrawerSlot = 'prompt' | 'states' | 'make' | 'form' | 'result' | 'sheet';

const ORDER: DrawerSlot[] = ['prompt', 'states', 'make', 'form', 'result', 'sheet'];

interface Queue { wanted: DrawerSlot[]; set: (slot: DrawerSlot, on: boolean) => void }

const QueueContext = createContext<Queue | null>(null);

export function DrawerQueue({ children }: { children: ReactNode }) {
  const [wanted, setWanted] = useState<DrawerSlot[]>([]);
  const set = useCallback((slot: DrawerSlot, on: boolean) => {
    setWanted(was => (on === was.includes(slot) ? was : on ? [...was, slot] : was.filter(one => one !== slot)));
  }, []);
  const queue = useMemo<Queue>(() => ({ wanted, set }), [wanted, set]);
  return <QueueContext.Provider value={queue}>{children}</QueueContext.Provider>;
}

export function frontSlot(wanted: DrawerSlot[]): DrawerSlot | null {
  return ORDER.find(slot => wanted.includes(slot)) ?? null;
}

function useTurn(slot: DrawerSlot, open: boolean): boolean {
  const queue = useContext(QueueContext);
  const set = queue?.set;
  useEffect(() => {
    if (!set) return undefined;
    set(slot, open);
    return () => set(slot, false);
  }, [set, slot, open]);
  if (!queue) return open;
  return open && frontSlot(queue.wanted) === slot;
}

export const SWIPE_DOWN = 60;

export function SheetDrawer({ slot, open, onClose, label, title, tapClose, children }: {
  slot: DrawerSlot;
  open: boolean;
  onClose: () => void;
  label?: string;
  title?: ReactNode;
  tapClose?: boolean;
  children: ReactNode;
}) {
  const t = useT('common');
  const shown = useTurn(slot, open);
  const start = useRef<number | null>(null);
  const body = useRef<HTMLDivElement>(null);
  const grip = useRef(false);
  const path = useRef<HTMLElement[]>([]);
  if (!shown || typeof document === 'undefined') return null;
  const scrolled = () => path.current.some(node => node.scrollTop > 0);
  const down = (event: TouchEvent<HTMLDivElement>) => {
    const target = event.target instanceof Element ? event.target : null;
    const inBody = Boolean(target && body.current?.contains(target));
    grip.current = !inBody;
    const chain: HTMLElement[] = [];
    if (inBody) {
      for (let at: Element | null = target; at; at = at.parentElement) {
        if (at instanceof HTMLElement) chain.push(at);
        if (at === body.current) break;
      }
    }
    path.current = chain;
    start.current = inBody && scrolled() ? null : event.touches[0]?.clientY ?? null;
  };
  const up = (event: TouchEvent<HTMLDivElement>) => {
    const from = start.current;
    start.current = null;
    const touch = event.changedTouches[0];
    if (from !== null && touch && touch.clientY - from >= SWIPE_DOWN && (grip.current || !scrolled())) onClose();
  };
  return createPortal(
    <div className={`sheet-drawer sheet-drawer--${slot}`}>
      <div className="sheet-drawer__scrim" data-testid="drawer-scrim" onClick={onClose} />
      <div className="sheet-drawer__panel" role="dialog" aria-label={label ?? (typeof title === 'string' ? title : undefined)} onTouchStart={down} onTouchEnd={up} onTouchCancel={() => { start.current = null; }}>
        <div className="sheet-drawer__head" data-testid="drawer-grip">
          <div className="sheet-drawer__grip" aria-hidden="true" />
          {title ? <span className="sheet-drawer__title">{title}</span> : null}
          <button type="button" className="sheet-drawer__close" aria-label={t('close')} onClick={onClose}>×</button>
        </div>
        <div ref={body} className="sheet-drawer__body" data-testid="drawer-body" onClick={tapClose ? onClose : undefined}>{children}</div>
      </div>
    </div>,
    document.body,
  );
}
