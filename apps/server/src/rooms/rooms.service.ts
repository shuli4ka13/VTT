import { seenBy } from './visibility.ts';
import type { Sight } from './visibility.ts';
import { Injectable, Inject, NotFoundException, ForbiddenException, BadRequestException, HttpException } from '@nestjs/common';
import { eq, asc, desc } from 'drizzle-orm';
import { DB, RAW, CLOCK, IDS, DIE } from '../common/tokens.ts';
import type { Db } from '../db/db.ts';
import type { DatabaseSync } from 'node:sqlite';
import { rooms, roomSheets, roomJournal, members, users } from '../db/schema.ts';
import { WorldsService } from '../worlds/worlds.service.ts';
import { ModulesService } from '../modules/modules.service.ts';
import { RoomStore, openTable } from './store.ts';
import { world as W, api as A, module as M } from '@vtt/schema';
import type {
  RoomState, RoomSummary, RoomDelta, JournalEntry, ActIntent, WorldSheets, TurnIntent, AnswerIntent, CancelIntent, ClockState, PendingState,
  Sheet, SheetLook, System, Compendium, StoredValue, LogEntry, LogCard, Place, Places, TableRules, UpgradePlan, SceneState, Lasts, Backdrop, BackdropSeen, RoomModule, ModuleManifest, ModuleSetting, ModuleReset,
} from '@vtt/schema';
import { flattenSystem, withBook, isNobody, perform, authorize, unseenSheet, healthTags, closedOf, sceneProblem, shows, archiveShown, parseItemTag, migrateSheets, diffSystems, lintSystem, errorsOf, describeWhere, calcAll, newPass, serializeSheet, emptyJournal, deskOf, hasDesk, blankDesk, freshSheet, isDesk, DESK_ID, idleClock, EngineError, askOneWords, askDeskTitle, knows, findField, NO_SHEET, mainLang, inSystemTongue, inTongue, QUIET, rulesOf, tidyRules, healthSteps, showsIn } from '@vtt/engine';
import type { Op, Performed, Want, Journal, Question, ActingRules } from '@vtt/engine';
import { say, sayIn, langNow } from '../common/words.ts';

export type Role = 'gm' | 'player';

export const LOG_TAIL = 200;
export const LOG_PAGE = 200;

const namedIn = (input: unknown): string[] => {
  if (!input || typeof input !== 'object') return [];
  const one = input as { sheetId?: unknown; fromId?: unknown; toIds?: unknown; who?: unknown; order?: unknown; cast?: unknown };
  const list = (value: unknown): string[] => (Array.isArray(value) ? value.filter((item): item is string => typeof item === 'string') : []);
  return [
    ...(typeof one.sheetId === 'string' ? [one.sheetId] : []), ...(typeof one.fromId === 'string' ? [one.fromId] : []),
    ...list(one.toIds), ...list(one.who), ...list(one.order),
    ...(Array.isArray(one.cast) ? one.cast.flatMap(entry => (entry && typeof (entry as { sheet?: unknown }).sheet === 'string' && (entry as { hidden?: unknown }).hidden ? [(entry as { sheet: string }).sheet] : [])) : []),
  ];
};

interface PendingRecord {
  id?: string;
  roomId: string;
  op: Op;
  userId: string;
  hidden: boolean;
  clock: ClockState;
  snapshot: Sheet[];
  rules: TableRules;
  journal: Journal;
  question: Question;
  logged: number;
}

type Started = Omit<PendingRecord, 'id' | 'question'>;

type RoomRow = { id: string; system: string; compendium: string; solo?: boolean };

@Injectable()
export class RoomsService {
  private readonly store: RoomStore;
  private readonly listeners = new Set<(delta: RoomDelta) => void>();
  private readonly closers = new Set<(roomId: string) => void>();
  private readonly upgraders = new Set<(roomId: string) => void>();
  private readonly queues = new Map<string, Promise<unknown>>();

  constructor(
    @Inject(DB) private readonly db: Db,
    @Inject(RAW) raw: DatabaseSync,
    @Inject(CLOCK) private readonly now: () => string,
    @Inject(IDS) private readonly newId: () => string,
    @Inject(DIE) private readonly die: (sides: number) => number,
    @Inject(WorldsService) private readonly worldsService: WorldsService,
    @Inject(ModulesService) private readonly modules: ModulesService,
  ) {
    this.store = new RoomStore(raw);
  }

