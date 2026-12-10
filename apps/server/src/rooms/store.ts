import type { DatabaseSync } from 'node:sqlite';
import type { Sheet, ClockState, LogEntry, LogCard, Places, TableRules, SceneState, Backdrop, RoomModule } from '@vtt/schema';
import type { Member } from '@vtt/engine';
import { api } from '@vtt/schema';

export interface RoomRow { id: string; title: string; worldId: string; system: string; compendium: string; solo: boolean; systemN: number | null; systemId: string | null }

export interface Commit {
  roomId: string;
  sheets?: Sheet[];
  gone?: string[];
  clock?: ClockState;
  pending?: { id: string; data: string } | null;
  log?: { id: string; at: string; text: string; lines?: string | null; card?: string | null; hidden: boolean; from?: string | null; to?: string | null }[];
  journal?: { at: string; userId: string; op: string; input: string; dice: string; result: string };
  member?: { userId: string; sheetId: string | null };
  items?: { userId: string; on: boolean };
  ruleset?: { system: string; compendium: string; n: number; was: string; systemId: string };
}

const lastOpens = (rows: LogEntry[]): number => {
  for (let at = rows.length - 1; at >= 0; at -= 1) if (rows[at]!.opens) return at;
  return -1;
};

export const openTable = (): boolean => process.env.VTT_OPEN_TABLE === '1';

export class RoomStore {
  constructor(private readonly raw: DatabaseSync) {}

  room(roomId: string): RoomRow | null {
    const row = this.raw.prepare('SELECT id, title, world_id AS worldId, system, compendium, kind, system_n AS systemN, system_id AS systemId FROM rooms WHERE id = ?').get(roomId) as (Omit<RoomRow, 'solo'> & { kind: string | null }) | undefined;
    if (!row) return null;
    const { kind, ...room } = row;
    return { ...room, solo: kind === 'solo' };
  }

  sheets(roomId: string): Sheet[] {
    return (this.raw.prepare('SELECT data FROM room_sheets WHERE room_id = ? ORDER BY rowid').all(roomId) as { data: string }[])
      .map(row => JSON.parse(row.data) as Sheet);
  }

  eras(roomId: string): { until: number; system: string }[] {
    return this.raw.prepare('SELECT until, system FROM room_eras WHERE room_id = ? ORDER BY until').all(roomId) as { until: number; system: string }[];
  }

  clock(roomId: string): ClockState | null {
    const row = this.raw.prepare('SELECT data FROM room_clocks WHERE room_id = ?').get(roomId) as { data: string } | undefined;
    return row ? JSON.parse(row.data) as ClockState : null;
  }

  places(roomId: string): Places {
    const row = this.raw.prepare('SELECT data FROM room_places WHERE room_id = ?').get(roomId) as { data: string } | undefined;
    return row ? JSON.parse(row.data) as Places : {};
  }

  savePlaces(roomId: string, places: Places): void {
    this.raw.prepare('DELETE FROM room_places WHERE room_id = ?').run(roomId);
    if (Object.keys(places).length) this.raw.prepare('INSERT INTO room_places (room_id, data) VALUES (?, ?)').run(roomId, JSON.stringify(places));
  }

  rules(roomId: string): TableRules {
    const row = this.raw.prepare('SELECT data FROM room_rules WHERE room_id = ?').get(roomId) as { data: string } | undefined;
    return row ? JSON.parse(row.data) as TableRules : {};
  }

  scene(roomId: string): SceneState | null {
    const row = this.raw.prepare('SELECT data FROM room_scene WHERE room_id = ?').get(roomId) as { data: string } | undefined;
    return row ? JSON.parse(row.data) as SceneState : null;
  }

  saveScene(roomId: string, scene: SceneState | null): void {
    this.raw.prepare('DELETE FROM room_scene WHERE room_id = ?').run(roomId);
    if (scene) this.raw.prepare('INSERT INTO room_scene (room_id, data) VALUES (?, ?)').run(roomId, JSON.stringify(scene));
  }

  backdrop(roomId: string): Backdrop | null {
    const row = this.raw.prepare('SELECT data FROM room_backdrop WHERE room_id = ?').get(roomId) as { data: string } | undefined;
    return row ? JSON.parse(row.data) as Backdrop : null;
  }

  modules(roomId: string): RoomModule[] {
    return (this.raw.prepare('SELECT user_id AS userId, module_id AS id, version, vals FROM module_uses WHERE room_id = ? ORDER BY user_id, module_id').all(roomId) as { userId: string; id: string; version: string; vals: string | null }[])
      .map(row => ({
        id: row.id, version: row.version, level: row.userId ? 'personal' as const : 'room' as const,
        ...(row.userId ? { by: row.userId } : {}),
        ...(row.vals ? { values: JSON.parse(row.vals) as Record<string, string | number | boolean> } : {}),
      }));
  }

