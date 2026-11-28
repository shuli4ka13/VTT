import { describe, it, expect } from 'vitest';
import request from 'supertest';
import { Test } from '@nestjs/testing';
import { WsAdapter } from '@nestjs/platform-ws';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import type { JournalEntry, RoomDelta, RoomState } from '@vtt/schema';
import { availableActions, flattenSystem, isDesk } from '@vtt/engine';
import { allowBigWorlds } from '../src/common/body-limit.ts';
import { AppModule } from '../src/app.module.ts';
import { openDatabase } from '../src/db/db.ts';
import { RoomsService } from '../src/rooms/rooms.service.ts';

type World = { system: any; compendium: any; sheets: any[] };

const dnd = (): World => JSON.parse(readFileSync(fileURLToPath(new URL('../../../samples/dnd5e.world.json', import.meta.url)), 'utf8'));

async function stand(die: (sides: number) => number, world: World = dnd()) {
  const db = openDatabase(':memory:');
  let idAt = 0;
  const ref = await Test.createTestingModule({
    imports: [AppModule.create({ database: db, now: () => '2026-11-28T00:00:00.000Z', newId: () => `id-${++idAt}`, die })],
  }).compile();
  const app = ref.createNestApplication({ bodyParser: false });
  allowBigWorlds(app);
  app.useWebSocketAdapter(new WsAdapter(app));
  await app.init();
  await app.listen(0, '127.0.0.1');

  const http = () => request(app.getHttpServer());
  const user = async (name: string) => {
    const login = await http().post('/auth/login').send({ name });
    const token = login.body.token as string;
    const call = (r: request.Test) => r.set('Authorization', `Bearer ${token}`);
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

  const solo = async (sheetId: string, who = player) => {
    const made = await who.ok(http().post('/rooms').send({ worldId, title: sheetId, solo: { sheetId } }));
    const roomId = made.id as string;
    const act = (actionId: string, toIds: string[], inputs?: Record<string, unknown>, by = who) =>
      by.call(http().post(`/rooms/${roomId}/act`).send({ roomId, actionId, fromId: sheetId, toIds, ...(inputs ? { inputs } : {}) }));
    const answer = (pendingId: string, chosen: string[], by = who) => by.call(http().post(`/rooms/${roomId}/answer`).send({ roomId, pendingId, chosen }));
    const cancel = (pendingId: string, by = who) => by.call(http().post(`/rooms/${roomId}/cancel`).send({ roomId, pendingId }));
    const state = (by = who): Promise<RoomState> => by.ok(http().get(`/rooms/${roomId}`));
    const journal = (by = who): Promise<JournalEntry[]> => by.ok(http().get(`/rooms/${roomId}/journal`));
    return { made, roomId, sheetId, act, answer, cancel, state, journal };
  };
  return { app, http, gm, player, worldId, solo, close: async () => { await app.close(); db.close(); } };
}

const queued = (d20: number[], rest = 4) => (sides: number): number => (sides === 20 && d20.length ? d20.shift()! : Math.min(rest, sides));

const told = (state: RoomState): string => state.log.map(line => line.text).join(' | ');

describe('лист без стола: личная комната', () => {
  it('заводится игроком из листа мира: он игрок со своим листом, ведущего нет, плата — на доверии', async () => {
    const s = await stand(queued([]));
    const mine = await s.solo('arven');
    expect(mine.made).toMatchObject({ solo: true, gm: false, memberCount: 1 });
    const state = await mine.state();
    expect(state.solo).toBe(true);
    expect(state.members).toEqual([expect.objectContaining({ userId: s.player.id, role: 'player', sheetId: 'arven' })]);
    expect(state.sheets.filter(sheet => !isDesk(sheet)).map(sheet => sheet.id)).toEqual(['arven']);
    expect(state.rules).toEqual({ payment: 'trust' });
    await s.close();
  });

  it('чужой не видит её в списке, не входит, не читает ни лист, ни журнал, не ходит', async () => {
    const s = await stand(queued([]));
    const mine = await s.solo('arven');
    const listed = await s.gm.ok(s.http().get('/rooms'));
    expect(listed.map((room: { id: string }) => room.id)).not.toContain(mine.roomId);
    expect((await s.player.ok(s.http().get('/rooms'))).map((room: { id: string }) => room.id)).toContain(mine.roomId);
    expect((await s.gm.call(s.http().post(`/rooms/${mine.roomId}/join`))).status).toBe(403);
    expect((await s.gm.call(s.http().get(`/rooms/${mine.roomId}`))).status).toBe(403);
    expect((await s.gm.call(s.http().get(`/rooms/${mine.roomId}/journal`))).status).toBe(403);
    expect((await mine.act('longsword:0', ['~nobody'], undefined, s.gm)).status).toBe(403);
    expect((await mine.state()).members).toHaveLength(1);
    await s.close();
  });

  it('атака без цели: «Попал?» спрашивают у владельца, после «попал» — урон, который лёг бы на цель; на двадцатке вопроса нет', async () => {
    const s = await stand(queued([10, 20]));
    const mine = await s.solo('arven');
    let first = await mine.act('longsword:0', ['~nobody']);
    expect(first.status).toBeLessThan(300);
    while ((first.body as RoomDelta).pending?.stage === 'seen') {
      expect((first.body as RoomDelta).pending!.sheetId).toBe('arven');
      first = await mine.answer((first.body as RoomDelta).pending!.id, []);
    }
    const pending = (first.body as RoomDelta).pending!;
    expect(pending).toMatchObject({ sheetId: 'arven', stage: 'step', one: true });
    expect(pending.question).toContain('Попал?');
    expect(pending.preview.join(' | ')).toMatch(/бросок: выпало 10/);
    expect(pending.preview.join(' | ')).not.toMatch(/brosok/);
    const yes = pending.options[0]!.id;
    let after = await mine.answer(pending.id, [yes]);
    expect(after.status).toBeLessThan(300);
    const stages: string[] = [];
    const drain = async (res: request.Response): Promise<request.Response> => {
      let now = res;
      while ((now.body as RoomDelta).pending) {
        const waiting = (now.body as RoomDelta).pending!;
        expect(waiting.sheetId).toBe('arven');
        stages.push(waiting.stage);
        now = await mine.answer(waiting.id, []);
        expect(now.status).toBeLessThan(300);
      }
      return now;
    };
    after = await drain(after);
    expect(told(await mine.state())).toContain('на цель легло бы');

    stages.length = 0;
    await drain(await mine.act('longsword:0', ['~nobody']));
    expect(stages, 'на двадцатке «Попал?» не спрашивают').not.toContain('step');
    expect(told(await mine.state())).toContain('на кости 20');
    expect(JSON.stringify((await mine.state()).sheets)).not.toContain('~nobody');
    await s.close();
  });

  it('не хватает платы — спрашивают владельца, а не стол; «да» проводит действие на доверии', async () => {
    const world = dnd();
    const mirra = world.sheets.find(sheet => sheet.id === 'mirra');
    mirra.values = { ...mirra.values, 'slots.3.left': 0 };
    const s = await stand(queued([]), world);
    const mine = await s.solo('mirra');
    const asked = await mine.act('fireball:0', ['~nobody'], { slot: 3 });
    expect(asked.status).toBeLessThan(300);
    const pending = (asked.body as RoomDelta).pending!;
    expect(pending).toMatchObject({ sheetId: 'mirra', stage: 'cost' });
    const done = await mine.answer(pending.id, [pending.options[0]!.id]);
    expect(done.status).toBeLessThan(300);
    expect(told(await mine.state())).toContain('на доверии');
    await s.close();
  });

  it('владелец отменяет своё ожидающее действие; в журнале нет слова «ведущий»', async () => {
    const s = await stand(queued([10]));
    const mine = await s.solo('arven');
    const before = JSON.stringify((await mine.state()).sheets);
    const pending = ((await mine.act('longsword:0', ['~nobody'])).body as RoomDelta).pending!;
    expect(pending.sheetId).toBe('arven');
    const cancelled = await mine.cancel(pending.id);
    expect(cancelled.status).toBeLessThan(300);
    const state = await mine.state();
    expect(state.pending ?? null).toBeNull();
    expect(JSON.stringify(state.sheets)).toBe(before);
    expect(told(state)).toContain('Действие отменено');
    expect(told(state)).not.toMatch(/ведущий|стол ждёт/i);
    await s.close();
  });

  it('цель — только свой лист или никто: лист-стол и чужой ключ отвергаются; «без платы» владельцу не положено', async () => {
    const s = await stand(queued([]));
    const mine = await s.solo('arven');
    const desk = (await mine.state()).sheets.find(sheet => isDesk(sheet))!;
    const atDesk = await mine.act('longsword:0', [desk.id]);
    expect(atDesk.status).toBe(403);
    expect(atDesk.body.message).toContain('на себя или без цели');
    expect((await mine.act('longsword:0', ['orc'])).status).toBe(403);
    const free = await s.player.call(s.http().post(`/rooms/${mine.roomId}/act`).send({ roomId: mine.roomId, actionId: 'longsword:0', fromId: 'arven', toIds: ['~nobody'], waive: true }));
    expect(free.status).toBe(403);
    await s.close();
  });

  it('повтор по журналу листа с теми же костями даёт те же листы и строки', async () => {
    const seeded = (seed: number) => (sides: number): number => { seed = (seed * 1103515245 + 12345) % 2147483648; return 1 + (seed % sides); };
    const run = async (die: (sides: number) => number, script?: JournalEntry[]) => {
      const s = await stand(die);
      const mine = await s.solo('sil');
      const settle = async (res: request.Response): Promise<void> => {
        let delta = res.body as RoomDelta;
        while (delta.pending) delta = (await mine.answer(delta.pending.id, delta.pending.one ? [delta.pending.options[0]!.id] : [])).body as RoomDelta;
      };
      if (script) {
        for (const entry of script) {
          const input = JSON.parse(JSON.stringify(entry.input).split(script.room).join(mine.roomId)) as Record<string, never>;
          if (entry.op === 'act') await s.player.ok(s.http().post(`/rooms/${mine.roomId}/act`).send(input));
          else if (entry.op === 'answer') {
            const pendingId = (await mine.state()).pending!.id;
            await s.player.ok(s.http().post(`/rooms/${mine.roomId}/answer`).send({ ...input, pendingId }));
          }
        }
      } else {
        for (const [actionId, to] of [['rapier:0', '~nobody'], ['rapier:0', '~nobody'], ['+rest_short', null], ['rapier:0', '~nobody']] as const) {
          const res = await mine.act(actionId, to ? [to] : []);
          expect(res.status, `${actionId}: ${JSON.stringify(res.body)}`).toBeLessThan(300);
          await settle(res);
        }
      }
      const out = { journal: await mine.journal(), state: await mine.state(), room: mine.roomId };
      await s.close();
      return out;
    };
    const first = await run(seeded(20261128));
    expect(first.journal.some(entry => entry.op === 'answer'), 'в журнале есть ответ на вопрос').toBe(true);
    const tape = first.journal.flatMap(entry => entry.dice);
    let at = 0;
    const script = Object.assign(first.journal.filter(entry => entry.op === 'act' || entry.op === 'answer'), { room: first.room });
    const second = await run(() => {
      if (at >= tape.length) throw new Error('кость бросили сверх журнала');
      return tape[at++]!;
    }, script as never);
    expect(at, 'все кости журнала израсходованы').toBe(tape.length);
    const norm = (value: unknown, room: string) => JSON.stringify(value).split(room).join('ROOM');
    expect(norm(second.state.sheets, second.room)).toBe(norm(first.state.sheets, first.room));
    expect(second.state.log.map(line => line.text)).toEqual(first.state.log.map(line => line.text));
    expect(second.journal.map(entry => [entry.op, entry.dice])).toEqual(first.journal.map(entry => [entry.op, entry.dice]));
  });

  it('каждое действие каждого листа образца проходит от имени владельца: ни одного отказа в правах и ни одного вопроса не тому', async () => {
    const world = dnd();
    const system = flattenSystem(world.system);
    const refused: string[] = [];
    for (const sheet of world.sheets.filter(one => !isDesk(one))) {
      const s = await stand(queued([], 3), dnd());
      const mine = await s.solo(sheet.id);
      const actions = availableActions(sheet, { system, compendium: world.compendium });
      for (const action of actions) {
        for (const toIds of action.manual ? [[]] : [['~nobody'], [sheet.id]]) {
          let res = await mine.act(action.id, toIds);
          for (let guard = 0; guard < 12 && res.status < 300 && (res.body as RoomDelta).pending; guard += 1) {
            const pending = (res.body as RoomDelta).pending!;
            res = await mine.answer(pending.id, pending.one ? [pending.options[0]!.id] : []);
          }
          if (res.status === 403 || res.status >= 500) refused.push(`${sheet.id} ${action.id} → ${toIds.join(',') || '—'}: ${res.status} ${JSON.stringify(res.body.message)}`);
          const left = (await mine.state()).pending;
          if (left) {
            refused.push(`${sheet.id} ${action.id}: вопрос остался — ${left.question}`);
            await mine.cancel(left.id);
          }
        }
      }
      await s.close();
    }
    expect(refused).toEqual([]);
  }, 180_000);
});

describe('лист без стола: чего владельцу не положено', () => {
  it('второй лист не завести, закреплённый не сменить, свой лист по одному не убрать — только весь лист без стола целиком', async () => {
    const s = await stand(queued([]));
    const mine = await s.solo('arven');
    const rooms = s.app.get(RoomsService);
    await expect(rooms.createSheet(s.player.id, mine.roomId, 'Второй')).rejects.toThrow(/лист без стола один/);
    await expect(rooms.claimSheet(s.player.id, mine.roomId, null)).rejects.toThrow(/другого здесь не выбрать/);
    await expect(rooms.dropSheet(s.player.id, mine.roomId, 'arven')).rejects.toThrow(/убирают его целиком/);
    expect((await mine.state()).sheets.filter(sheet => !isDesk(sheet))).toHaveLength(1);
    expect((await s.player.call(s.http().delete(`/rooms/${mine.roomId}`))).status).toBeLessThan(300);
    expect((await s.player.ok(s.http().get('/rooms'))).map((room: { id: string }) => room.id)).not.toContain(mine.roomId);
    await s.close();
  });

  it('правила стола, бой, отдых стола, тайный бросок и поле листа-стола остаются закрыты', async () => {
    const s = await stand(queued([]));
    const mine = await s.solo('arven');
    const rooms = s.app.get(RoomsService);
    const desk = (await mine.state()).sheets.find(sheet => isDesk(sheet))!;
    await expect(rooms.setRules(s.player.id, mine.roomId, { payment: 'strict' })).rejects.toThrow();
    await expect(rooms.turn(s.player.id, { roomId: mine.roomId, op: 'start', order: ['arven'] })).rejects.toThrow();
    await expect(rooms.turn(s.player.id, { roomId: mine.roomId, op: 'long-rest' })).rejects.toThrow();
    await expect(rooms.rollField(s.player.id, mine.roomId, 'arven', 'abilities.sila.check', true)).rejects.toThrow(/втайне/);
    await expect(rooms.setBelonging(s.player.id, mine.roomId, desk.id, 'effects', 'prone', true)).rejects.toThrow();
    expect((await mine.state()).rules).toEqual({ payment: 'trust' });
    await s.close();
  });

  it('чужой не отвечает на вопрос и не отменяет действие; по каналу в лист не войти', async () => {
    const s = await stand(queued([10]));
    const mine = await s.solo('arven');
    const pending = ((await mine.act('longsword:0', ['~nobody'])).body as RoomDelta).pending!;
    expect((await mine.answer(pending.id, [], s.gm)).status).toBe(403);
    expect((await mine.cancel(pending.id, s.gm)).status).toBe(403);
    const rooms = s.app.get(RoomsService);
    await expect(rooms.join(s.gm.id, mine.roomId)).rejects.toThrow(/чужой лист/);
    await s.close();
  });

  it('режим «все ведущие» на стенде владельца личного листа ведущим не делает', async () => {
    process.env.VTT_OPEN_TABLE = '1';
    try {
      const s = await stand(queued([]));
      const mine = await s.solo('arven');
      expect((await mine.state()).members[0]!.role).toBe('player');
      expect((await s.player.ok(s.http().get('/rooms'))).find((room: { id: string }) => room.id === mine.roomId)).toMatchObject({ solo: true, gm: false });
      const free = await s.player.call(s.http().post(`/rooms/${mine.roomId}/act`).send({ roomId: mine.roomId, actionId: 'longsword:0', fromId: 'arven', toIds: ['~nobody'], waive: true }));
      expect(free.status).toBe(403);
      await s.close();
    } finally {
      delete process.env.VTT_OPEN_TABLE;
    }
  });
});

describe('облики листа', () => {
  const human = { id: 'human', label: 'Человек', token: 'https://pics.example/arven.png', art: 'https://pics.example/arven-art.png' };
  const cloak = { id: 'cloak', label: 'В плаще', art: 'https://pics.example/cloak.png' };

  it('владелец листа без стола задаёт облики и активный; чужой и кривая ссылка — отказ; ход ложится в журнал и переигрывается', async () => {
    const s = await stand(queued([]));
    const mine = await s.solo('arven');
    const rooms = s.app.get(RoomsService);
    await rooms.setSheetLooks(s.player.id, mine.roomId, 'arven', [human, cloak], 'cloak');
    const arven = async () => (await mine.state()).sheets.find(sheet => sheet.id === 'arven')!;
    expect(await arven()).toMatchObject({ looks: [human, cloak], look: 'cloak' });

    await expect(rooms.setSheetLooks(s.gm.id, mine.roomId, 'arven', [human])).rejects.toThrow();
    await expect(rooms.setSheetLooks(s.player.id, mine.roomId, 'arven', [{ id: 'x', label: 'Скрипт', token: 'javascript:alert(1)' }])).rejects.toThrow(/не ссылка/);
    await expect(rooms.setSheetLooks(s.player.id, mine.roomId, 'arven', [human], 'cloak')).rejects.toThrow(/нет среди обликов/);
    expect(await arven()).toMatchObject({ looks: [human, cloak], look: 'cloak' });

    await rooms.setSheetLooks(s.player.id, mine.roomId, 'arven', [cloak, human]);
    expect((await arven()).look, 'активный стал первым — ключ снят').toBeUndefined();
    expect((await arven()).looks).toEqual([cloak, human]);

    const written = (await mine.journal()).filter(entry => entry.op === 'look');
    expect(written.map(entry => entry.input)).toEqual([
      { sheetId: 'arven', looks: [human, cloak], look: 'cloak' },
      { sheetId: 'arven', looks: [cloak, human] },
    ]);

    const again = await s.solo('arven');
    for (const entry of written) {
      const input = entry.input as { sheetId: string; looks: typeof human[]; look?: string };
      await rooms.setSheetLooks(s.player.id, again.roomId, input.sheetId, input.looks, input.look);
    }
    const replayed = (await again.state()).sheets.find(sheet => sheet.id === 'arven')!;
    expect(JSON.stringify(replayed)).toBe(JSON.stringify(await arven()));

    await rooms.setSheetLooks(s.player.id, mine.roomId, 'arven', []);
    expect(await arven()).not.toHaveProperty('looks');
    await s.close();
  });

  it('пока висит вопрос, облик не меняется и правила листа не обновляются', async () => {
    const s = await stand(queued([7, 3]));
    const mine = await s.solo('arven');
    const rooms = s.app.get(RoomsService);
    const res = await mine.act('longsword:0', ['~nobody']);
    expect((res.body as RoomDelta).pending, 'атака без цели ждёт ответа «Попал?»').toBeTruthy();
    await expect(rooms.setSheetLooks(s.player.id, mine.roomId, 'arven', [human])).rejects.toThrow(/ждёт/);
    await expect(rooms.upgrade(s.player.id, mine.roomId, 1), 'и на новую версию правил лист не переводится').rejects.toThrow(/ждёт ответа/);
    await s.close();
  });

  it('за столом облик меняют владелец листа и ведущий, чужой игрок — нет; лист с обликом приходит всем', async () => {
    const s = await stand(queued([]));
    const roomId = (await s.gm.ok(s.http().post('/rooms').send({ worldId: s.worldId, title: 'Стол' }))).id as string;
    const other = await s.http().post('/auth/login').send({ name: 'Второй' });
    const second = { id: other.body.userId as string, call: (r: request.Test) => r.set('Authorization', `Bearer ${other.body.token as string}`) };
    await s.player.ok(s.http().post(`/rooms/${roomId}/join`).send({}));
    await second.call(s.http().post(`/rooms/${roomId}/join`).send({}));
    const rooms = s.app.get(RoomsService);
    await rooms.claimSheet(s.player.id, roomId, 'arven');
    await rooms.setSheetLooks(s.player.id, roomId, 'arven', [human]);
    await expect(rooms.setSheetLooks(second.id, roomId, 'arven', [cloak])).rejects.toThrow();
    await rooms.setSheetLooks(s.gm.id, roomId, 'arven', [human, cloak], 'cloak');
    const seen = (await second.call(s.http().get(`/rooms/${roomId}`))).body as RoomState;
    expect(seen.sheets.find(sheet => sheet.id === 'arven')).toMatchObject({ looks: [human, cloak], look: 'cloak' });
    await s.close();
  });
});

describe('лист без стола: откуда берётся лист', () => {
  it('мир отдаёт готовые листы и типы; лист из группы приходит без группы; новый лист — по типу или без него; оба сразу — отказ', async () => {
    const blades = (): World => JSON.parse(readFileSync(fileURLToPath(new URL('../../../samples/blades.world.json', import.meta.url)), 'utf8'));
    const world = blades();
    const grouped = world.sheets.find(sheet => sheet.group);
    expect(Boolean(grouped), 'в образце есть лист в группе').toBe(true);
    const s = await stand(queued([], 3), world);
    const offer = await s.player.ok(s.http().get(`/worlds/${s.worldId}/sheets`));
    expect(offer.sheets.map((sheet: { id: string }) => sheet.id)).toContain(grouped.id);
    expect(offer.sheets.map((sheet: { id: string }) => sheet.id)).not.toContain(grouped.group);

    const mine = await s.solo(grouped.id);
    const own = (await mine.state()).sheets.find(sheet => sheet.id === grouped.id)!;
    expect(own.group).toBeUndefined();
    const refused: string[] = [];
    for (const action of availableActions(own, { system: flattenSystem(world.system), compendium: world.compendium })) {
      let res = await mine.act(action.id, action.manual ? [] : ['~nobody']);
      for (let guard = 0; guard < 12 && res.status < 300 && (res.body as RoomDelta).pending; guard += 1) {
        const pending = (res.body as RoomDelta).pending!;
        res = await mine.answer(pending.id, pending.one ? [pending.options[0]!.id] : []);
      }
      if (res.status === 403 || res.status >= 500) refused.push(`${action.id}: ${res.status} ${JSON.stringify(res.body.message)}`);
      const left = (await mine.state()).pending;
      if (left) await mine.cancel(left.id);
    }
    expect(refused).toEqual([]);
    const again = await s.player.call(s.http().post('/rooms').send({ worldId: s.worldId, title: 'Ещё раз', solo: { sheetId: grouped.id } }));
    expect(again.status).toBeLessThan(300);
    await s.close();
  }, 120_000);

  it('новый лист заводится по типу или без него; лист мира и тип сразу — отказ', async () => {
    const s = await stand(queued([]));
    const offer = await s.player.ok(s.http().get(`/worlds/${s.worldId}/sheets`));
    expect(offer.sheets.map((sheet: { id: string }) => sheet.id)).toEqual(expect.arrayContaining(['arven', 'mirra']));
    expect(offer.sheets.every((sheet: { id: string }) => sheet.id !== 'desk')).toBe(true);
    expect(offer.kinds.length).toBeGreaterThan(0);
    expect(offer.kinds.every((kind: { key: string; label: string }) => kind.label && kind.key !== 'desk')).toBe(true);
    const kind = offer.kinds[0].key as string;
    const typed = await s.player.ok(s.http().post('/rooms').send({ worldId: s.worldId, title: 'Новый', solo: { of: kind } }));
    const fresh = (await s.player.ok(s.http().get(`/rooms/${typed.id}`))) as RoomState;
    expect(fresh.sheets.find(sheet => !isDesk(sheet))).toMatchObject({ name: 'Новый', of: kind });
    expect(fresh.members[0]!.sheetId).toBe(fresh.sheets.find(sheet => !isDesk(sheet))!.id);
    const bare = await s.player.call(s.http().post('/rooms').send({ worldId: s.worldId, title: 'Без типа', solo: {} }));
    expect(bare.status).toBeLessThan(300);
    const both = await s.player.call(s.http().post('/rooms').send({ worldId: s.worldId, title: 'Оба', solo: { sheetId: 'arven', of: kind } }));
    expect(both.status).toBe(400);
    await s.close();
  });
});

describe('комната стола не ослаблена', () => {
  it('игрок за столом по-прежнему не действует без цели и не отменяет чужое ожидание', async () => {
    const s = await stand(queued([10]));
    const roomId = (await s.gm.ok(s.http().post('/rooms').send({ worldId: s.worldId, title: 'Стол' }))).id as string;
    await s.player.ok(s.http().post(`/rooms/${roomId}/join`));
    const blind = await s.player.call(s.http().post(`/rooms/${roomId}/act`).send({ roomId, actionId: 'longsword:0', fromId: 'arven', toIds: ['~nobody'] }));
    expect(blind.status).toBe(403);
    expect(blind.body.message).toContain('только ведущий');
    const asked = await s.gm.ok(s.http().post(`/rooms/${roomId}/act`).send({ roomId, actionId: 'longsword:0', fromId: 'arven', toIds: ['~nobody'] }));
    const cancel = await s.player.call(s.http().post(`/rooms/${roomId}/cancel`).send({ roomId, pendingId: asked.pending.id }));
    expect(cancel.status).toBe(403);
    const state = await s.gm.ok(s.http().get(`/rooms/${roomId}`));
    expect(state.solo).toBeUndefined();
    await s.close();
  });
});
