import { describe, it, expect } from 'vitest';
import request from 'supertest';
import { Test } from '@nestjs/testing';
import { WsAdapter } from '@nestjs/platform-ws';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import type { JournalEntry, RoomDelta, RoomState } from '@vtt/schema';
import { allowBigWorlds } from '../src/common/body-limit.ts';
import { AppModule } from '../src/app.module.ts';
import { openDatabase } from '../src/db/db.ts';
import { RoomsService } from '../src/rooms/rooms.service.ts';

const dnd = () => JSON.parse(readFileSync(fileURLToPath(new URL('../../../samples/dnd5e.world.json', import.meta.url)), 'utf8')) as { system: any; compendium: any; sheets: any[] };

const MARKS = /[-]/u;

async function stand() {
  const db = openDatabase(':memory:');
  let idAt = 0;
  const ref = await Test.createTestingModule({
    imports: [AppModule.create({ database: db, now: () => '2026-11-28T00:00:00.000Z', newId: () => `id-${++idAt}`, die: sides => (sides === 20 ? 17 : 4) })],
  }).compile();
  const app = ref.createNestApplication({ bodyParser: false });
  allowBigWorlds(app);
  app.useWebSocketAdapter(new WsAdapter(app));
  await app.init();
  const http = () => request(app.getHttpServer());
  const user = async (name: string) => {
    const login = await http().post('/auth/login').send({ name });
    const call = (r: request.Test) => r.set('Authorization', `Bearer ${login.body.token as string}`);
    const ok = async (r: request.Test) => { const res = await call(r); if (res.status >= 300) throw new Error(`${res.status} ${JSON.stringify(res.body)}`); return res.body; };
    return { id: login.body.userId as string, call, ok };
  };
  const gm = await user('Ведущий');
  const player = await user('Игрок');
  const novice = await user('Новичок');
  const { system, compendium, sheets } = dnd();
  const systemId = (await gm.ok(http().post('/systems').send({ title: system.name, system }))).id;
  const bookId = (await gm.ok(http().post('/compendiums').send({ title: 'Книга', systemId, compendium }))).id;
  await gm.ok(http().post(`/systems/${systemId}/publish`).send({}));
  await gm.ok(http().post(`/compendiums/${bookId}/publish`).send({}));
  const worldId = (await gm.ok(http().post('/worlds').send({ title: 'Мир', systemId, compendiumIds: [bookId], sheets }))).id as string;
  const roomId = (await gm.ok(http().post('/rooms').send({ worldId, title: 'Стол' }))).id as string;
  await player.ok(http().post(`/rooms/${roomId}/join`).send({}));
  await novice.ok(http().post(`/rooms/${roomId}/join`).send({}));
  const rooms = app.get(RoomsService);
  await rooms.claimSheet(player.id, roomId, 'arven');
  type Who = typeof gm;
  const state = (by: Who): Promise<RoomState> => by.ok(http().get(`/rooms/${roomId}`));
  const journal = (by: Who): Promise<JournalEntry[]> => by.ok(http().get(`/rooms/${roomId}/journal`));
  const act = (by: Who, toIds: string[]) => by.call(http().post(`/rooms/${roomId}/act`).send({ roomId, actionId: 'longsword:0', fromId: 'arven', toIds }));
  const strike = async (toId: string): Promise<RoomDelta[]> => {
    const got: RoomDelta[] = [];
    let res = await act(player, [toId]);
    for (let round = 0; round < 12; round += 1) {
      expect(res.status, JSON.stringify(res.body)).toBeLessThan(300);
      const delta = res.body as RoomDelta;
      got.push(delta);
      if (!delta.pending) return got;
      const answerer = delta.pending.sheetId === 'arven' ? player : gm;
      res = await answerer.call(http().post(`/rooms/${roomId}/answer`).send({ roomId, pendingId: delta.pending.id, chosen: [] }));
    }
    throw new Error('вопросы не кончаются');
  };
  const scene = { cast: [{ sheet: 'ogre', as: 'foe' as const }, { sheet: 'goblin', as: 'npc' as const }, { sheet: 'orc', as: 'foe' as const, hidden: true as const }, { sheet: 'doran', as: 'pc' as const }] };
  return { app, db, http, rooms, gm, player, novice, roomId, state, journal, act, strike, scene, close: async () => { await app.close(); db.close(); } };
}

