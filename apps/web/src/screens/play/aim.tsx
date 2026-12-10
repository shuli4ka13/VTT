import { createContext, useCallback, useContext, useState } from 'react';
import type { ReactNode } from 'react';
import type { LogEntry } from '@vtt/schema';
import { useRoom } from '../../store/room.ts';
import type { LastsPick } from './states-kit.ts';

export type NewSide = 'foe' | 'npc' | 'pc' | 'reserve';

export interface Sent { from: string; seq: number; at: number }

interface Held {
  roomId: string;
  from: string | null;
  to: string[];
  moving: boolean;
  freed: boolean;
  pinned: string;
  mine: string[];
  theirs: string[];
  action: string | null;
  more: boolean;
  sent: Sent | null;
  result: LogEntry | null;
  seen: { turn: string | null } | null;
  states: StatesAt | null;
  newSide: NewSide;
}

export interface StatesAt { sheet: string; expanded: boolean; lasts: LastsPick; rounds: string }

export interface Aim {
  from: string | null;
  freed: boolean;
  to: string[];
  moving: boolean;
  pinned: string;
  mine: string[];
  theirs: string[];
  action: string | null;
  more: boolean;
  sent: Sent | null;
  result: LogEntry | null;
  seen: { turn: string | null } | null;
  states: StatesAt | null;
  newSide: NewSide;
  setNewSide: (side: NewSide) => void;
  setStates: (sheet: string | null, expanded?: boolean) => void;
  setLasts: (lasts: LastsPick, rounds: string) => void;
  setFrom: (id: string | null) => void;
  setTo: (next: string[] | ((was: string[]) => string[])) => void;
  setMoving: (on: boolean) => void;
  setPinned: (key: string) => void;
  setMine: (words: string[]) => void;
  setTheirs: (words: string[]) => void;
  setAction: (id: string | null) => void;
  setMore: (on: boolean) => void;
  setSent: (sent: Sent | null) => void;
  setResult: (entry: LogEntry | null) => void;
  clear: () => void;
  follow: (next: string | null, changed: boolean, turn: string | null) => void;
  release: (turn: string | null) => void;
  markTurn: (turn: string | null) => void;
}

const fresh = (roomId: string): Held => ({
  roomId, from: null, to: [], moving: false, freed: false, pinned: '', mine: [], theirs: [],
  action: null, more: false, sent: null, result: null, seen: null, states: null, newSide: 'reserve',
});

export function useAimState(roomId: string): Aim {
  const [held, setHeld] = useState<Held>(() => fresh(roomId));
  const now = held.roomId === roomId ? held : fresh(roomId);
  const patch = useCallback((change: (was: Held) => Partial<Held>) => {
    setHeld(was => {
      const base = was.roomId === roomId ? was : fresh(roomId);
      return { ...base, ...change(base) };
    });
  }, [roomId]);
  const dropped = { action: null, more: false };
  return {
    from: now.from,
    to: now.to,
    moving: now.moving,
    freed: now.freed,
    pinned: now.pinned,
    mine: now.mine,
    theirs: now.theirs,
    action: now.action,
    more: now.more,
    sent: now.sent,
    result: now.result,
    seen: now.seen,
    states: now.states,
    newSide: now.newSide,
    setNewSide: newSide => patch(() => ({ newSide })),
    setStates: (sheet, expanded = false) => patch(() => ({ states: sheet ? { sheet, expanded, lasts: 'rules', rounds: '1' } : null })),
    setLasts: (lasts, rounds) => patch(was => ({ states: was.states ? { ...was.states, lasts, rounds } : null })),
    setFrom: id => patch(() => ({ from: id, freed: id === null, mine: [], theirs: [], ...dropped })),
    setTo: next => patch(was => ({ to: typeof next === 'function' ? next(was.to) : next, mine: [], theirs: [] })),
    setMoving: moving => patch(() => ({ moving })),
    setPinned: pinned => patch(() => ({ pinned })),
    setMine: mine => patch(() => ({ mine })),
    setTheirs: theirs => patch(() => ({ theirs })),
    setAction: action => patch(() => ({ action })),
    setMore: more => patch(() => ({ more })),
    setSent: sent => patch(() => ({ sent })),
    setResult: result => patch(() => ({ result })),
    clear: () => patch(() => ({ from: null, to: [], moving: false, freed: false, mine: [], theirs: [], ...dropped })),
    follow: (next, changed, turn) => patch(was => ({
      from: null, freed: false, moving: false, seen: { turn },
      to: next ? was.to.filter(id => id !== next) : was.to,
      ...(changed ? { mine: [], theirs: [], ...dropped } : {}),
    })),
    release: turn => patch(() => ({ freed: false, seen: { turn } })),
    markTurn: turn => patch(() => ({ seen: { turn } })),
  };
}

const AimContext = createContext<Aim | null>(null);

export function AimProvider({ children }: { children: ReactNode }) {
  const roomId = useRoom(s => s.room?.id ?? '');
  const aim = useAimState(roomId);
  return <AimContext.Provider value={aim}>{children}</AimContext.Provider>;
}

export function useAim(roomId: string): Aim {
  const own = useAimState(roomId);
  const shared = useContext(AimContext);
  return shared ?? own;
}
