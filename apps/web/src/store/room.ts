import { create } from 'zustand';
import { tableSocket } from '../api/socket.ts';
import { currentToken, onTokenChange, getLogPage } from '../api/client.ts';
import type { RoomState, Sheet, LogEntry, TableRules } from '@vtt/schema';
import { api } from '@vtt/schema';
import { t } from '../i18n/index.ts';
import { ownRules } from '../engine/rules.ts';

export interface Play { id: string; fx: string; own?: string; from: string | null; to: string[]; at: number }

export interface RoomStore {
  room: RoomState | null;
  plays: Play[];
  endPlay: (id: string) => void;
  log: LogEntry[];
  logMore: boolean;
  olderBusy: boolean;
  olderError: string | null;
  olderLog: (roomId: string) => Promise<void>;
  error: string | null;
  offline: boolean;
  aheadRules: TableRules | null;

  mySheetId: string | null;

  expected: { name: string; of?: string; known: string[] } | null;
  filling: string | null;
  expectSheet: (name: string, of?: string) => void;
  doneFilling: () => void;
  editingId: string | null;
  editSheet: (sheetId: string | null) => void;

  sentAt: number | null;
  markSent: (at: number | null) => void;

  closedAsk: string | null;
  closeAsk: (pendingId: string | null) => void;

  secret: boolean | null;
  setSecret: (secret: boolean) => void;

  join: (roomId: string) => void;
  leave: () => void;
  pickSheet: (sheetId: string | null) => void;
  setError: (message: string | null) => void;
}

const EXPECT_MS = 8000;
let expectTimer: ReturnType<typeof setTimeout> | null = null;

function stopTimer(): void {
  if (expectTimer) clearTimeout(expectTimer);
  expectTimer = null;
}

const LAST_ROOM = 'vtt.room';
const LAST_TABLE = 'vtt.lastTable';
const openedAt = typeof window !== 'undefined' ? window.location.pathname : '/';

export function lastTable(): string | null {
  try { return localStorage.getItem(LAST_TABLE); } catch { return null; }
}

const SAVED = 'vtt.solo.';

export function saveSolo(room: RoomState, log: LogEntry[]): void {
  if (!room.solo) return;
  try { localStorage.setItem(SAVED + room.id, JSON.stringify({ ...room, log })); } catch { return; }
}

export function savedSolo(roomId: string): RoomState | null {
  try {
    const raw = localStorage.getItem(SAVED + roomId);
    const found = raw ? JSON.parse(raw) as RoomState : null;
    return found && found.solo ? found : null;
  } catch { return null; }
}

function forgetSolo(roomId: string): void {
  try { localStorage.removeItem(SAVED + roomId); } catch { return; }
}

const noNavigator = (): boolean => typeof navigator !== 'undefined' && navigator.onLine === false;

let linkUp = true;

function refreshLink(): void {
  const offline = !linkUp || noNavigator();
  const state = useRoom.getState();
  if (state.offline === offline) return;
  useRoom.setState({ offline });
  if (offline && !state.room) {
    const last = localStorage.getItem(LAST_ROOM);
    const saved = last ? savedSolo(last) : null;
    if (saved) useRoom.setState({ room: saved, log: saved.log ?? [] });
  }
}

export function prependLog(known: LogEntry[], older: LogEntry[]): LogEntry[] {
  const have = new Set(known.map(entry => entry.id));
  const fresh: LogEntry[] = [];
  for (const entry of older) {
    if (have.has(entry.id)) continue;
    have.add(entry.id);
    fresh.push(entry);
  }
  return [...fresh, ...known];
}

export function earliestSeq(log: LogEntry[]): number | null {
  let least: number | null = null;
  for (const entry of log) if (entry.seq !== undefined && (least === null || entry.seq < least)) least = entry.seq;
  return least;
}

const PLAYED_MOST = 200;
const played: string[] = [];

export function forgetPlayed(): void { played.length = 0; }