describe('сцена стола и видимость здоровья', () => {
  it('без сцены всё как раньше: игрок видит хиты врага в листе и в строке журнала, сводки нет, пометок нет', async () => {
    const s = await stand();
    const deltas = await s.strike('ogre');
    const seen = await s.state(s.player);
    expect(seen).not.toHaveProperty('health');
    expect(seen).not.toHaveProperty('scene');
    expect(seen.sheets.map(sheet => sheet.id)).toContain('orc');
    expect(seen.sheets.find(sheet => sheet.id === 'ogre')!.values).toHaveProperty('hp_current');
    expect(seen.log.map(line => line.text).join('\n')).toMatch(/Хиты: 59 → \d+/);
    expect(JSON.stringify([deltas, seen, await s.journal(s.player), await s.state(s.gm)])).not.toMatch(MARKS);
    await s.close();
  });

  it('сторож: при явной сцене и «только слова» игроку не уходит ни одного числа хитов врага, а ступень уходит; ведущий видит числа; пометок нет ни у кого', async () => {
    const s = await stand();
    await s.rooms.setScene(s.gm.id, s.roomId, s.scene);
    const deltas = await s.strike('ogre');
    await s.rooms.setValue(s.gm.id, s.roomId, 'ogre', 'hp_current', 23);
    const mine = { state: await s.state(s.player), journal: await s.journal(s.player), deltas };
    const full = { state: await s.state(s.gm), journal: await s.journal(s.gm) };
    expect(JSON.stringify([mine, full])).not.toMatch(MARKS);

    const ogre = mine.state.sheets.find(sheet => sheet.id === 'ogre')!;
    expect(ogre.values).not.toHaveProperty('hp_current');
    expect(mine.state.health!.ogre).not.toHaveProperty('value');
    expect(mine.state.health!.ogre).not.toHaveProperty('max');
    expect(mine.state.health!.ogre!.step, 'ступень словами есть').toBeTruthy();
    expect(mine.state.health!.arven).toMatchObject({ value: 49, max: 49 });
    expect(deltas.at(-1)!.health!.ogre).not.toHaveProperty('value');

    const text = JSON.stringify(mine);
    expect(text, 'ни «было → стало», ни текущих хитов огра').not.toMatch(/59 → |→ 51|"hp_current":\s*(51|23)/);
    expect(mine.state.log.map(line => line.text).join('\n')).toContain('Хиты: меньше');
    const cards = (log: RoomState['log']) => log.flatMap(line => (line.card ? [line.card] : []));
    expect(cards(mine.state.log).some(card => card.rows.some(row => row.kind === 'roll')), 'разбор броска игроку приходит').toBe(true);
    expect(cards(mine.deltas.flatMap(delta => delta.log)).length, 'и в рассылке хода').toBeGreaterThan(0);
    expect(JSON.stringify(cards(mine.state.log)), 'в разборе закрытое — словом').toContain('Хиты: меньше');
    expect(JSON.stringify(cards(full.state.log)), 'ведущему — числом').toMatch(/Хиты: 59 → 51/);
    const set = mine.journal.find(entry => entry.op === 'set')!;
    expect(set.input, 'правка хитов врага ведущим — без значения').toEqual({ sheetId: 'ogre', tag: 'hp_current' });

    expect(full.state.log.map(line => line.text).join('\n')).toMatch(/Хиты: 59 → 51/);
    expect(full.state.sheets.find(sheet => sheet.id === 'ogre')!.values).toMatchObject({ hp_current: 23 });
    expect(full.state.health!.ogre).toMatchObject({ value: 23, max: 59 });
    expect((full.journal.find(entry => entry.op === 'set')!.input as { value: number }).value).toBe(23);

    expect(mine.state.log).toHaveLength(full.state.log.length);
    for (const [at, line] of mine.state.log.entries()) {
      const open = full.state.log[at]!.text;
      if (line.text !== open) expect(line.text, `строка ${at} отличается только закрытым куском`).toMatch(/Хиты/);
    }
    await s.close();
  });

  it('скрытый участник и лист из запаса игроку не приходят и для него не существуют; свободного персонажа новичок берёт, врага — нет', async () => {
    const s = await stand();
    await s.rooms.setScene(s.gm.id, s.roomId, s.scene);
    const mine = await s.state(s.player);
    expect(mine.sheets.map(sheet => sheet.id).sort()).toEqual(['arven', 'desk', 'doran', 'goblin', 'mirra', 'ogre'].filter(id => id !== 'mirra').sort());
    expect(mine.scene!.cast.map(entry => entry.sheet)).toEqual(['ogre', 'goblin', 'doran']);
    expect(Object.keys(mine.health!)).not.toContain('orc');
    expect((await s.state(s.gm)).sheets.map(sheet => sheet.id)).toContain('orc');

    const hidden = await s.act(s.player, ['orc']);
    const reserve = await s.act(s.player, ['sil']);
    const ghost = await s.act(s.player, ['ghost']);
    expect([hidden.status, reserve.status, ghost.status]).toEqual([404, 404, 404]);
    expect(String(hidden.body.message).replace('orc', 'X')).toBe(String(ghost.body.message).replace('ghost', 'X'));

    await expect(s.rooms.claimSheet(s.novice.id, s.roomId, 'orc')).rejects.toThrow(/нет листа «orc»/);
    await expect(s.rooms.claimSheet(s.novice.id, s.roomId, 'ogre')).rejects.toThrow(/играет ведущий/);
    await s.rooms.claimSheet(s.novice.id, s.roomId, 'doran');
    expect((await s.state(s.novice)).health!.doran, 'свой лист — числом').toHaveProperty('value');
    expect((await s.state(s.player)).health!.doran, 'союзник — числом по умолчанию').toHaveProperty('value');
    await s.close();
  });

  it('порядок хода и вопрос скрытого листа игроку не называют; игрок отпустил персонажа — тот остаётся свободным «для игрока»', async () => {
    const s = await stand();
    await s.rooms.setScene(s.gm.id, s.roomId, s.scene);
    await s.gm.ok(s.http().post(`/rooms/${s.roomId}/turn`).send({ roomId: s.roomId, op: 'start', order: ['arven', 'orc', 'ogre'] }));
    const mine = await s.state(s.player);
    const full = await s.state(s.gm);
    expect(full.clock!.order).toContain('orc');
    expect(mine.clock!.order).toEqual(full.clock!.order.filter(id => id !== 'orc'));
    expect(Object.keys(mine.clock!.scores ?? {})).not.toContain('orc');
    expect(JSON.stringify(mine)).not.toContain('"orc"');

    const sight = s.rooms.sight(s.roomId, s.player.id);
    const { seenBy, placesSeen } = await import('../src/rooms/visibility.ts');
    expect(placesSeen({ orc: { x: 1, y: 1 }, ogre: { x: 2, y: 2 }, sil: { x: 3, y: 3 } }, sight)).toEqual({ ogre: { x: 2, y: 2 } });
    expect(placesSeen({ orc: { x: 1, y: 1 } }, s.rooms.sight(s.roomId, s.gm.id))).toEqual({ orc: { x: 1, y: 1 } });
    const asked = { id: 'q', sheetId: 'orc', stage: 'target' as const, question: 'Орк-воин: парировать?', options: [{ id: 'yes', label: 'да' }], preview: ['бросок 17'] };
    const veiled = seenBy({ roomId: s.roomId, sheets: [], log: [], pending: asked }, sight).pending!;
    expect(veiled).toMatchObject({ sheetId: '', options: [], preview: [], hidden: true });
    expect(veiled.question).not.toMatch(/Орк/);
    expect(seenBy({ roomId: s.roomId, sheets: [], log: [], pending: { ...asked, sheetId: 'ogre' } }, sight).pending!.question).toBe('Орк-воин: парировать?');
    expect(seenBy({ roomId: s.roomId, sheets: [], log: [], gone: ['goblin'] }, sight).gone, 'убранный лист клиент должен убрать у себя').toEqual(['goblin']);
    const played = [
      { id: '1', fx: 'hit', from: 'orc', to: ['arven'] },
      { id: '2', fx: 'miss', from: 'arven', to: ['orc', 'ogre'] },
      { id: '3', fx: 'crit', from: 'orc', to: ['orc'] },
      { id: '4', fx: 'heal', from: 'ogre', to: ['arven'], hidden: true },
      { id: '5', fx: 'crit', from: 'arven', to: ['orc'] },
      { id: '6', fx: 'aura', from: 'arven', to: [] },
    ];
    expect(seenBy({ roomId: s.roomId, sheets: [], log: [], shows: played }, sight).shows, 'скрытый лист вычеркнут; скрытый ход, показ целиком о скрытом и показ, у которого скрыты все цели, — не уходят').toEqual([
      { id: '1', fx: 'hit', from: null, to: ['arven'] },
      { id: '2', fx: 'miss', from: 'arven', to: ['ogre'] },
      { id: '6', fx: 'aura', from: 'arven', to: [] },
    ]);
    expect(seenBy({ roomId: s.roomId, sheets: [], log: [], shows: played }, s.rooms.sight(s.roomId, s.gm.id)).shows).toEqual(played);

    await s.rooms.setScene(s.gm.id, s.roomId, { cast: s.scene.cast.filter(entry => entry.sheet !== 'doran') });
    await s.gm.ok(s.http().post(`/rooms/${s.roomId}/turn`).send({ roomId: s.roomId, op: 'stop' }));
    await s.rooms.claimSheet(s.player.id, s.roomId, null);
    const cast = (await s.state(s.gm)).scene!.cast;
    expect(cast.find(entry => entry.sheet === 'arven'), 'отпущенный лист партии не уходит в запас').toEqual({ sheet: 'arven', as: 'pc' });
    await s.rooms.claimSheet(s.novice.id, s.roomId, 'arven');
    await s.close();
  });

  it('по каналу стола: место скрытой фишки игроку не приходит; смена настройки здоровья приходит без перезахода', async () => {
    const s = await stand();
    await s.rooms.setScene(s.gm.id, s.roomId, s.scene);
    const { WebSocket } = await import('ws');
    await s.app.listen(0, '127.0.0.1');
    const port = (s.app.getHttpServer().address() as { port: number }).port;
    const open = async (who: { id: string }, token: string) => {
      const socket = new WebSocket(`ws://127.0.0.1:${port}/ws`);
      const got: any[] = [];
      socket.on('message', raw => { const message = JSON.parse(String(raw)); got.push(message.data ?? message); });
      await new Promise(resolve => socket.on('open', resolve));
      socket.send(JSON.stringify({ event: 'room:join', data: { roomId: s.roomId, token } }));
      const until = async (test: (message: any) => boolean) => {
        for (let round = 0; round < 100; round += 1) {
          const found = got.find(test);
          if (found) return found;
          await new Promise(resolve => setTimeout(resolve, 20));
        }
        throw new Error(`не дождались сообщения для ${who.id}: ${got.map(one => one.type).join(', ')}`);
      };
      return { socket, got, until };
    };
    const tokenOf = async (name: string) => ((await s.http().post('/auth/login').send({ name })).body.token as string);
    const mine = await open(s.player, await tokenOf('Игрок'));
    const lead = await open(s.gm, await tokenOf('Ведущий'));
    await mine.until(message => message.type === 'room:state');
    await lead.until(message => message.type === 'room:state');
    const hasGrid = Boolean((await s.state(s.gm)).system.grid);
    if (hasGrid) {
      lead.socket.send(JSON.stringify({ event: 'piece:place', data: { roomId: s.roomId, sheetId: 'orc', at: { x: 1, y: 1 } } }));
      const places = await mine.until(message => message.type === 'room:places');
      expect(places.places).not.toHaveProperty('orc');
      expect((await lead.until(message => message.type === 'room:places')).places).toHaveProperty('orc');
    }
    mine.got.length = 0;
    lead.got.length = 0;
    lead.socket.send(JSON.stringify({ event: 'room:rules', data: { roomId: s.roomId, rules: { health: { foe: ['number'] } } } }));
    const fresh = await mine.until(message => message.type === 'room:state');
    await lead.until(message => message.type === 'room:state');
    expect(fresh.state.health.ogre).toMatchObject({ value: 59, max: 59 });
    expect(fresh.state.sheets.find((sheet: { id: string }) => sheet.id === 'ogre').values).toHaveProperty('hp_current');
    mine.got.length = 0;
    lead.got.length = 0;
    const backdrop = { list: [{ id: 'logovo', label: 'Логово предателя', art: 'https://example.org/lair.jpg' }], now: 'logovo' };
    lead.socket.send(JSON.stringify({ event: 'room:backdrop', data: { roomId: s.roomId, backdrop } }));
    const painted = await mine.until(message => message.type === 'room:state');
    expect(painted.state.backdrop).toEqual({ art: 'https://example.org/lair.jpg' });
    expect(JSON.stringify(mine.got)).not.toContain('Логово предателя');
    expect((await lead.until(message => message.type === 'room:state')).state.backdrop).toMatchObject({ now: 'logovo', list: backdrop.list });
    mine.got.length = 0;
    mine.socket.send(JSON.stringify({ event: 'room:backdrop', data: { roomId: s.roomId, backdrop: { list: [] } } }));
    expect((await mine.until(message => message.type === 'error')).message).toMatch(/меняет ведущий/);
    mine.socket.close();
    lead.socket.close();
    await s.close();
  });

  it('ведущий открыл числа — игрок видит хиты врага и прежние строки журнала раскрытыми; состав и настройку меняет только ведущий', async () => {
    const s = await stand();
    await s.rooms.setScene(s.gm.id, s.roomId, s.scene);
    await s.strike('ogre');
    await expect(s.rooms.setScene(s.player.id, s.roomId, { cast: [] })).rejects.toThrow();
    await expect(s.rooms.setRules(s.player.id, s.roomId, { health: { foe: ['number'] } })).rejects.toThrow();
    const kept = await s.rooms.setRules(s.gm.id, s.roomId, { health: { foe: ['number'] } });
    expect(kept).toEqual({ health: { foe: ['number'] } });
    const mine = await s.state(s.player);
    expect(mine.sheets.find(sheet => sheet.id === 'ogre')!.values).toHaveProperty('hp_current', 51);
    expect(mine.health!.ogre).toMatchObject({ value: 51, max: 59 });
    expect(mine.log.map(line => line.text).join('\n')).toMatch(/Хиты: 59 → 51/);
    await expect(s.rooms.setScene(s.gm.id, s.roomId, { cast: [{ sheet: 'desk', as: 'foe' }] })).rejects.toThrow(/не поставить/);
    await s.rooms.dropSheet(s.gm.id, s.roomId, 'goblin');
    expect((await s.state(s.gm)).scene!.cast.map(entry => entry.sheet), 'убранный лист ушёл и из состава').toEqual(['ogre', 'orc', 'doran']);
    await s.close();
  });
});