  onDelta(listener: (delta: RoomDelta) => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  onClose(listener: (roomId: string) => void): () => void {
    this.closers.add(listener);
    return () => this.closers.delete(listener);
  }

  onUpgrade(listener: (roomId: string) => void): () => void {
    this.upgraders.add(listener);
    return () => this.upgraders.delete(listener);
  }

  close(userId: string, roomId: string): Promise<void> {
    return this.inTurn(roomId, () => {
      const room = this.requireRoom(roomId);
      this.allow(room, userId, { kind: 'close' });
      this.store.close(roomId);
      this.worlds.delete(roomId);
      for (const listener of this.closers) listener(roomId);
    });
  }

  private readonly worlds = new Map<string, { system: string; compendium: string; world: { system: System; compendium: Compendium } }>();

  private worldOf(room: RoomRow): { system: System; compendium: Compendium } {
    const known = this.worlds.get(room.id);
    if (known && known.system === room.system && known.compendium === room.compendium) return known.world;
    const world = withBook(JSON.parse(room.system) as System, JSON.parse(room.compendium) as Compendium);
    this.worlds.set(room.id, { system: room.system, compendium: room.compendium, world });
    return world;
  }

  sights(roomId: string): (userId: string) => Sight {
    const { system, compendium } = this.worldOf(this.requireRoom(roomId));
    const members = this.store.members(roomId);
    const sheets = this.store.sheets(roomId);
    const scene = this.store.scene(roomId);
    const rules = this.acting(roomId);
    return userId => {
      const me = members.find(member => member.userId === userId);
      return { gm: me?.role === 'gm', sheetId: me?.sheetId ?? null, system, sheets, compendium, members, scene, rules };
    };
  }

  sight(roomId: string, userId: string): Sight {
    return this.sights(roomId)(userId);
  }

  async create(userId: string, worldId: string, title: string, solo?: { sheetId?: string; of?: string }): Promise<RoomSummary> {
    const misfits = await this.worldsService.misfitsOf(worldId);
    if (misfits.length) throw new BadRequestException(say`стол не заводится — ${misfits.join('; ')}`);
    const { world, n, systemId } = await this.worldsService.versioned(worldId);
    const flat = flattenSystem(world.system);
    const own = solo ? this.soloSheet(world.sheets, flat, title, solo) : null;
    const id = this.newId();
    const createdAt = this.now();
    await this.db.insert(rooms).values({
      id, title, worldId, system: JSON.stringify(world.system), compendium: JSON.stringify(world.compendium), createdAt, ...(own ? { kind: 'solo' } : {}), systemN: n, systemId,
    });
    const brought = own ? [own, ...world.sheets.filter(sheet => isDesk(sheet))] : world.sheets;
    const withDesk = hasDesk(world.system) && !deskOf(brought) ? [...brought, blankDesk(flat)] : brought;
    for (const sheet of withDesk) await this.db.insert(roomSheets).values({ roomId: id, sheetId: sheet.id, data: JSON.stringify(sheet) });
    await this.db.insert(members).values({ roomId: id, userId, role: own ? 'player' : 'gm', sheetId: own ? own.id : null });
    if (own) this.store.saveRules(id, { payment: 'trust' });
    const [me] = await this.db.select().from(users).where(eq(users.id, userId));
    return { id, title, worldId, memberCount: 1, createdAt, gmName: own ? '—' : me?.name ?? say`неизвестен`, gm: !own, ...(own ? { solo: true as const } : {}) };
  }

  private soloSheet(sheets: readonly Sheet[], system: System, title: string, solo: { sheetId?: string; of?: string }): Sheet {
    if (solo.sheetId) {
      const found = sheets.find(sheet => sheet.id === solo.sheetId && !isDesk(sheet));
      if (!found) throw new NotFoundException(say`в мире нет листа «${solo.sheetId}»`);
      const { group: _group, ...alone } = found;
      return alone;
    }
    if (solo.of && (isDesk({ id: solo.of }) || !system.sheets?.[solo.of])) throw new NotFoundException(say`в системе нет типа листа «${solo.of}»`);
    return freshSheet(system, { id: this.newId(), name: title, ...(solo.of ? { of: solo.of } : {}) });
  }

  async worldSheets(worldId: string): Promise<WorldSheets> {
    const world = await this.worldsService.get(worldId);
    const system = flattenSystem(world.system);
    const kinds = Object.entries(system.sheets ?? {}).filter(([key]) => key !== DESK_ID).map(([key, kind]) => ({ key, label: kind.label ?? key }));
    const sheets = world.sheets.filter(sheet => !isDesk(sheet) && !world.sheets.some(other => other.group === sheet.id))
      .map(sheet => ({ id: sheet.id, name: sheet.name, ...(sheet.of && system.sheets?.[sheet.of]?.label ? { kind: system.sheets[sheet.of]!.label! } : {}) }));
    return { sheets, kinds };
  }

  join(userId: string, roomId: string): Promise<void> {
    return this.inTurn(roomId, async () => {
      const room = this.requireRoom(roomId);
      if (this.store.members(roomId).some(member => member.userId === userId)) return;
      if (room.solo) throw new ForbiddenException(say`это чужой лист без стола`);
      await this.db.insert(members).values({ roomId, userId, role: 'player', sheetId: null });
    });
  }

  seat(userId: string, roomId: string): void {
    const room = this.requireRoom(roomId);
    if (room.solo && !this.store.members(roomId).some(member => member.userId === userId)) throw new ForbiddenException(say`это чужой лист без стола`);
  }

  async state(roomId: string): Promise<RoomState> {
    const room = this.requireRoom(roomId);
    const people: { userId: string; name: string; role: Role; sheetId: string | null; editsItems?: boolean }[] = [];
    for (const m of this.store.members(roomId)) {
      const found = await this.db.select().from(users).where(eq(users.id, m.userId));
      people.push({ userId: m.userId, name: found[0]?.name ?? say`неизвестен`, role: m.role, sheetId: m.sheetId, ...(m.editsItems ? { editsItems: true } : {}) });
    }
    const pending = this.store.pending<PendingRecord>(roomId);
    const sheets = this.store.sheets(roomId);
    const version = await this.versionOf(room);
    const scene = this.store.scene(roomId);
    const backdrop = this.backdropOf(roomId);
    const log = this.store.logTail(roomId, LOG_TAIL, A.SESSION_FLOOR);
    const logMore = log.length > 0 && this.store.logBefore(roomId, log[0]!.seq!);
    return {
      id: room.id, title: room.title, ...this.worldOf(room), sheets, members: people,
      log, clock: this.store.clock(roomId) ?? idleClock(), places: this.store.places(roomId), rules: this.ownRules(roomId),
      pending: pending ? this.pendingView(pending, sheets, this.worldOf(room).system) : null,
      ...(room.solo ? { solo: true as const } : {}),
      ...(scene ? { scene } : {}),
      ...(backdrop ? { backdrop } : {}),
      ...(logMore ? { logMore: true as const } : {}),
      ...(version ? { version } : {}),
      ...(this.store.modules(roomId).length ? { modules: this.modulesSeen(room, roomId) } : {}),
    };
  }

  private async versionOf(room: { worldId: string; systemN: number | null; systemId: string | null }): Promise<{ n?: number; latest?: number } | null> {
    const latest = await this.worldsService.latestOf(room.worldId, room.systemId).catch(() => null);
    if (room.systemN === null && latest === null) return null;
    const ahead = latest !== null && (room.systemN === null || latest > room.systemN) ? latest : room.systemN;
    return { ...(room.systemN !== null ? { n: room.systemN } : {}), ...(ahead !== null ? { latest: ahead } : {}) };
  }

  private async upgradeOf(room: { id: string; worldId: string; system: string; compendium: string; systemN: number | null; systemId: string | null }, userId: string) {
    const latest = await this.worldsService.versioned(room.worldId).catch(() => null);
    if (!latest || latest.n === null) throw new BadRequestException(say`у правил этого стола нет новой версии`);
    const to = latest.n;
    const was = JSON.parse(room.system) as System;
    const bookWas = JSON.parse(room.compendium) as Compendium;
    const next = latest.world.system;
    const bookNext = latest.world.compendium;
    const foreign = room.systemId !== null ? room.systemId !== latest.systemId : was.id !== next.id;
    if (foreign) throw new BadRequestException(say`мир этого стола собран теперь на других правилах — перевести стол на них нельзя`);
    if (room.systemN !== null && to < room.systemN) throw new BadRequestException(say`у правил этого стола нет новой версии`);
    const before = this.store.sheets(room.id);
    const lang = langNow();
    return inTongue(lang, () => {
      const moved = migrateSheets({ was, next, bookWas, bookNext, ...(room.systemN !== null ? { from: room.systemN } : {}) }, before);
      const flat = withBook(next, bookNext).system;
      const flatWas = withBook(was, bookWas).system;
      const sheets = moved.map(one => one.sheet);
      for (const sheet of sheets) {
        try {
          serializeSheet(sheet);
          const parsed = W.sheet.safeParse(sheet);
          if (!parsed.success) throw new Error(parsed.error.issues.slice(0, 3).map(issue => `${issue.path.join('.')}: ${issue.message}`).join('; '));
          calcAll(flat, sheet, newPass(flat, sheet, { compendium: bookNext, shared: sheets }));
        } catch (err) {
          throw new BadRequestException(say`перевести нельзя: лист «${sheet.name}» на новой версии не считается — ${(err as Error).message}`);
        }
      }
      const known = new Set(errorsOf(lintSystem(flatWas, bookWas, lang)).map(problem => `${describeWhere(problem.where, was, bookWas, lang)}: ${problem.text}`));
      const problems = errorsOf(lintSystem(flat, bookNext, lang)).map(problem => `${describeWhere(problem.where, next, bookNext, lang)}: ${problem.text}`).filter(line => !known.has(line));
      const sight = this.sight(room.id, userId);
      const mine = { id: sight.sheetId ?? '' };
      const open = (system: System, tag: string): boolean => sight.gm || shows(before, sight, mine, findField(system, tag));
      const diff = diffSystems(was, next);
      const plan: UpgradePlan = {
        from: room.systemN, to,
        diff: {
          added: diff.added.filter(note => open(flat, note.tag)),
          removed: diff.removed.filter(note => open(flatWas, note.tag)),
          retyped: diff.retyped.filter(note => open(flatWas, note.tag) && open(flat, note.tag)),
          computed: diff.computed.filter(note => open(flatWas, note.tag)),
        },
        sheets: moved.map(one => {
          const archived = one.archived.filter(entry => sight.gm || archiveShown(before, sight, one.sheet, entry));
          const seen = new Set(archived.map(entry => entry.tag));
          return {
            id: one.sheet.id, name: one.sheet.name, archived,
            warnings: one.warnings.filter(warning => warning.tag === undefined || seen.has(warning.tag)).map(warning => warning.text),
          };
        }),
        problems: [...new Set(problems)],
      };
      return { plan, sheets, changed: this.changed(before, sheets), system: JSON.stringify(next), compendium: JSON.stringify(bookNext), systemId: latest.systemId };
    });
  }

  async upgradePlan(userId: string, roomId: string): Promise<UpgradePlan> {
    const room = this.requireRoom(roomId);
    this.allow(room, userId, { kind: 'upgrade' });
    return (await this.upgradeOf(room, userId)).plan;
  }

  upgrade(userId: string, roomId: string, to: number): Promise<UpgradePlan> {
    return this.inTurn(roomId, async () => {
      const room = this.requireRoom(roomId);
      this.allow(room, userId, { kind: 'upgrade' });
      if (this.store.pending<PendingRecord>(roomId)) throw new BadRequestException(say`стол ждёт ответа — сначала закройте вопрос, потом переводите правила`);
      const ready = await this.upgradeOf(room, userId);
      if (ready.plan.to !== to) throw new BadRequestException(say`версия правил уже другая — посмотрите, что изменится, заново`);
      if (room.systemN === to) throw new BadRequestException(say`стол уже на последней версии правил`);
      const misfits = await this.worldsService.misfitsOf(room.worldId);
      if (misfits.length) throw new BadRequestException(say`перевести нельзя — ${misfits.join('; ')}`);
      const told = sayIn(mainLang(flattenSystem(JSON.parse(ready.system) as System)));
      const log = this.lines([room.solo ? told`Правила листа обновлены: версия ${to}` : told`Стол переведён на версию правил ${to}`], false);
      const delta: RoomDelta = { roomId, sheets: ready.changed, log };
      this.store.commit({
        roomId, sheets: ready.changed, log: this.rows(log), ruleset: { system: ready.system, compendium: ready.compendium, n: to, was: room.system, systemId: ready.systemId },
        journal: this.journalRow(userId, 'upgrade', { from: room.systemN, to }, [], delta),
      });
      this.worlds.delete(roomId);
      for (const listener of this.upgraders) listener(roomId);
      return ready.plan;
    });
  }

  logPage(userId: string, roomId: string, before: number, limit: number): { log: LogEntry[]; more: boolean } {
    const room = this.requireRoom(roomId);
    if (room.solo && !this.store.members(roomId).some(member => member.userId === userId)) throw new ForbiddenException(say`это чужой лист без стола`);
    const size = Math.max(1, Math.min(LOG_PAGE, Math.floor(limit) || LOG_PAGE));
    const log = this.store.logPage(roomId, before, size);
    return { log, more: log.length > 0 && this.store.logBefore(roomId, log[0]!.seq!) };
  }

  async journal(userId: string, roomId: string): Promise<JournalEntry[]> {
    this.requireRoom(roomId);
    const me = this.store.members(roomId).find(member => member.userId === userId);
    if (!me) throw new ForbiddenException(say`журнал стола видят его участники`);
    const rows = await this.db.select().from(roomJournal).where(eq(roomJournal.roomId, roomId)).orderBy(asc(roomJournal.seq));
    const now = this.sight(roomId, userId);
    const { gm } = now;
    const eras = gm ? [] : this.eras(roomId, rows.map(row => row.seq));
    const sceneRoom = { system: now.system, sheets: now.sheets, members: now.members ?? [], scene: now.scene ?? null, health: now.rules?.health ?? null };
    const offNamed = (input: unknown): boolean => !gm && Boolean(now.scene) && namedIn(input).some(id => now.sheets.some(sheet => sheet.id === id) && closedOf(sceneRoom, now, id).all);
    return rows.map((row, at) => {
      const sight = eras[at] ? { ...now, system: eras[at]! } : now;
      const input = JSON.parse(row.input) as { hidden?: boolean; sheetId?: unknown; tag?: unknown };
      const result = JSON.parse(row.result) as RoomDelta;
      const secret = !gm && (Boolean(input?.hidden) || (result.log ?? []).some(entry => entry.hidden) || Boolean(result.pending?.hidden) || offNamed(input));
      const tagged = typeof input?.tag === 'string' && typeof input.sheetId === 'string';
      const field = tagged && !parseItemTag(input.tag as string) ? findField(sight.system, input.tag as string) : undefined;
      const veiledNow = !gm && tagged ? closedOf(sceneRoom, sight, input.sheetId as string) : null;
      const closed = !gm && tagged && (Boolean(veiledNow?.all) || Boolean(veiledNow?.tags.has(input.tag as string)) || (!parseItemTag(input.tag as string)
        && (!field || !knows(sight.sheets, sight, { id: input.sheetId as string }, field))));
      const shown = (row.op === 'set' || row.op === 'shift') && closed ? { sheetId: input.sheetId, tag: input.tag }
        : row.op === 'archive' && !gm ? { sheetId: input.sheetId } : input;
      return {
        seq: row.seq, at: row.at, userId: row.userId, op: row.op,
        input: secret ? { hidden: true } : shown, dice: secret ? [] : JSON.parse(row.dice), result: seenBy(result, sight),
      };
    });
  }

  private eras(roomId: string, seqs: readonly number[]): (System | null)[] {
    const kept = this.store.eras(roomId);
    if (!kept.length) return seqs.map(() => null);
    const flat = new Map<number, System>();
    return seqs.map(seq => {
      const era = kept.find(one => seq < one.until);
      if (!era) return null;
      if (!flat.has(era.until)) flat.set(era.until, flattenSystem(JSON.parse(era.system) as System));
      return flat.get(era.until)!;
    });
  }

  act(userId: string, intent: ActIntent): Promise<RoomDelta> {
    const op: Op = {
      op: 'act',
      intent: {
        actionId: intent.actionId, fromId: intent.fromId, toIds: [...intent.toIds],
        ...(intent.inputs ? { inputs: intent.inputs } : {}),
        ...(intent.claims && Object.keys(intent.claims).length ? { claims: intent.claims } : {}),
        ...(intent.waive ? { waive: true } : {}),
      },
    };
    return this.world(intent.roomId, userId, 'act', intent, op, Boolean(intent.hidden));
  }

  turn(userId: string, intent: TurnIntent): Promise<RoomDelta> {
    return this.world(intent.roomId, userId, 'turn', intent, { op: 'turn', turn: intent.op, ...(intent.order ? { order: intent.order } : {}), ...(intent.who ? { who: intent.who } : {}), ...(intent.seconds ? { seconds: intent.seconds } : {}) }, false);
  }

  setValue(userId: string, roomId: string, sheetId: string, tag: string, value: StoredValue): Promise<RoomDelta> {
    return this.world(roomId, userId, 'set', { sheetId, tag, value }, { op: 'set', sheetId, tag, value }, false);
  }

  shiftValue(userId: string, roomId: string, sheetId: string, tag: string, by: number): Promise<RoomDelta> {
    return this.world(roomId, userId, 'shift', { sheetId, tag, by }, { op: 'shift', sheetId, tag, by }, false);
  }

  rollField(userId: string, roomId: string, sheetId: string, tag: string, hidden = false, claims: string[] = [], second?: string, versus?: number): Promise<RoomDelta> {
    const claimed = {
      ...(claims.length ? { claims } : {}),
      ...(second ? { second } : {}),
      ...(versus !== undefined ? { versus } : {}),
    };
    return this.world(roomId, userId, 'roll', { sheetId, tag, ...(hidden ? { hidden } : {}), ...claimed }, { op: 'roll', sheetId, tag, ...claimed }, hidden);
  }

  createSheet(userId: string, roomId: string, name: string, of?: string, as?: 'foe' | 'npc' | 'pc'): Promise<RoomDelta> {
    return this.inTurn(roomId, () => {
      const room = this.requireRoom(roomId);
      const op: Op = { op: 'sheet', name, ...(of ? { of } : {}) };
      const me = this.store.members(roomId).find(member => member.userId === userId);
      const gm = me?.role === 'gm';
      const scene = this.store.scene(roomId);
      const started = this.begin(room, userId, op, Boolean(gm && scene && !as));
      if (as && !gm) throw new ForbiddenException(say`на сцену лист ставит ведущий`);
      if (as && !scene) throw new BadRequestException(say`сцена не собрана — все листы и так на ней`);
      return this.play(room, started, userId, 'sheet', { name, of, ...(as ? { as } : {}) }, false, delta => {
        const made = delta.sheets.find(sheet => !started.snapshot.some(was => was.id === sheet.id));
        if (!made || room.solo) return;
        const side = gm ? as : 'pc';
        if (scene && side) this.store.saveScene(roomId, { ...scene, cast: [...scene.cast, { sheet: made.id, as: side }] });
        if (!gm && me && !me.sheetId) this.store.commit({ roomId, member: { userId, sheetId: made.id } });
      });
    });
  }

  setBelonging(
    userId: string, roomId: string, sheetId: string, list: 'has' | 'effects', id: string, on: boolean, off?: boolean,
    item: { inst?: string; add?: boolean; in?: string | null; lasts?: Lasts; pick?: string } = {},
  ): Promise<RoomDelta> {
    const extra = {
      ...(item.pick !== undefined && list === 'has' && on ? { pick: item.pick } : {}),
      ...(item.inst !== undefined ? { inst: item.inst } : {}),
      ...(item.add ? { add: true } : {}),
      ...(item.in !== undefined ? { in: item.in } : {}),
      ...(item.lasts !== undefined && list === 'effects' && on ? { lasts: item.lasts } : {}),
    };
    return this.world(roomId, userId, 'belonging', { sheetId, list, id, on, off, ...extra },
      { op: 'belonging', sheetId, list, id, on, ...(off !== undefined ? { off } : {}), ...extra }, false);
  }

  dropSheet(userId: string, roomId: string, sheetId: string): Promise<RoomDelta> {
    return this.world(roomId, userId, 'drop', { sheetId }, { op: 'drop', sheetId }, false);
  }

  setSheetKind(userId: string, roomId: string, sheetId: string, of: string | null): Promise<RoomDelta> {
    return this.world(roomId, userId, 'kind', { sheetId, of }, { op: 'kind', sheetId, of }, false);
  }

  setSheetLooks(userId: string, roomId: string, sheetId: string, looks: SheetLook[], look?: string): Promise<RoomDelta> {
    const input = { sheetId, looks, ...(look !== undefined ? { look } : {}) };
    return this.world(roomId, userId, 'look', input, { op: 'look', ...input }, false);
  }

  dropArchived(userId: string, roomId: string, sheetId: string, tag: string): Promise<RoomDelta> {
    return this.world(roomId, userId, 'archive', { sheetId, tag }, { op: 'archive', sheetId, tag }, false);
  }

  setSheetGroup(userId: string, roomId: string, sheetId: string, group: string | null): Promise<RoomDelta> {
    return this.world(roomId, userId, 'group', { sheetId, group }, { op: 'group', sheetId, group }, false);
  }

  answer(userId: string, intent: AnswerIntent): Promise<RoomDelta> {
    return this.inTurn(intent.roomId, () => {
      const room = this.requireRoom(intent.roomId);
      const record = this.store.pending<PendingRecord>(intent.roomId);
      if (!record || record.id !== intent.pendingId) throw new BadRequestException(say`стол никого не ждёт — этот вопрос уже закрыт`);
      this.allow(room, userId, { kind: 'answer', sheetId: record.question.sheetId });
      const offered = new Set([...record.question.offers.map(o => o.id), ...(record.question.mute ? [QUIET] : [])]);
      const stray = intent.chosen.find(id => !offered.has(id));
      if (stray) throw new BadRequestException(say`реакция «${stray}» сейчас не предлагается; можно: ${[...offered].join(', ') || say`(ничего)`}`);
      if (record.question.one && intent.chosen.length !== 1) throw new BadRequestException(`${inTongue(langNow(), askOneWords)}: ${record.question.offers.map(o => o.label).join(' / ')}`);
      const { question, id: _id, ...rest } = record;
      const journal: Journal = { ...record.journal, answers: { ...record.journal.answers, [question.key]: intent.chosen } };
      return this.play(room, { ...rest, journal }, userId, 'answer', intent, true);
    });
  }

  cancel(userId: string, intent: CancelIntent): Promise<RoomDelta> {
    return this.inTurn(intent.roomId, () => {
      const room = this.requireRoom(intent.roomId);
      this.allow(room, userId, { kind: 'cancel' });
      const record = this.store.pending<PendingRecord>(intent.roomId);
      if (!record || record.id !== intent.pendingId) throw new BadRequestException(say`стол никого не ждёт — этот вопрос уже закрыт`);
      const sheets = this.changed(this.store.sheets(intent.roomId), record.snapshot);
      const told = sayIn(mainLang(this.worldOf(room).system));
      const log = this.lines([room.solo ? told`Действие отменено: всё вернулось как было до него` : told`Ведущий отменил действие: всё вернулось как было до него`], false);
      const delta: RoomDelta = { roomId: intent.roomId, sheets, log, clock: record.clock, pending: null };
      this.store.commit({ roomId: intent.roomId, sheets, clock: record.clock, pending: null, log: this.rows(log), journal: this.journalRow(userId, 'cancel', intent, [], delta) });
      this.emit(delta);
      return delta;
    });
  }

  claimSheet(userId: string, roomId: string, sheetId: string | null): Promise<RoomDelta> {
    return this.inTurn(roomId, () => {
      const room = this.requireRoom(roomId);
      if (sheetId && !this.store.sheets(roomId).some(sheet => sheet.id === sheetId)) throw new NotFoundException(say`в комнате нет листа «${sheetId}»`);
      this.allow(room, userId, { kind: 'claim', sheetId }, true);
      const delta: RoomDelta = { roomId, sheets: [], log: [] };
      const scene = this.store.scene(roomId);
      const left = this.store.members(roomId).find(member => member.userId === userId && member.role !== 'gm')?.sheetId ?? null;
      this.store.commit({ roomId, member: { userId, sheetId }, journal: this.journalRow(userId, 'claim', { sheetId }, [], delta) });
      if (scene && left && left !== sheetId && !scene.cast.some(entry => entry.sheet === left)) {
        this.store.saveScene(roomId, { ...scene, cast: [...scene.cast, { sheet: left, as: 'pc' }] });
      }
      return delta;
    });
  }

  allowItems(userId: string, roomId: string, whoId: string, on: boolean): Promise<RoomDelta> {
    return this.inTurn(roomId, () => {
      const room = this.requireRoom(roomId);
      this.allow(room, userId, { kind: 'items', userId: whoId });
      const delta: RoomDelta = { roomId, sheets: [], log: [] };
      this.store.commit({ roomId, items: { userId: whoId, on }, journal: this.journalRow(userId, 'items', { userId: whoId, on }, [], delta) });
      return delta;
    });
  }

  private ownRules(roomId: string): TableRules {
    return this.store.rules(roomId);
  }

  private acting(roomId: string): ActingRules {
    const room = this.requireRoom(roomId);
    return rulesOf(this.worldOf(room).system, this.ownRules(roomId), { solo: Boolean(room.solo) });
  }

  setRules(userId: string, roomId: string, rules: TableRules): Promise<TableRules> {
    return this.inTurn(roomId, () => {
      const room = this.requireRoom(roomId);
      this.allow(room, userId, { kind: 'rules' });
      const { system } = this.worldOf(room);
      const steps = new Set(healthSteps(system).map(one => one.step.key));
      const looks = Object.fromEntries(Object.entries(rules.looks ?? {}).filter(([step]) => steps.has(step)));
      const kept = tidyRules(system, { ...rules, looks }, { solo: Boolean(room.solo) });
      const delta: RoomDelta = { roomId, sheets: [], log: [] };
      this.store.saveRules(roomId, kept);
      this.store.commit({ roomId, journal: this.journalRow(userId, 'rules', kept, [], delta) });
      return kept;
    });
  }

  private backdropOf(roomId: string): BackdropSeen | null {
    const kept = this.store.backdrop(roomId);
    if (!kept) return null;
    const now = kept.list.find(entry => entry.id === kept.now);
    return { list: kept.list, ...(kept.now ? { now: kept.now } : {}), ...(now ? { art: now.art } : {}), ...(now?.cell ? { cell: now.cell } : {}) };
  }

  setBackdrop(userId: string, roomId: string, backdrop: Backdrop): Promise<void> {
    return this.inTurn(roomId, () => {
      const room = this.requireRoom(roomId);
      this.allow(room, userId, { kind: 'rules' });
      if (room.solo) throw new BadRequestException(say`у листа без стола фона нет`);
      const checked = A.backdrop.safeParse(backdrop);
      if (!checked.success) throw new BadRequestException(say`фон стола не проходит схему`);
      this.store.saveBackdrop(roomId, checked.data);
    });
  }

  private fitted(manifest: ModuleManifest, values: Record<string, string | number | boolean> | undefined): { shown: Record<string, string | number | boolean>; reset: ModuleSetting[] } {
    const shown: Record<string, string | number | boolean> = {};
    const reset: ModuleSetting[] = [];
    for (const [key, value] of Object.entries(values ?? {})) {
      const setting = (manifest.settings ?? []).find(one => one.key === key);
      if (!setting) continue;
      if (M.fitsSetting(setting, value)) shown[key] = value;
      else reset.push(setting);
    }
    return { shown, reset };
  }

  private modulesSeen(room: RoomRow, roomId: string): RoomModule[] {
    const uses = this.store.modules(roomId);
    const system = this.worldOf(room).system.modules ?? [];
    const out: RoomModule[] = [];
    for (const use of uses) {
      const manifest = this.modules.live(use.id, use.version);
      if (!manifest) continue;
      if (use.level === 'personal' && !manifest.levels.includes('personal')
        && !uses.some(one => one.level === 'room' && one.id === use.id) && !system.some(one => one.id === use.id)) continue;
      const { shown } = this.fitted(manifest, use.values);
      const { values: _values, ...rest } = use;
      out.push({ ...rest, ...(Object.keys(shown).length ? { values: shown } : {}) });
    }
    return out;
  }

  modulesReset(userId: string, roomId: string): ModuleReset[] {
    this.seat(userId, roomId);
    const out: ModuleReset[] = [];
    for (const use of this.store.modules(roomId)) {
      if (use.level === 'personal' && use.by !== userId) continue;
      const manifest = this.modules.live(use.id, use.version);
      if (!manifest) continue;
      for (const setting of this.fitted(manifest, use.values).reset) {
        out.push({
          id: use.id, name: manifest.name, key: setting.key, label: setting.label ?? { ru: setting.key, en: setting.key },
          level: use.level, ...(use.by ? { by: use.by } : {}),
        });
      }
    }
    return out;
  }

  private needsOf(use: RoomModule): ModuleManifest['requires'] {
    return this.modules.live(use.id, use.version)?.requires;
  }

  private provides(uses: RoomModule[], system: { id: string; version: string }[], owner: string): { id: string; version: string }[] {
    return [...system, ...uses.filter(use => use.level === 'room' || (use.by ?? '') === owner)];
  }

  private lacking(need: NonNullable<ModuleManifest['requires']>, have: { id: string; version: string }[]): string | null {
    const missing = need.find(one => !have.some(use => use.id === one.id && M.satisfies(use.version, one.range)));
    return missing ? missing.id : null;
  }

  private brokenBy(uses: RoomModule[], system: { id: string; version: string }[], changed: string): RoomModule | null {
    return uses.find(use => {
      if (use.id === changed) return false;
      const need = this.needsOf(use);
      if (!need?.some(one => one.id === changed)) return false;
      return this.lacking(need, this.provides(uses, system, use.by ?? '')) !== null;
    }) ?? null;
  }

  useModule(userId: string, roomId: string, want: { id: string; version: string | null; level: 'room' | 'personal'; values?: Record<string, string | number | boolean> }): Promise<void> {
    return this.inTurn(roomId, () => {
      const room = this.requireRoom(roomId);
      if (want.level === 'room') this.allow(room, userId, { kind: 'rules' });
      else if (!this.store.members(roomId).some(member => member.userId === userId)) throw new ForbiddenException(say`вы не за этим столом`);
      const owner = want.level === 'room' ? '' : userId;
      const system = this.worldOf(room).system;
      const fromSystem = (system.modules ?? []).map(use => ({ id: use.id, version: use.version }));
      const all = this.store.modules(roomId);
      const mine = (use: RoomModule) => (use.by ?? '') === owner && use.id === want.id;
      if (want.version === null) {
        const dependent = this.brokenBy(all.filter(use => !mine(use)), fromSystem, want.id);
        if (dependent) throw new BadRequestException(say`модуль «${this.modules.title(want.id)}» нужен модулю «${this.modules.title(dependent.id)}» — сначала уберите его`);
        this.store.dropModule(roomId, owner, want.id);
        return;
      }
      const atTable = all.some(use => use.level === 'room' && use.id === want.id && use.version === want.version)
        || fromSystem.some(use => use.id === want.id && use.version === want.version);
      const { manifest, values } = this.modules.usable({ id: want.id, version: want.version, ...(want.values ? { values: want.values } : {}) }, want.level, system.id, room.systemN, want.level === 'personal' && atTable);
      const others = all.filter(use => (use.by ?? '') === owner && use.id !== want.id);
      if (others.length >= M.LIMITS.perRoom) throw new BadRequestException(say`за столом уже ${M.LIMITS.perRoom} модулей — больше не включить`);
      const missing = this.lacking(manifest.requires ?? [], this.provides(all.filter(use => !mine(use)), fromSystem, owner));
      if (missing) throw new BadRequestException(say`модулю «${this.modules.title(want.id)}» нужен модуль «${this.modules.title(missing)}» — сначала включите его`);
      const was = all.find(mine);
      const known = new Set((manifest.settings ?? []).map(setting => setting.key));
      const kept: Record<string, string | number | boolean> = {};
      for (const [key, value] of Object.entries(was?.values ?? {})) {
        if (!known.has(key) || !want.values) kept[key] = value;
      }
      const next: RoomModule = { id: want.id, version: want.version, level: want.level, ...(owner ? { by: owner } : {}) };
      const dependent = this.brokenBy([...all.filter(use => !mine(use)), next], fromSystem, want.id);
      if (dependent) throw new BadRequestException(say`модуль «${this.modules.title(dependent.id)}» не работает с этой версией модуля «${this.modules.title(want.id)}»`);
      this.store.saveModule(roomId, owner, want.id, want.version, { ...kept, ...values });
    });
  }

  setScene(userId: string, roomId: string, scene: SceneState | null): Promise<SceneState | null> {
    return this.inTurn(roomId, () => {
      const room = this.requireRoom(roomId);
      this.allow(room, userId, { kind: 'rules' });
      if (room.solo) throw new BadRequestException(say`у листа без стола сцены нет`);
      const wrong = scene ? sceneProblem(scene, this.store.sheets(roomId)) : null;
      if (wrong) throw new BadRequestException(say`в составе сцены лист, которого на сцену не поставить: «${wrong}»`);
      if (scene?.mode === 'map' && !this.worldOf(room).system.grid) throw new BadRequestException(say`в правилах нет сетки поля — карту не включить`);
      const delta: RoomDelta = { roomId, sheets: [], log: [] };
      this.store.saveScene(roomId, scene);
      this.store.commit({ roomId, journal: this.journalRow(userId, 'scene', scene ?? {}, [], delta) });
      return scene;
    });
  }

  placePiece(userId: string, roomId: string, sheetId: string, at: Place | null): Promise<Places> {
    return this.inTurn(roomId, () => {
      const room = this.requireRoom(roomId);
      this.allow(room, userId, { kind: 'place', sheetId }, true);
      const places = { ...this.store.places(roomId) };
      if (at) {
        const taken = Object.entries(places).find(([id, one]) => id !== sheetId && one.x === at.x && one.y === at.y);
        if (taken) throw new BadRequestException(say`клетка занята`);
        places[sheetId] = { x: at.x, y: at.y };
      } else delete places[sheetId];
      this.store.savePlaces(roomId, places);
      return places;
    });
  }

  enter<T>(roomId: string, work: (state: RoomState) => T | Promise<T>): Promise<T> {
    return this.inTurn(roomId, async () => work(await this.state(roomId)));
  }

  async listFor(userId: string): Promise<RoomSummary[]> {
    const all = await this.db.select().from(rooms).orderBy(desc(rooms.createdAt));
    const seats = await this.db.select().from(members);
    const names = new Map((await this.db.select().from(users)).map(user => [user.id, user.name]));
    const mine = new Set(seats.filter(m => m.userId === userId).map(m => m.roomId));
    const shown = all.filter(room => room.kind !== 'solo' || mine.has(room.id));
    const leads = (room: typeof all[number]): boolean =>
      (room.kind === 'solo' ? mine.has(room.id) : openTable() ? mine.has(room.id) : seats.some(m => m.roomId === room.id && m.role === 'gm' && m.userId === userId));
    const behind = new Set<string>();
    for (const room of shown.filter(leads)) {
      const version = await this.versionOf(room);
      if (version?.latest !== undefined && version.latest !== version.n) behind.add(room.id);
    }
    return shown
      .map(room => {
        const at = seats.filter(m => m.roomId === room.id);
        const gm = at.find(m => m.role === 'gm');
        return {
          id: room.id, title: room.title, worldId: room.worldId, memberCount: at.length, createdAt: room.createdAt,
          gmName: gm ? names.get(gm.userId) ?? say`неизвестен` : '—', gm: room.kind === 'solo' ? false : openTable() ? mine.has(room.id) : gm?.userId === userId, ...(mine.has(room.id) ? { seat: true } : {}),
          ...(room.kind === 'solo' ? { solo: true as const } : {}),
          ...(behind.has(room.id) ? { behind: true as const } : {}),
        };
      })
      .sort((a, b) => Number(mine.has(b.id)) - Number(mine.has(a.id)));
  }

  private world(roomId: string, userId: string, name: string, input: unknown, op: Op, hidden: boolean): Promise<RoomDelta> {
    return this.inTurn(roomId, () => {
      const room = this.requireRoom(roomId);
      return this.play(room, this.begin(room, userId, op, hidden), userId, name, input, false);
    });
  }

  private begin(room: RoomRow, userId: string, op: Op, hidden: boolean): Started {
    const roomId = room.id;
    this.allow(room, userId, { kind: 'world', op, hidden });
    const snapshot = this.store.sheets(roomId);
    const waiting = this.store.pending<PendingRecord>(roomId);
    if (waiting) {
      const who = snapshot.find(s => s.id === waiting.question.sheetId)?.name ?? waiting.question.sheetId;
      throw new BadRequestException(say`стол ждёт ответа: ${who} решает, применить ли реакцию`);
    }
    return {
      roomId, op, userId, hidden, clock: this.store.clock(roomId) ?? idleClock(), snapshot, rules: this.acting(roomId), journal: emptyJournal(), logged: 0,
    };
  }

  private allow(room: RoomRow, userId: string, want: Want, refusalIsBad = false): void {
    const scene = this.store.scene(room.id);
    const { payment, states } = this.acting(room.id);
    const seen = {
      system: this.worldOf(room).system, sheets: this.store.sheets(room.id), members: this.store.members(room.id), clock: this.store.clock(room.id),
      ...(room.solo ? { solo: true } : {}), ...(scene ? { scene } : {}), ...(payment ? { payment } : {}), ...(states ? { states } : {}),
    };
    const lost = inTongue(langNow(), () => unseenSheet(seen, userId, want));
    if (lost) throw new NotFoundException(lost);
    const why = inTongue(langNow(), () => authorize(seen, userId, want));
    if (!why) return;
    if (refusalIsBad && this.store.members(room.id).some(member => member.userId === userId)) throw new BadRequestException(why);
    throw new ForbiddenException(why);
  }

  private play(room: RoomRow, record: Started, userId: string, name: string, input: unknown, resumed: boolean, settle?: (delta: RoomDelta) => void): RoomDelta {
    const { system, compendium } = this.worldOf(room);
    const dice: number[] = [];
    let out: Performed;
    try {
      out = perform({
        system, compendium, clock: record.clock, sheets: record.snapshot, journal: record.journal, newId: this.newId,
        ...(Object.keys(record.rules ?? {}).length ? { table: record.rules } : {}),
        veil: healthTags(system),
        die: sides => { const value = this.die(sides); dice.push(value); return value; },
      }, record.op);
    } catch (err) {
      if (err instanceof HttpException) throw err;
      const message = (err as Error).message;
      if (err instanceof EngineError && err.code === NO_SHEET) throw new NotFoundException(message);
      throw new BadRequestException(message);
    }
    const was = this.store.sheets(room.id);
    const sheets = this.changed(was, out.sheets);
    const gone = was.filter(sheet => !out.sheets.some(next => next.id === sheet.id)).map(sheet => sheet.id);
    const log = this.lines(out.log.slice(record.logged), record.hidden, out.lines.slice(record.logged), out.entries.slice(record.logged) as { fromId?: string; toId?: string; report?: { kind?: string } }[], out.cards.slice(record.logged));
    const played = showsIn(out.entries.slice(record.logged)).map(one => ({ id: this.newId(), ...one, ...(record.hidden ? { hidden: true } : {}) }));
    const clock = (out.clock ?? idleClock()) as ClockState;
    const turned = JSON.stringify(clock) !== JSON.stringify(record.clock);
    if (out.kind === 'done') {
      const delta: RoomDelta = {
        roomId: room.id, sheets, log, ...(gone.length ? { gone } : {}), ...(played.length ? { shows: played } : {}),
        ...(record.op.op === 'act' || record.op.op === 'turn' || turned ? { clock } : {}),
        ...(resumed ? { pending: null } : {}),
      };
      this.store.commit({
        roomId: room.id, sheets, ...(gone.length ? { gone } : {}), ...(turned ? { clock } : {}), ...(resumed ? { pending: null } : {}), log: this.rows(log),
        journal: this.journalRow(userId, name, input, dice, delta),
      });
      settle?.(delta);
      this.emit(delta);
      return delta;
    }
    const id = this.newId();
    const pending: PendingRecord = { ...record, id, journal: out.journal as Journal, question: out.question, logged: out.log.length };
    const view = this.pendingView(pending, out.sheets, system);
    const told = sayIn(mainLang(system));
    const asked = out.sheets.find(s => s.id === out.question.sheetId);
    const waiting = this.lines([view.one
      ? `${view.question} — ${view.options.map(o => o.label).join(' / ')}`
      : room.solo
        ? told`${asked?.name ?? out.question.sheetId}: нужно ваше решение — ${view.options.map(o => o.label).join(', ')}`
        : told`${asked?.name ?? out.question.sheetId}: стол ждёт решения — ${view.options.map(o => o.label).join(', ')}`], record.hidden);
    const delta: RoomDelta = { roomId: room.id, sheets, log: [...log, ...waiting], clock: record.clock, pending: view, ...(played.length ? { shows: played } : {}) };
    this.store.commit({
      roomId: room.id, sheets, pending: { id, data: JSON.stringify(pending) }, log: this.rows([...log, ...waiting]),
      journal: this.journalRow(userId, name, input, dice, delta),
    });
    this.emit(delta);
    return delta;
  }

  private changed(current: readonly Sheet[], next: readonly Sheet[]): Sheet[] {
    const was = new Map(current.map(s => [s.id, JSON.stringify(s)]));
    return next.filter(sheet => was.get(sheet.id) !== JSON.stringify(sheet));
  }

  private lines(texts: string[], hidden: boolean, parts: (string[] | null)[] = [], who: readonly { fromId?: string; toId?: string; report?: { kind?: string } }[] = [], cards: (LogCard | null)[] = []): LogEntry[] {
    return texts.map((text, at) => {
      const from = who[at]?.fromId;
      const to = who[at]?.report?.kind === 'cost' ? undefined : who[at]?.toId;
      return {
        id: this.newId(), at: this.now(), text, ...(parts[at] ? { lines: parts[at]! } : {}), ...(cards[at] ? { card: cards[at]! } : {}), ...(hidden ? { hidden: true } : {}),
        ...(from && !isNobody(from) ? { from } : {}), ...(to && !isNobody(to) ? { to } : {}),
      };
    });
  }

  private rows(log: LogEntry[]): { id: string; at: string; text: string; lines: string | null; card: string | null; hidden: boolean; from: string | null; to: string | null }[] {
    return log.map(entry => ({
      id: entry.id, at: entry.at, text: entry.text, lines: entry.lines ? JSON.stringify(entry.lines) : null, card: entry.card ? JSON.stringify(entry.card) : null, hidden: Boolean(entry.hidden),
      from: entry.from ?? null, to: entry.to ?? null,
    }));
  }

  private journalRow(userId: string, op: string, input: unknown, dice: number[], delta: RoomDelta) {
    return { at: this.now(), userId, op, input: JSON.stringify(input ?? null), dice: JSON.stringify(dice), result: JSON.stringify(delta) };
  }

  private emit(delta: RoomDelta): void {
    for (const listener of this.listeners) listener(delta);
  }

  private pendingView(record: PendingRecord, sheets: readonly Sheet[], system: System): PendingState {
    const { question } = record;
    const told = sayIn(mainLang(system));
    const name = sheets.find(s => s.id === question.sheetId)?.name ?? question.sheetId;
    const by = question.label ? told` ответкой «${question.label}»` : '';
    return {
      id: String(record.id),
      sheetId: question.sheetId,
      stage: question.window,
      question: question.text
        ? `${question.sheetId === DESK_ID ? inSystemTongue(system, askDeskTitle) : name}: ${question.text}`
        : question.window === 'step'
        ? `${question.sheetId === DESK_ID ? inSystemTongue(system, askDeskTitle) : name}: ${question.label}`
        : question.window === 'moment'
        ? told`${name}: ${question.label} — воспользоваться?`
        : question.window === 'seen'
        ? told`${name}: кости выпали — воспользоваться?`
        : question.window === 'after'
          ? told`${name}: на вас подействовали${by} — ответить реакцией?`
          : told`${name}: на вас действуют${by} — ответить реакцией?`,
      options: [...question.offers.map(o => ({ id: o.id, label: o.label })), ...(question.mute ? [{ id: QUIET, label: told`не спрашивать до конца хода` }] : [])],
      preview: question.preview,
      ...(question.one ? { one: true } : {}),
      ...(record.hidden ? { hidden: true } : {}),
    };
  }

  private requireRoom(roomId: string) {
    const room = this.store.room(roomId);
    if (!room) throw new NotFoundException(say`комнаты «${roomId}» нет`);
    return room;
  }

  private inTurn<T>(roomId: string, work: () => T | Promise<T>): Promise<T> {
    const previous = this.queues.get(roomId) ?? Promise.resolve();
    const next = previous.catch(() => undefined).then(work);
    this.queues.set(roomId, next);
    next.finally(() => { if (this.queues.get(roomId) === next) this.queues.delete(roomId); }).catch(() => undefined);
    return next;
  }
}