export const useRoom = create<RoomStore>((set, get) => ({
  room: null,
  plays: [],
  endPlay: id => set(current => (current.plays.some(one => one.id === id) ? { plays: current.plays.filter(one => one.id !== id) } : current)),
  log: [],
  logMore: false,
  olderBusy: false,
  olderError: null,
  olderLog: async roomId => {
    const before = earliestSeq(get().log);
    if (before === null || get().olderBusy) return;
    set({ olderBusy: true, olderError: null });
    try {
      const page = await getLogPage(roomId, before);
      if (get().room?.id !== roomId) { set({ olderBusy: false }); return; }
      set(current => ({ log: prependLog(current.log, page.log), logMore: page.more, olderBusy: false }));
    } catch (err) {
      set({ olderBusy: false, olderError: (err as Error).message });
    }
  },
  error: null,
  offline: false,
  aheadRules: null,
  mySheetId: null,
  expected: null,
  filling: null,
  expectSheet: (name, of) => {
    if (expectTimer) clearTimeout(expectTimer);
    expectTimer = setTimeout(() => { expectTimer = null; useRoom.setState({ expected: null }); }, EXPECT_MS);
    set({ expected: { name, ...(of ? { of } : {}), known: (get().room?.sheets ?? []).map(sheet => sheet.id) } });
  },
  doneFilling: () => set({ filling: null }),
  editingId: null,
  editSheet: sheetId => set(sheetId ? { editingId: sheetId } : { editingId: null, filling: null }),
  sentAt: null,
  markSent: at => set({ sentAt: at }),
  closedAsk: null,
  closeAsk: closedAsk => set({ closedAsk }),
  secret: null,
  setSecret: secret => set({ secret }),

  join: roomId => {
    localStorage.setItem(LAST_ROOM, roomId);
    tableSocket.connect();
    tableSocket.join(roomId, currentToken() ?? '');
  },

  leave: () => {
    localStorage.removeItem(LAST_ROOM);
    tableSocket.close();
    stopTimer();
    forgetPlayed();
    set({ room: null, plays: [], log: [], logMore: false, olderBusy: false, olderError: null, mySheetId: null, sentAt: null, closedAsk: null, secret: null, aheadRules: null, expected: null, filling: null, editingId: null });
  },

  pickSheet: sheetId => set({ mySheetId: sheetId }),
  setError: message => set({ error: message }),
}));

onTokenChange(() => {
  tableSocket.close();
  stopTimer();
  localStorage.removeItem(LAST_ROOM);
  localStorage.removeItem(LAST_TABLE);
  useRoom.setState({ expected: null, room: null, log: [], mySheetId: null, secret: null, aheadRules: null, error: null });
});

export function opensSession(prev: LogEntry | undefined, entry: LogEntry): LogEntry {
  if (entry.opens) return entry;
  if (!prev) return { ...entry, opens: true };
  const gap = Date.parse(entry.at) - Date.parse(prev.at);
  return gap >= api.SESSION_GAP_HOURS * 3600000 ? { ...entry, opens: true } : entry;
}

export function mergeLog(known: LogEntry[], fresh: LogEntry[]): LogEntry[] {
  const at = new Map(known.map((entry, index) => [entry.id, index]));
  const next = [...known];
  for (const entry of fresh) {
    const index = at.get(entry.id);
    if (index === undefined) { at.set(entry.id, next.length); next.push(opensSession(next.at(-1), entry)); }
    else next[index] = next[index]!.opens && !entry.opens ? { ...entry, opens: true } : entry;
  }
  return next;
}

let listening = false;