describe('строка журнала знает, кто действовал и по кому', () => {
  it('у строки действия — листы действующего и цели; игроку ключ скрытого листа не уходит', async () => {
    const s = await stand();
    await s.strike('ogre');
    const open = (await s.state(s.player)).log.filter(line => line.from === 'arven');
    expect(open.length).toBeGreaterThan(0);
    expect(open.some(line => line.to === 'ogre' && /Арвен применяет/.test(line.text))).toBe(true);
    await s.rooms.setScene(s.gm.id, s.roomId, { cast: [{ sheet: 'ogre', as: 'foe', hidden: true }] });
    const mine = (await s.state(s.player)).log.filter(line => /Арвен применяет/.test(line.text));
    expect(mine.every(line => line.from === 'arven' && line.to === undefined)).toBe(true);
    const full = (await s.state(s.gm)).log.filter(line => /Арвен применяет/.test(line.text));
    expect(full.every(line => line.to === 'ogre')).toBe(true);
    await s.close();
  });
});

describe('журнал стола: хвост и страницы внутри одной длинной сессии', () => {
  it('при входе приходит хвост длинной сессии и признак «есть раньше»; старое подгружается страницами по номеру строки, скрытое остаётся скрытым', async () => {
    const s = await stand();
    const at = '2026-11-28T00:00:00.000Z';
    const insert = s.db.raw.prepare('INSERT INTO log_entries (id, room_id, at, text, lines, seq, hidden) VALUES (?, ?, ?, ?, NULL, ?, ?)');
    for (let seq = 0; seq < 450; seq += 1) insert.run(`l-${seq}`, s.roomId, at, seq === 10 ? 'тайная строка' : `строка ${seq}`, seq, seq === 10 ? 1 : 0);
    const state = await s.state(s.player);
    expect(state.log).toHaveLength(200);
    expect(state.log.some(line => line.opens)).toBe(false);
    expect(state.log[0]!.text).toBe('строка 250');
    expect(state.log.at(-1)!.text).toBe('строка 449');
    expect(state.logMore).toBe(true);
    const older = await s.player.ok(s.http().get(`/rooms/${s.roomId}/log?before=${state.log[0]!.seq}`)) as { log: { text: string; seq: number }[]; more: boolean };
    expect(older.log).toHaveLength(200);
    expect([older.log[0]!.text, older.log.at(-1)!.text]).toEqual(['строка 50', 'строка 249']);
    expect(older.more).toBe(true);
    const first = await s.player.ok(s.http().get(`/rooms/${s.roomId}/log?before=${older.log[0]!.seq}`)) as { log: { text: string }[]; more: boolean };
    expect(first.log).toHaveLength(50);
    expect((first.log as { opens?: boolean }[])[0]!.opens, 'первая строка комнаты открывает сессию').toBe(true);
    expect(first.more).toBe(false);
    expect(first.log.map(line => line.text)).not.toContain('тайная строка');
    const forGm = await s.gm.ok(s.http().get(`/rooms/${s.roomId}/log?before=${older.log[0]!.seq}`)) as { log: { text: string }[] };
    expect(forGm.log.map(line => line.text)).toContain('тайная строка');
    expect((await s.player.call(s.http().get(`/rooms/${s.roomId}/log?before=abc`))).status).toBe(400);
    await s.close();
  });
});

