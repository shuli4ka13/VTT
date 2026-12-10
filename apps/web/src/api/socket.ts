import { api } from '@vtt/schema';
import type { TableRules, ServerMessage, ActIntent, TurnIntent, AnswerIntent, CancelIntent, StoredValue, SheetLook, SceneState, Lasts, Backdrop } from '@vtt/schema';
import { useLocale } from '../store/locale.ts';

type Listener = (message: ServerMessage) => void;

export class TableSocket {
  private socket: WebSocket | null = null;
  private readonly listeners = new Set<Listener>();
  private readonly links = new Set<(up: boolean) => void>();
  private readonly refusals = new Set<() => void>();
  private retry: ReturnType<typeof setTimeout> | null = null;
  private joined: { roomId: string; token: string; lang: string } | null = null;

  connect(): void {
    if (this.socket && this.socket.readyState <= WebSocket.OPEN) return;

    const url = `${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/ws`;
    const socket = new WebSocket(url);
    this.socket = socket;

    socket.addEventListener('open', () => {
      if (this.socket !== socket) return;
      if (this.joined) socket.send(JSON.stringify({ event: 'room:join', data: this.joined }));
      for (const link of this.links) link(true);
    });

    const lost = () => {
      if (this.socket !== socket) return;
      this.socket = null;
      for (const link of this.links) link(false);
      if (this.joined && !this.retry) {
        this.retry = setTimeout(() => { this.retry = null; if (this.joined) this.connect(); }, 3000);
      }
    };
    socket.addEventListener('close', lost);
    socket.addEventListener('error', lost);

    socket.addEventListener('message', event => {
      let payload: unknown;
      try { payload = JSON.parse(String(event.data)); } catch { return; }

      const inner = (payload as { data?: unknown })?.data ?? payload;
      const parsed = api.serverMessage.safeParse(inner);
      if (!parsed.success) return;

      for (const listener of this.listeners) listener(parsed.data);
    });
  }

  on(listener: Listener): () => void {
    this.listeners.add(listener);
    return () => { this.listeners.delete(listener); };
  }

  onLink(listener: (up: boolean) => void): () => void {
    this.links.add(listener);
    return () => { this.links.delete(listener); };
  }

  onRefused(listener: () => void): () => void {
    this.refusals.add(listener);
    return () => { this.refusals.delete(listener); };
  }

  isOpen(): boolean {
    return this.socket?.readyState === WebSocket.OPEN;
  }

  rejoin(): void {
    if (this.joined && this.socket?.readyState === WebSocket.OPEN) this.socket.send(JSON.stringify({ event: 'room:join', data: this.joined }));
    else this.connect();
  }

  join(roomId: string, token: string): void {
    this.joined = { roomId, token, lang: useLocale.getState().lang };
    if (this.socket?.readyState === WebSocket.OPEN) this.socket.send(JSON.stringify({ event: 'room:join', data: this.joined }));
    else this.connect();
  }

  act(intent: ActIntent): void {
    this.send('room:act', { intent });
  }

  turn(intent: TurnIntent): void {
    this.send('room:turn', { intent });
  }

  answer(intent: AnswerIntent): void {
    this.send('room:answer', { intent });
  }

  cancel(intent: CancelIntent): void {
    this.send('room:cancel', { intent });
  }

  setBackdrop(roomId: string, backdrop: Backdrop): void {
    this.send('room:backdrop', { roomId, backdrop });
  }

  setModule(roomId: string, id: string, version: string | null, level: 'room' | 'personal', values?: Record<string, string | number | boolean>): void {
    this.send('room:module', { roomId, id, version, level, ...(values && Object.keys(values).length ? { values } : {}) });
  }

  setRules(roomId: string, rules: TableRules): void {
    this.send('room:rules', { roomId, rules });
  }

  setScene(roomId: string, scene: SceneState | null): void {
    this.send('room:scene', { roomId, scene });
  }

  setValue(roomId: string, sheetId: string, tag: string, value: StoredValue): void {
    this.send('sheet:set', { roomId, sheetId, tag, value });
  }

  shiftValue(roomId: string, sheetId: string, tag: string, by: number): void {
    this.send('sheet:shift', { roomId, sheetId, tag, by });
  }

  claimSheet(roomId: string, sheetId: string | null): void {
    this.send('sheet:claim', { roomId, sheetId });
  }

  allowItems(roomId: string, userId: string, on: boolean): void {
    this.send('member:items', { roomId, userId, on });
  }

  placePiece(roomId: string, sheetId: string, at: { x: number; y: number } | null): void {
    this.send('piece:place', { roomId, sheetId, at });
  }

  rollField(roomId: string, sheetId: string, tag: string, hidden = false, claims: string[] = [], second?: string, versus?: number): void {
    this.send('sheet:roll', { roomId, sheetId, tag, ...(hidden ? { hidden } : {}), ...(claims.length ? { claims } : {}), ...(second ? { second } : {}), ...(versus !== undefined ? { versus } : {}) });
  }

  createSheet(roomId: string, name: string, of?: string, as?: 'foe' | 'npc' | 'pc'): void {
    this.send('sheet:create', { roomId, name, ...(of ? { of } : {}), ...(as ? { as } : {}) });
  }

  dropSheet(roomId: string, sheetId: string): void {
    this.send('sheet:drop', { roomId, sheetId });
  }

  setSheetKind(roomId: string, sheetId: string, of: string | null): void {
    this.send('sheet:of', { roomId, sheetId, of });
  }

  setLooks(roomId: string, sheetId: string, looks: SheetLook[], look?: string): void {
    this.send('sheet:look', { roomId, sheetId, looks, ...(look ? { look } : {}) });
  }

  dropArchived(roomId: string, sheetId: string, tag: string): void {
    this.send('sheet:archive', { roomId, sheetId, tag });
  }

  setSheetGroup(roomId: string, sheetId: string, group: string | null): void {
    this.send('sheet:group', { roomId, sheetId, group });
  }

  setBelonging(
    roomId: string, sheetId: string,
    list: 'has' | 'effects', id: string, on: boolean, off?: boolean,
    item: { inst?: string; add?: boolean; in?: string | null; lasts?: Lasts; pick?: string } = {},
  ): void {
    this.send('sheet:belong', {
      roomId, sheetId, list, id, on, ...(off ? { off } : {}),
      ...(item.inst ? { inst: item.inst } : {}), ...(item.add ? { add: true } : {}), ...(item.in !== undefined ? { in: item.in } : {}),
      ...(item.lasts !== undefined ? { lasts: item.lasts } : {}),
      ...(item.pick ? { pick: item.pick } : {}),
    });
  }

  close(): void {
    const socket = this.socket;
    this.socket = null;
    this.joined = null;
    if (this.retry) { clearTimeout(this.retry); this.retry = null; }
    socket?.close();
  }

  private send(event: string, data: object): void {
    const message = JSON.stringify({ event, data });

    if (this.socket?.readyState === WebSocket.OPEN) this.socket.send(message);
    else {
      for (const refused of this.refusals) refused();
      this.connect();
    }
  }
}

export const tableSocket = new TableSocket();