export function listenToRoom(): void {
  if (listening) return;
  listening = true;

  tableSocket.on(message => {
    const state = useRoom.getState();

    if (message.type === 'room:state') {
      const wanted = state.expected;
      const made = wanted ? message.state.sheets.find(sheet => !wanted.known.includes(sheet.id) && sheet.name === wanted.name && (sheet.of ?? undefined) === wanted.of) : undefined;
      if (made) stopTimer();
      if (!message.state.solo) localStorage.setItem(LAST_TABLE, message.state.id);
      useRoom.setState({
        ...(made ? { mySheetId: made.id, filling: made.id, expected: null } : {}),
        room: message.state,
        log: message.state.log,
        logMore: message.state.logMore === true,
        olderBusy: false,
        olderError: null,
        error: null,

        ...(made ? {} : { mySheetId: state.mySheetId ?? (message.state.sheets.length === 1
          ? message.state.sheets[0]!.id : null) }),
      });
      saveSolo(message.state, message.state.log);
    }

    if (message.type === 'room:delta') {
      useRoom.setState(current => {
        if (!current.room) return current;

        const known = new Set(current.room.sheets.map(sheet => sheet.id));
        const gone = new Set(message.delta.gone ?? []);
        const sheets = current.room.sheets
          .filter(sheet => !gone.has(sheet.id))
          .map(sheet => message.delta.sheets.find((next: Sheet) => next.id === sheet.id) ?? sheet);
        let mine: string | null = null;
        for (const fresh of message.delta.sheets) {
          if (known.has(fresh.id)) continue;
          sheets.push(fresh);
          const wanted = current.expected;
          if (!mine && wanted && !wanted.known.includes(fresh.id) && fresh.name === wanted.name && (fresh.of ?? undefined) === wanted.of) mine = fresh.id;
        }
        if (mine) {
          if (expectTimer) clearTimeout(expectTimer);
          expectTimer = null;
          return {
            mySheetId: mine, filling: mine, expected: null,
            room: {
              ...current.room, sheets,
              ...(message.delta.clock ? { clock: message.delta.clock } : {}),
              ...(message.delta.pending !== undefined ? { pending: message.delta.pending } : {}),
              ...(message.delta.health ? { health: message.delta.health } : {}),
              ...(message.delta.faces ? { faces: message.delta.faces } : {}),
            },
            log: mergeLog(current.log, message.delta.log),
          };
        }
        return {
          mySheetId: current.mySheetId && gone.has(current.mySheetId) ? null : current.mySheetId,
          room: {
            ...current.room, sheets,
            ...(message.delta.clock ? { clock: message.delta.clock } : {}),
            ...(message.delta.pending !== undefined ? { pending: message.delta.pending } : {}),
            ...(message.delta.health ? { health: message.delta.health } : {}),
            ...(message.delta.faces ? { faces: message.delta.faces } : {}),
          },
          log: mergeLog(current.log, message.delta.log),
        };
      });
    }

    if (message.type === 'room:delta' && message.delta.shows?.length) {
      const at = Date.now();
      const fresh: Play[] = [];
      for (const one of message.delta.shows) {
        const id = one.id;
        if (played.includes(id)) continue;
        played.push(id);
        if (played.length > PLAYED_MOST) played.shift();
        fresh.push({ id, fx: one.fx, ...(one.own ? { own: one.own } : {}), from: one.from, to: one.to, at });
      }
      if (fresh.length) useRoom.setState(current => (current.room ? { plays: [...current.plays, ...fresh] } : current));
    }

    if (message.type === 'room:delta') {
      const after = useRoom.getState();
      if (after.room) saveSolo(after.room, after.log);
    }

    if (message.type === 'room:members') {
      useRoom.setState(current => ({
        room: current.room && { ...current.room, members: message.members },
      }));
    }

    if (message.type === 'room:rules') {
      useRoom.setState(current => ({
        aheadRules: null,
        room: current.room && current.room.id === message.roomId ? { ...current.room, rules: message.rules } : current.room,
        ...(current.room && current.room.id === message.roomId && ownRules(current.room).secret !== message.rules.secret ? { secret: null } : {}),
      }));
    }

    if (message.type === 'room:places') {
      useRoom.setState(current => ({
        room: current.room && current.room.id === message.roomId ? { ...current.room, places: message.places } : current.room,
      }));
    }

    if (message.type === 'room:closed') forgetSolo(message.roomId);

    if (message.type === 'room:closed' && state.room?.id === message.roomId) {
      state.leave();
      useRoom.setState({ error: t('app:closed') });
    }

    if (message.type === 'error') {
      if (!useRoom.getState().room) localStorage.removeItem(LAST_ROOM);
      stopTimer();
      useRoom.setState({ error: message.message, expected: null, aheadRules: null });
    }
  });

  tableSocket.onLink(up => { linkUp = up; refreshLink(); });
  tableSocket.onRefused(() => { stopTimer(); useRoom.setState({ error: t('app:offline'), expected: null, aheadRules: null }); });
  if (typeof window !== 'undefined') {
    window.addEventListener('online', () => { if (tableSocket.isOpen()) tableSocket.rejoin(); else tableSocket.connect(); refreshLink(); });
    window.addEventListener('offline', refreshLink);
  }
  refreshLink();

  const last = localStorage.getItem(LAST_ROOM);
  if (last && currentToken() && openedAt.startsWith('/play/')) useRoom.getState().join(last);
}

export const useAheadRules = (room: Pick<RoomState, 'rules'>): TableRules => useRoom(state => state.aheadRules) ?? ownRules(room);

export function sendRules(roomId: string, next: TableRules): void {
  useRoom.setState({ aheadRules: next });
  tableSocket.setRules(roomId, next);
}