describe('состояния рукой: кто ставит и на какой срок', () => {
  it('по умолчанию игрок ставит на свой лист; «на любого» — и на врага со сроком в раундах; «ведущий» — никому из игроков', async () => {
    const s = await stand();
    await s.rooms.setScene(s.gm.id, s.roomId, s.scene);
    await s.rooms.turn(s.gm.id, { roomId: s.roomId, op: 'start', order: ['arven', 'ogre'] });
    await s.rooms.setBelonging(s.player.id, s.roomId, 'arven', 'effects', 'prone', true);
    await expect(s.rooms.setBelonging(s.player.id, s.roomId, 'ogre', 'effects', 'prone', true)).rejects.toThrow('играет ведущий');

    await s.rooms.setRules(s.gm.id, s.roomId, { states: 'any' });
    await s.rooms.setBelonging(s.player.id, s.roomId, 'ogre', 'effects', 'prone', true, undefined, { lasts: { rounds: 2 } });
    const ogre = (await s.state(s.gm)).sheets.find(sheet => sheet.id === 'ogre')!;
    expect(ogre.effects).toEqual([{ effectId: 'prone', until: 3 }]);
    await expect(s.rooms.setBelonging(s.player.id, s.roomId, 'orc', 'effects', 'prone', true)).rejects.toThrow('нет листа');
    const written = await s.journal(s.gm);
    expect(written.at(-1)).toMatchObject({ op: 'belonging', input: { sheetId: 'ogre', id: 'prone', lasts: { rounds: 2 } } });

    await s.rooms.setRules(s.gm.id, s.roomId, { states: 'gm' });
    await expect(s.rooms.setBelonging(s.player.id, s.roomId, 'arven', 'effects', 'prone', false)).rejects.toThrow('ставит и снимает ведущий');
    await s.rooms.setBelonging(s.gm.id, s.roomId, 'ogre', 'effects', 'prone', false);
    await s.close();
  });

  it('вне боя срок «до конца хода» не принимается', async () => {
    const s = await stand();
    await expect(s.rooms.setBelonging(s.gm.id, s.roomId, 'ogre', 'effects', 'prone', true, undefined, { lasts: 'turn' })).rejects.toThrow('вне боя срок не считается');
    await s.rooms.setBelonging(s.gm.id, s.roomId, 'ogre', 'effects', 'prone', true, undefined, { lasts: 'forever' });
    await s.close();
  });
});