  saveModule(roomId: string, userId: string, moduleId: string, version: string, values: Record<string, string | number | boolean>): void {
    this.raw.prepare('INSERT OR REPLACE INTO module_uses (room_id, user_id, module_id, version, vals) VALUES (?, ?, ?, ?, ?)')
      .run(roomId, userId, moduleId, version, Object.keys(values).length ? JSON.stringify(values) : null);
  }

  dropModule(roomId: string, userId: string, moduleId: string): void {
    this.raw.prepare('DELETE FROM module_uses WHERE room_id = ? AND user_id = ? AND module_id = ?').run(roomId, userId, moduleId);
  }

  saveBackdrop(roomId: string, backdrop: Backdrop): void {
    this.raw.prepare('DELETE FROM room_backdrop WHERE room_id = ?').run(roomId);
    if (backdrop.list.length) this.raw.prepare('INSERT INTO room_backdrop (room_id, data) VALUES (?, ?)').run(roomId, JSON.stringify(backdrop));
  }

  saveRules(roomId: string, rules: TableRules): void {
    this.raw.prepare('DELETE FROM room_rules WHERE room_id = ?').run(roomId);
    if (Object.keys(rules).length) this.raw.prepare('INSERT INTO room_rules (room_id, data) VALUES (?, ?)').run(roomId, JSON.stringify(rules));
  }

  pending<T>(roomId: string): (T & { id: string }) | null {
    const row = this.raw.prepare('SELECT id, data FROM room_pending WHERE room_id = ?').get(roomId) as { id: string; data: string } | undefined;
    return row ? { ...(JSON.parse(row.data) as T), id: row.id } : null;
  }

  members(roomId: string): Member[] {
    return (this.raw.prepare('SELECT user_id AS userId, role, sheet_id AS sheetId, items FROM members WHERE room_id = ?').all(roomId) as { userId: string; role: string; sheetId: string | null; items: number }[])
      .map(row => ({ userId: row.userId, role: row.role === 'gm' || (openTable() && !this.room(roomId)?.solo) ? 'gm' : 'player', sheetId: row.sheetId ?? null, ...(row.items ? { editsItems: true } : {}) }));
  }

  private rows(roomId: string, limit?: number, before?: number): LogEntry[] {
    const gap = Math.round(api.SESSION_GAP_HOURS * 3600000);
    const fields = 'id, at, text, lines, card, hidden, seq, from_id AS fromId, to_id AS toId, opens';
    const marked = `SELECT *, CASE WHEN LAG(at) OVER (ORDER BY seq) IS NULL OR ROUND((julianday(at) - julianday(LAG(at) OVER (ORDER BY seq))) * 86400000) >= ${gap} THEN 1 ELSE 0 END AS opens FROM log_entries WHERE room_id = ?`;
    const rows = (limit === undefined
      ? this.raw.prepare(`SELECT ${fields} FROM (${marked}) ORDER BY seq`).all(roomId)
      : before === undefined
        ? this.raw.prepare(`SELECT ${fields} FROM (${marked}) ORDER BY seq DESC LIMIT ?`).all(roomId, limit).reverse()
        : this.raw.prepare(`SELECT ${fields} FROM (${marked}) WHERE seq < ? ORDER BY seq DESC LIMIT ?`).all(roomId, before, limit).reverse()
    ) as { id: string; at: string; text: string; lines: string | null; card: string | null; hidden: number; seq: number; fromId: string | null; toId: string | null; opens: number }[];
    return rows.map(row => ({
      id: row.id, at: row.at, text: row.text, ...(row.lines ? { lines: JSON.parse(row.lines) as string[] } : {}), ...(row.card ? { card: JSON.parse(row.card) as LogCard } : {}), ...(row.hidden ? { hidden: true } : {}), seq: row.seq,
      ...(row.fromId ? { from: row.fromId } : {}), ...(row.toId ? { to: row.toId } : {}),
      ...(row.opens ? { opens: true as const } : {}),
    }));
  }

  log(roomId: string, limit?: number, before?: number): LogEntry[] {
    return this.rows(roomId, limit, before);
  }

  logTail(roomId: string, cap: number, floor: number): LogEntry[] {
    const rows = this.rows(roomId, cap);
    const opened = lastOpens(rows);
    const start = Math.min(Math.max(opened, 0), Math.max(0, rows.length - floor));
    return rows.slice(start);
  }

  logPage(roomId: string, before: number, cap: number): LogEntry[] {
    const rows = this.rows(roomId, cap, before);
    return rows.slice(Math.max(lastOpens(rows), 0));
  }

  logBefore(roomId: string, seq: number): boolean {
    return Boolean(this.raw.prepare('SELECT 1 FROM log_entries WHERE room_id = ? AND seq < ? LIMIT 1').get(roomId, seq));
  }

