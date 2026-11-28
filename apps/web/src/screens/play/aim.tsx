import { createContext, useCallback, useContext, useState } from 'react';
import type { ReactNode } from 'react';
import { useRoom } from '../../store/room.ts';

interface Held {
  roomId: string;
  from: string | null;
  to: string[];
  moving: boolean;
  pinned: string;
  mine: string[];
  theirs: string[];
}

export interface Aim {
  from: string | null;
  to: string[];
  moving: boolean;
  pinned: string;
  mine: string[];
  theirs: string[];
  setFrom: (id: string | null) => void;
  setTo: (next: string[] | ((was: string[]) => string[])) => void;
  setMoving: (on: boolean) => void;
  setPinned: (key: string) => void;
  setMine: (words: string[]) => void;
  setTheirs: (words: string[]) => void;
  clear: () => void;
}

const fresh = (roomId: string): Held => ({ roomId, from: null, to: [], moving: false, pinned: '', mine: [], theirs: [] });

export function useAimState(roomId: string): Aim {
  const [held, setHeld] = useState<Held>(() => fresh(roomId));
  const now = held.roomId === roomId ? held : fresh(roomId);
  const patch = useCallback((change: (was: Held) => Partial<Held>) => {
    setHeld(was => {
      const base = was.roomId === roomId ? was : fresh(roomId);
      return { ...base, ...change(base) };
    });
  }, [roomId]);
  return {
    from: now.from,
    to: now.to,
    moving: now.moving,
    pinned: now.pinned,
    mine: now.mine,
    theirs: now.theirs,
    setFrom: id => patch(() => ({ from: id, mine: [], theirs: [] })),
    setTo: next => patch(was => ({ to: typeof next === 'function' ? next(was.to) : next, mine: [], theirs: [] })),
    setMoving: moving => patch(() => ({ moving })),
    setPinned: pinned => patch(() => ({ pinned })),
    setMine: mine => patch(() => ({ mine })),
    setTheirs: theirs => patch(() => ({ theirs })),
    clear: () => patch(() => ({ from: null, to: [], moving: false, mine: [], theirs: [] })),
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