describe('создание листа за столом: кто заводит и что с листом дальше', () => {
  it('игрок без листа заводит персонажа и сразу им играет; при собранной сцене лист встаёт в состав и виден создателю', async () => {
    const s = await stand();
    await s.rooms.setScene(s.gm.id, s.roomId, s.scene);
    const delta = await s.rooms.createSheet(s.novice.id, s.roomId, 'Нова', 'personazh');
    const made = delta.sheets[0]!;
    const forGm = await s.state(s.gm);
    expect(forGm.members.find(member => member.userId === s.novice.id)!.sheetId).toBe(made.id);
    expect(forGm.scene!.cast).toContainEqual({ sheet: made.id, as: 'pc' });
    expect((await s.state(s.novice)).sheets.map(sheet => sheet.id)).toContain(made.id);
    expect((await s.state(s.player)).sheets.map(sheet => sheet.id)).toContain(made.id);
    await s.close();
  });

  it('игрок с листом заводит второго — прежний остаётся его, новый свободен; противника и лист без типа игроку не завести', async () => {
    const s = await stand();
    const delta = await s.rooms.createSheet(s.player.id, s.roomId, 'Запасной', 'personazh');
    const members = (await s.state(s.gm)).members;
    expect(members.find(member => member.userId === s.player.id)!.sheetId).toBe('arven');
    expect(members.some(member => member.sheetId === delta.sheets[0]!.id)).toBe(false);
    await expect(s.rooms.createSheet(s.player.id, s.roomId, 'Тролль', 'protivnik')).rejects.toThrow('заводит ведущий');
    await expect(s.rooms.createSheet(s.player.id, s.roomId, 'Никто')).rejects.toThrow('выберите тип листа');
    await expect(s.rooms.createSheet(s.player.id, s.roomId, 'Хитрец', 'personazh', 'foe')).rejects.toThrow('ставит ведущий');
    await s.close();
  });

  it('ведущий заводит противника сразу на сцену: игроки видят его; без стороны лист уходит в запас; сторона пишется в журнал', async () => {
    const s = await stand();
    await expect(s.rooms.createSheet(s.gm.id, s.roomId, 'Рано', 'protivnik', 'foe')).rejects.toThrow('сцена не собрана');
    await s.rooms.setScene(s.gm.id, s.roomId, s.scene);
    const placed = (await s.rooms.createSheet(s.gm.id, s.roomId, 'Тролль', 'protivnik', 'foe')).sheets[0]!;
    const spare = (await s.rooms.createSheet(s.gm.id, s.roomId, 'Засада', 'protivnik')).sheets[0]!;
    const forPlayer = await s.state(s.player);
    const seen = forPlayer.sheets.map(sheet => sheet.id);
    expect(seen).toContain(placed.id);
    expect(seen).not.toContain(spare.id);
    expect(forPlayer.log.some(line => line.text.includes('Тролль'))).toBe(true);
    expect(forPlayer.log.some(line => line.text.includes('Засада'))).toBe(false);
    expect((await s.state(s.gm)).scene!.cast).toContainEqual({ sheet: placed.id, as: 'foe' });
    const written = await s.journal(s.gm);
    expect(written.find(entry => entry.op === 'sheet' && (entry.input as { name?: string }).name === 'Тролль')).toMatchObject({ input: { as: 'foe' } });
    expect((await s.gm.call(s.http().get(`/rooms/${s.roomId}`))).status).toBe(200);
    await s.close();
  });
});

