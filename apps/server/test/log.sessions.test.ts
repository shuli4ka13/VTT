import { describe, it, expect } from 'vitest';
import request from 'supertest';
import { Test } from '@nestjs/testing';
import { WsAdapter } from '@nestjs/platform-ws';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import type { RoomState, LogEntry } from '@vtt/schema';
import { api } from '@vtt/schema';
import { allowBigWorlds } from '../src/common/body-limit.ts';
import { AppModule } from '../src/app.module.ts';
import { openDatabase } from '../src/db/db.ts';
import { RoomsService } from '../src/rooms/rooms.service.ts';
import { sliceWorld } from './slice.ts';

const dnd = () => JSON.parse(readFileSync(fileURLToPath(new URL('../../../samples/dnd5e.world.json', import.meta.url)), 'utf8')) as { system: any; compendium: any; sheets: any[] };

const HOUR = 3600000;
const EVENING = Date.parse('2026-11-20T18:00:00.000Z');

async function stand(world: { system: any; compendium: any; sheets: any[] } = dnd()) {
  const db = openDatabase(':memory:');
  let idAt = 0;
  const clock = { at: EVENING };
  const ref = await Test.createTestingModule({
    imports: [AppModule.create({ database: db, now: () => new Date(clock.at).toISOString(), newId: () => `id-${++idAt}`, die: sides => (sides === 20 ? 17 : 4) })],
  }).compile();
  const app = ref.createNestApplication({ bodyParser: false });
  allowBigWorlds(app);
  app.useWebSocketAdapter(new WsAdapter(app));
  await app.init();
  await app.listen(0, '127.0.0.1');
  const http = () => request(app.getHttpServer());
  const user = async (name: string) => {
    const login = await http().post('/auth/login').send({ name });
    const call = (r: request.Test) => r.set('Authorization', `Bearer ${login.body.token as string}`);
    const ok = async (r: request.Test) => { const res = await call(r); if (res.status >= 300) throw new Error(`${res.status} ${JSON.stringify(res.body)}`); return res.body; };
    return { id: login.body.userId as string, call, ok };
  };
  const gm = await user('Ведущий');
  const player = await user('Игрок');
  const { system, compendium, sheets } = world;
  const systemId = (await gm.ok(http().post('/systems').send({ title: system.name, system }))).id;
  const bookId = (await gm.ok(http().post('/compendiums').send({ title: 'Книга', systemId, compendium }))).id;
  await gm.ok(http().post(`/systems/${systemId}/publish`).send({}));
  await gm.ok(http().post(`/compendiums/${bookId}/publish`).send({}));
  const worldId = (await gm.ok(http().post('/worlds').send({ title: 'Мир', systemId, compendiumIds: [bookId], sheets }))).id as string;
  const roomId = (await gm.ok(http().post('/rooms').send({ worldId, title: 'Стол' }))).id as string;
  await player.ok(http().post(`/rooms/${roomId}/join`).send({}));
  const rooms = app.get(RoomsService);
  type Who = typeof gm;
  const state = (by: Who): Promise<RoomState> => by.ok(http().get(`/rooms/${roomId}`));
  const page = (by: Who, before: number) => by.ok(http().get(`/rooms/${roomId}/log?before=${before}`)) as Promise<{ log: LogEntry[]; more: boolean }>;
  const insert = db.raw.prepare('INSERT INTO log_entries (id, room_id, at, text, lines, seq, hidden) VALUES (?, ?, ?, ?, NULL, ?, ?)');
  let seq = 0;
  const fill = (start: number, count: number, label: string, stepMs = 60000, secret = -1) => {
    for (let at = 0; at < count; at += 1) {
      insert.run(`${label}-${at}`, roomId, new Date(start + at * stepMs).toISOString(), at === secret ? 'тайная строка' : `${label} ${at}`, seq, at === secret ? 1 : 0);
      seq += 1;
    }
  };
  return { app, db, http, rooms, gm, player, roomId, clock, state, page, fill, close: async () => { await app.close(); db.close(); } };
}

const texts = (log: { text: string }[]) => log.map(line => line.text);