  close(roomId: string): void {
    this.raw.exec('BEGIN');
    try {
      for (const table of ['room_sheets', 'room_clocks', 'room_places', 'room_rules', 'room_scene', 'room_backdrop', 'room_pending', 'room_journal', 'room_eras', 'members', 'log_entries', 'module_uses']) {
        this.raw.prepare(`DELETE FROM ${table} WHERE room_id = ?`).run(roomId);
      }
      this.raw.prepare('DELETE FROM rooms WHERE id = ?').run(roomId);
      this.raw.exec('COMMIT');
    } catch (err) {
      this.raw.exec('ROLLBACK');
      throw err;
    }
  }

  commit(change: Commit): void {
    const { roomId } = change;
    this.raw.exec('BEGIN');
    try {
      for (const sheet of change.sheets ?? []) {
        const known = this.raw.prepare('SELECT 1 FROM room_sheets WHERE room_id = ? AND sheet_id = ?').get(roomId, sheet.id);
        if (known) this.raw.prepare('UPDATE room_sheets SET data = ? WHERE room_id = ? AND sheet_id = ?').run(JSON.stringify(sheet), roomId, sheet.id);
        else this.raw.prepare('INSERT INTO room_sheets (room_id, sheet_id, data) VALUES (?, ?, ?)').run(roomId, sheet.id, JSON.stringify(sheet));
      }
      for (const id of change.gone ?? []) {
        this.raw.prepare('DELETE FROM room_sheets WHERE room_id = ? AND sheet_id = ?').run(roomId, id);
        this.raw.prepare('UPDATE members SET sheet_id = NULL WHERE room_id = ? AND sheet_id = ?').run(roomId, id);
      }
      if (change.gone?.length) {
        const scene = this.scene(roomId);
        if (scene) this.saveScene(roomId, { ...scene, cast: scene.cast.filter(entry => !change.gone!.includes(entry.sheet)) });
        const places = this.places(roomId);
        const kept = Object.fromEntries(Object.entries(places).filter(([id]) => !change.gone!.includes(id)));
        if (Object.keys(kept).length !== Object.keys(places).length) this.savePlaces(roomId, kept);
      }
      if (change.clock) {
        this.raw.prepare('DELETE FROM room_clocks WHERE room_id = ?').run(roomId);
        this.raw.prepare('INSERT INTO room_clocks (room_id, data) VALUES (?, ?)').run(roomId, JSON.stringify(change.clock));
      }
      if (change.pending !== undefined) {
        this.raw.prepare('DELETE FROM room_pending WHERE room_id = ?').run(roomId);
        if (change.pending) this.raw.prepare('INSERT INTO room_pending (id, room_id, data) VALUES (?, ?, ?)').run(change.pending.id, roomId, change.pending.data);
      }
      if (change.log?.length) {
        const { count } = this.raw.prepare('SELECT COUNT(*) AS count FROM log_entries WHERE room_id = ?').get(roomId) as { count: number };
        change.log.forEach((entry, at) => {
          this.raw.prepare('INSERT INTO log_entries (id, room_id, at, text, lines, card, seq, hidden, from_id, to_id) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)')
            .run(entry.id, roomId, entry.at, entry.text, entry.lines ?? null, entry.card ?? null, count + at, entry.hidden ? 1 : 0, entry.from ?? null, entry.to ?? null);
        });
      }
      if (change.member) {
        this.raw.prepare('UPDATE members SET sheet_id = ? WHERE room_id = ? AND user_id = ?').run(change.member.sheetId, roomId, change.member.userId);
      }
      if (change.items) {
        this.raw.prepare('UPDATE members SET items = ? WHERE room_id = ? AND user_id = ?').run(change.items.on ? 1 : 0, roomId, change.items.userId);
      }
      if (change.journal) {
        const last = this.raw.prepare('SELECT MAX(seq) AS seq FROM room_journal WHERE room_id = ?').get(roomId) as { seq: number | null };
        const j = change.journal;
        this.raw.prepare('INSERT INTO room_journal (room_id, seq, at, user_id, op, input, dice, result) VALUES (?, ?, ?, ?, ?, ?, ?, ?)')
          .run(roomId, (last.seq ?? -1) + 1, j.at, j.userId, j.op, j.input, j.dice, j.result);
      }
      if (change.ruleset) {
        const last = this.raw.prepare('SELECT MAX(seq) AS seq FROM room_journal WHERE room_id = ?').get(roomId) as { seq: number | null };
        this.raw.prepare('INSERT OR REPLACE INTO room_eras (room_id, until, system) VALUES (?, ?, ?)').run(roomId, last.seq ?? 0, change.ruleset.was);
        this.raw.prepare('UPDATE rooms SET system = ?, compendium = ?, system_n = ?, system_id = ? WHERE id = ?').run(change.ruleset.system, change.ruleset.compendium, change.ruleset.n, change.ruleset.systemId, roomId);
      }
      this.raw.exec('COMMIT');
    } catch (err) {
      this.raw.exec('ROLLBACK');
      throw err;
    }
  }
}