describe('карта — вид сцены', () => {
  it('ведущий включает карту у системы с сеткой; размер клетки фона уходит игроку вместе с картинкой, библиотека — нет', async () => {
    const s = await stand();
    await s.rooms.setScene(s.gm.id, s.roomId, { ...s.scene, mode: 'map' });
    expect((await s.state(s.player)).scene?.mode).toBe('map');
    const list = [{ id: 'podval', label: 'Подвал', art: 'https://example.org/cellar.jpg', cell: 70 }, { id: 'les', label: 'Лес', art: 'https://example.org/wood.jpg' }];
    await s.rooms.setBackdrop(s.gm.id, s.roomId, { list, now: 'podval' });
    expect((await s.state(s.player)).backdrop).toEqual({ art: 'https://example.org/cellar.jpg', cell: 70 });
    expect((await s.state(s.gm)).backdrop).toEqual({ list, now: 'podval', art: 'https://example.org/cellar.jpg', cell: 70 });
    await s.rooms.setBackdrop(s.gm.id, s.roomId, { list, now: 'les' });
    expect((await s.state(s.player)).backdrop).toEqual({ art: 'https://example.org/wood.jpg' });
    await expect(s.rooms.setBackdrop(s.gm.id, s.roomId, { list: [{ ...list[0]!, cell: 4 }] })).rejects.toThrow();
    await s.close();
  });
});