describe('журнал по сессиям', () => {
  it('константы схемы: шесть часов и пол в тридцать строк', () => {
    expect([api.SESSION_GAP_HOURS, api.SESSION_FLOOR]).toEqual([6, 30]);
  });

  it('три вечера: при входе только последний, его первая строка открывает сессию; страница старого отдаёт ровно предыдущий вечер', async () => {
    const s = await stand();
    s.fill(EVENING, 40, 'первый');
    s.fill(EVENING + 20 * HOUR, 45, 'второй', 60000, 5);
    s.fill(EVENING + 50 * HOUR, 35, 'третий');
    const state = await s.state(s.player);
    expect(texts(state.log)).toEqual(Array.from({ length: 35 }, (_, at) => `третий ${at}`));
    expect(state.log[0]!.opens).toBe(true);
    expect(state.log.slice(1).some(line => line.opens)).toBe(false);
    expect(state.logMore).toBe(true);

    const second = await s.page(s.player, state.log[0]!.seq!);
    expect(second.log).toHaveLength(45);
    expect(second.log[0]!.text).toBe('второй 0');
    expect(second.log[0]!.opens).toBe(true);
    expect(second.log.at(-1)!.text).toBe('второй 44');
    expect(second.log.slice(1).some(line => line.opens)).toBe(false);
    expect(second.more).toBe(true);
    expect(texts(second.log)).not.toContain('тайная строка');
    expect(second.log[5]).toMatchObject({ hidden: true });
    expect(second.log[5]!.text).not.toBe('тайная строка');

    const first = await s.page(s.player, second.log[0]!.seq!);
    expect(texts(first.log)).toEqual(Array.from({ length: 40 }, (_, at) => `первый ${at}`));
    expect(first.log[0]!.opens).toBe(true);
    expect(first.more).toBe(false);

    const forGm = await s.page(s.gm, state.log[0]!.seq!);
    expect(texts(forGm.log)).toContain('тайная строка');
    await s.close();
  });

  it('перерыв ровно в шесть часов открывает сессию, чуть меньше — нет', async () => {
    const s = await stand();
    s.fill(EVENING, 1, 'а');
    s.fill(EVENING + 6 * HOUR - 1000, 1, 'б');
    s.fill(EVENING + 12 * HOUR - 1000, 1, 'в');
    const all = (await s.state(s.gm)).log;
    expect(all.map(line => Boolean(line.opens))).toEqual([true, false, true]);
    await s.close();
  });

  it('тайная строка, открывающая сессию, остаётся тайной и границу сессии не теряет', async () => {
    const s = await stand();
    s.fill(EVENING, 3, 'первый');
    s.fill(EVENING + 20 * HOUR, 4, 'второй', 60000, 0);
    const forPlayer = (await s.state(s.player)).log;
    expect(forPlayer.map(line => Boolean(line.opens))).toEqual([true, false, false, true, false, false, false]);
    expect(forPlayer[3]).toMatchObject({ hidden: true, opens: true });
    expect(texts(forPlayer)).not.toContain('тайная строка');
    const forGm = (await s.state(s.gm)).log;
    expect(forGm[3]).toMatchObject({ text: 'тайная строка', opens: true });
    await s.close();
  });

  it('короткая последняя сессия добирается предыдущими до тридцати строк, границы сессий помечены', async () => {
    const s = await stand();
    s.fill(EVENING, 50, 'давно');
    s.fill(EVENING + 30 * HOUR, 20, 'средний');
    s.fill(EVENING + 60 * HOUR, 5, 'свежий');
    const state = await s.state(s.player);
    expect(state.log).toHaveLength(api.SESSION_FLOOR);
    expect(state.log[0]!.text).toBe('давно 45');
    expect(state.log.filter(line => line.opens).map(line => line.text)).toEqual(['средний 0', 'свежий 0']);
    expect(texts(state.log).slice(-5)).toEqual(Array.from({ length: 5 }, (_, at) => `свежий ${at}`));
    expect(state.logMore).toBe(true);
    await s.close();
  });

  it('вся история короче пола отдаётся целиком, logMore нет', async () => {
    const s = await stand();
    s.fill(EVENING, 3, 'а');
    s.fill(EVENING + 20 * HOUR, 2, 'б');
    const state = await s.state(s.player);
    expect(state.log).toHaveLength(5);
    expect(state.logMore).toBeUndefined();
    await s.close();
  });

  it('сессия длиннее предела отдаётся кусками без потерь и повторов', async () => {
    const s = await stand();
    s.fill(EVENING, 10, 'до');
    s.fill(EVENING + 30 * HOUR, 450, 'длинная', 1000);
    const state = await s.state(s.player);
    expect(state.log).toHaveLength(200);
    expect(state.log[0]!.text).toBe('длинная 250');
    expect(state.log.some(line => line.opens)).toBe(false);
    const seen: string[] = texts(state.log);
    let before = state.log[0]!.seq!;
    const chunks: number[] = [];
    for (let round = 0; round < 5; round += 1) {
      const got = await s.page(s.player, before);
      chunks.push(got.log.length);
      seen.unshift(...texts(got.log));
      before = got.log[0]!.seq!;
      if (!got.more) break;
    }
    expect(chunks).toEqual([200, 50, 10]);
    expect(seen).toEqual([...Array.from({ length: 10 }, (_, at) => `до ${at}`), ...Array.from({ length: 450 }, (_, at) => `длинная ${at}`)]);
    expect(new Set(seen).size).toBe(460);
    await s.close();
  });

  it('строки, которые пишет сам стол, получают пометку по часам: после перерыва — открывает, внутри вечера — нет', async () => {
    const s = await stand();
    await s.rooms.claimSheet(s.player.id, s.roomId, 'arven');
    const swing = async () => {
      let res = await s.player.call(s.http().post(`/rooms/${s.roomId}/act`).send({ roomId: s.roomId, actionId: 'longsword:0', fromId: 'arven', toIds: ['ogre'] }));
      for (let round = 0; round < 12 && res.body.pending; round += 1) {
        res = await s.player.call(s.http().post(`/rooms/${s.roomId}/answer`).send({ roomId: s.roomId, pendingId: res.body.pending.id, chosen: [] }));
      }
      expect(res.status).toBeLessThan(300);
    };
    await swing();
    s.clock.at = EVENING + HOUR;
    await swing();
    s.clock.at = EVENING + 10 * HOUR;
    await swing();
    const log = (await s.state(s.gm)).log;
    const marks = log.map(line => Boolean(line.opens));
    expect(marks[0]).toBe(true);
    const third = log.findIndex(line => line.at === new Date(EVENING + 10 * HOUR).toISOString());
    expect(third).toBeGreaterThan(0);
    expect(marks[third]).toBe(true);
    expect(marks.filter(Boolean)).toHaveLength(2);
    await s.close();
  });
});

