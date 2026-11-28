import { create } from 'zustand';
import { tableSocket } from '../api/socket.ts';
import { currentToken, onTokenChange } from '../api/client.ts';
import type { RoomState, Sheet, LogEntry } from '@vtt/schema';
import { t } from '../i18n/index.ts';

export interface RoomStore {
  room: RoomState | null;
  log: LogEntry[];
  error: string | null;
  offline: boolean;

  mySheetId: string | null;

  expected: { name: string; of?: string } | null;
  filling: string | null;
  expectSheet: (name: string, of?: string) => void;
  doneFilling: () => void;
  editingId: string | null;
  editSheet: (sheetId: string | null) => void;

  sentAt: number | null;
  markSent: (at: number | null) => void;

  secret: boolean;
  setSecret: (secret: boolean) => void;

  join: (roomId: string) => void;
  leave: () => void;
  pickSheet: (sheetId: string | null) => void;
  setError: (message: string | null) => void;
}

const LAST_ROOM = 'vtt.room';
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

export const useRoom = create<RoomStore>(set => ({
  room: null,
  log: [],
  error: null,
  offline: false,
  mySheetId: null,
  expected: null,
  filling: null,
  expectSheet: (name, of) => set({ expected: { name, ...(of ? { of } : {}) } }),
  doneFilling: () => set({ filling: null }),
  editingId: null,
  editSheet: sheetId => set(sheetId ? { editingId: sheetId } : { editingId: null, filling: null }),
  sentAt: null,
  markSent: at => set({ sentAt: at }),
  secret: false,
  setSecret: secret => set({ secret }),

  join: roomId => {
    localStorage.setItem(LAST_ROOM, roomId);
    tableSocket.connect();
    tableSocket.join(roomId, currentToken() ?? '');
  },

  leave: () => {
    localStorage.removeItem(LAST_ROOM);
    tableSocket.close();
    set({ room: null, log: [], mySheetId: null, sentAt: null, secret: false, expected: null, filling: null, editingId: null });
  },

  pickSheet: sheetId => set({ mySheetId: sheetId }),
  setError: message => set({ error: message }),
}));

onTokenChange(() => {
  tableSocket.close();
  localStorage.removeItem(LAST_ROOM);
  useRoom.setState({ room: null, log: [], mySheetId: null, secret: false, error: null });
});

export function mergeLog(known: LogEntry[], fresh: LogEntry[]): LogEntry[] {
  const at = new Map(known.map((entry, index) => [entry.id, index]));
  const next = [...known];
  for (const entry of fresh) {
    const index = at.get(entry.id);
    if (index === undefined) { at.set(entry.id, next.length); next.push(entry); }
    else next[index] = entry;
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
      useRoom.setState({
        room: message.state,
        log: message.state.log,
        error: null,

        mySheetId: state.mySheetId ?? (message.state.sheets.length === 1
          ? message.state.sheets[0]!.id : null),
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
          if (!mine && wanted && fresh.name === wanted.name && (fresh.of ?? undefined) === wanted.of) mine = fresh.id;
        }
        if (mine) {
          return {
            mySheetId: mine, filling: mine, expected: null,
            room: {
              ...current.room, sheets,
              ...(message.delta.clock ? { clock: message.delta.clock } : {}),
              ...(message.delta.pending !== undefined ? { pending: message.delta.pending } : {}),
              ...(message.delta.health ? { health: message.delta.health } : {}),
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
          },
          log: mergeLog(current.log, message.delta.log),
        };
      });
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
        room: current.room && current.room.id === message.roomId ? { ...current.room, rules: message.rules } : current.room,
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
      useRoom.setState({ error: message.message });
    }
  });

  tableSocket.onLink(up => { linkUp = up; refreshLink(); });
  tableSocket.onRefused(() => useRoom.setState({ error: t('app:offline') }));
  if (typeof window !== 'undefined') {
    window.addEventListener('online', () => { if (tableSocket.isOpen()) tableSocket.rejoin(); else tableSocket.connect(); refreshLink(); });
    window.addEventListener('offline', refreshLink);
  }
  refreshLink();

  const last = localStorage.getItem(LAST_ROOM);
  if (last && currentToken()) useRoom.getState().join(last);
}