describe('фон стола', () => {
  const list = [
    { id: 'les', label: 'Лес у дороги', art: 'https://example.org/forest.jpg' },
    { id: 'logovo', label: 'Логово предателя', art: 'https://example.org/lair.jpg' },
  ];

  it('ведущий набирает фоны и выбирает текущий: игроку приходит только картинка, без списка и названий', async () => {
    const s = await stand();
    expect(await s.state(s.gm)).not.toHaveProperty('backdrop');
    await s.rooms.setBackdrop(s.gm.id, s.roomId, { list, now: 'logovo' });
    expect((await s.state(s.gm)).backdrop).toEqual({ list, now: 'logovo', art: 'https://example.org/lair.jpg' });
    const seen = await s.state(s.player);
    expect(seen.backdrop).toEqual({ art: 'https://example.org/lair.jpg' });
    expect(JSON.stringify(seen)).not.toContain('Логово предателя');
    await s.rooms.setBackdrop(s.gm.id, s.roomId, { list });
    expect((await s.state(s.gm)).backdrop).toEqual({ list });
    expect(await s.state(s.player)).not.toHaveProperty('backdrop');
    await s.rooms.setBackdrop(s.gm.id, s.roomId, { list: [] });
    expect(await s.state(s.gm)).not.toHaveProperty('backdrop');
    await s.close();
  });

  it('фон меняет только ведущий', async () => {
    const s = await stand();
    await expect(s.rooms.setBackdrop(s.player.id, s.roomId, { list, now: 'les' })).rejects.toThrow('меняет ведущий');
    await expect(s.rooms.setBackdrop(s.gm.id, s.roomId, { list, now: 'net' })).rejects.toThrow('не проходит схему');
    await expect(s.rooms.setBackdrop(s.gm.id, s.roomId, { list: [...list, list[0]!] })).rejects.toThrow('не проходит схему');
    await expect(s.rooms.setBackdrop(s.gm.id, s.roomId, { list: [{ id: 'x', label: 'Икс', art: 'javascript:alert(1)' }] })).rejects.toThrow('не проходит схему');
    await s.close();
  });
});