describe('отказ от реакции', () => {
  it('игрок отказался от предложенной реакции: строка отказа его словами стоит после строки «стол ждёт решения» и до итога действия, и она одна', async () => {
    const s = await stand(sliceWorld());
    const { rooms } = s;
    const state = await s.state(s.gm);
    const [arven, mirra] = state.sheets;
    await rooms.setValue(s.gm.id, s.roomId, arven!.id, 'inspiration', 1);
    await rooms.setBelonging(s.gm.id, s.roomId, arven!.id, 'effects', 'inspire', true);
    const before = (await s.state(s.gm)).log.length;
    const paused = await s.gm.ok(s.http().post(`/rooms/${s.roomId}/act`).send({ roomId: s.roomId, actionId: 'longsword-item:0', fromId: arven!.id, toIds: [mirra!.id] }));
    expect(paused.pending).toBeTruthy();
    const asked = (await s.state(s.gm)).log.slice(before);
    const answered = await s.gm.ok(s.http().post(`/rooms/${s.roomId}/answer`).send({ roomId: s.roomId, pendingId: paused.pending.id, chosen: [] }));
    expect(answered.pending).toBeNull();
    const all = (await s.state(s.gm)).log.slice(before);
    const lines = texts(all);
    const skip = lines.findIndex(line => line.includes(`${arven!.name} пропускает реакцию`));
    expect(skip, lines.join('\n')).toBeGreaterThanOrEqual(0);
    expect(lines.filter(line => line.includes('пропускает реакцию'))).toHaveLength(1);
    expect(asked.map(line => line.text).some(line => line.includes('пропускает'))).toBe(false);
    const waiting = lines.findIndex(line => line.includes('ждёт решения'));
    const outcome = lines.findIndex(line => line.includes('Проверка (Атака)'));
    expect(waiting, lines.join('\n')).toBeGreaterThanOrEqual(0);
    expect(outcome, lines.join('\n')).toBeGreaterThanOrEqual(0);
    expect(skip).toBeGreaterThan(waiting);
    expect(skip).toBeLessThan(outcome);
    await s.close();
  });
});