describe('режим новеллы: вид сцены и стороны кадра не теряются', () => {
  it('после «Взять», создания и удаления листа режим и поля строк на месте; игроку режим приходит, скрытые строки — нет', async () => {
    const s = await stand();
    const scene = {
      mode: 'novel' as const,
      cast: [
        { sheet: 'ogre', as: 'foe' as const, at: 'right' as const },
        { sheet: 'goblin', as: 'npc' as const, aside: true as const },
        { sheet: 'orc', as: 'foe' as const, hidden: true as const, at: 'left' as const },
        { sheet: 'doran', as: 'pc' as const, at: 'left' as const },
      ],
    };
    await s.rooms.setScene(s.gm.id, s.roomId, scene);
    await s.rooms.claimSheet(s.player.id, s.roomId, 'doran');
    const made = (await s.rooms.createSheet(s.gm.id, s.roomId, 'Тролль', 'protivnik', 'foe')).sheets[0]!;
    await s.rooms.createSheet(s.novice.id, s.roomId, 'Нова', 'personazh');
    await s.rooms.dropSheet(s.gm.id, s.roomId, made.id);
    const kept = (await s.state(s.gm)).scene!;
    expect(kept.mode).toBe('novel');
    expect(kept.cast.slice(0, 4)).toEqual(scene.cast);
    expect(kept.cast.some(entry => entry.sheet === 'arven' && entry.as === 'pc')).toBe(true);
    expect(kept.cast.some(entry => entry.sheet === made.id)).toBe(false);
    const seen = (await s.state(s.player)).scene!;
    expect(seen.mode).toBe('novel');
    expect(seen.cast.find(entry => entry.sheet === 'ogre')).toEqual({ sheet: 'ogre', as: 'foe', at: 'right' });
    expect(seen.cast.find(entry => entry.sheet === 'goblin')).toEqual({ sheet: 'goblin', as: 'npc', aside: true });
    expect(seen.cast.some(entry => entry.sheet === 'orc')).toBe(false);
    await s.rooms.setScene(s.gm.id, s.roomId, { cast: scene.cast });
    expect((await s.state(s.player)).scene).not.toHaveProperty('mode');
    await s.close();
  });
});
