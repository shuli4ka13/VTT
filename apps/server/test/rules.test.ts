import { describe, it, expect } from 'vitest';
import request from 'supertest';
import { Test } from '@nestjs/testing';
import { WsAdapter } from '@nestjs/platform-ws';
import { readFileSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import type { RoomState } from '@vtt/schema';
import { allowBigWorlds } from '../src/common/body-limit.ts';
import { AppModule } from '../src/app.module.ts';
import { openDatabase } from '../src/db/db.ts';
import { RoomsService } from '../src/rooms/rooms.service.ts';

const dnd = () => JSON.parse(readFileSync(fileURLToPath(new URL('../../../samples/dnd5e.world.json', import.meta.url)), 'utf8')) as { system: any; compendium: any; sheets: any[] };

async function stand(tableRules?: Record<string, unknown>, tweak?: (system: any) => void) {
  const db = openDatabase(':memory:');
  let idAt = 0;
  const ref = await Test.createTestingModule({
    imports: [AppModule.create({ database: db, now: () => '2026-11-29T00:00:00.000Z', newId: () => `id-${++idAt}`, die: sides => (sides === 20 ? 17 : 4) })],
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
  const { system, compendium, sheets } = dnd();
  if (tableRules) system.tableRules = tableRules;
  tweak?.(system);
  const systemId = (await gm.ok(http().post('/systems').send({ title: system.name, system }))).id;
  const bookId = (await gm.ok(http().post('/compendiums').send({ title: 'Книга', systemId, compendium }))).id;
  await gm.ok(http().post(`/systems/${systemId}/publish`).send({}));
  await gm.ok(http().post(`/compendiums/${bookId}/publish`).send({}));
  const worldId = (await gm.ok(http().post('/worlds').send({ title: 'Мир', systemId, compendiumIds: [bookId], sheets }))).id as string;
  const roomId = (await gm.ok(http().post('/rooms').send({ worldId, title: 'Стол' }))).id as string;
  await player.ok(http().post(`/rooms/${roomId}/join`).send({}));
  const rooms = app.get(RoomsService);
  await rooms.claimSheet(player.id, roomId, 'arven');
  type Who = typeof gm;
  const state = (by: Who): Promise<RoomState> => by.ok(http().get(`/rooms/${roomId}`));
  return { app, db, http, rooms, gm, player, roomId, worldId, state, close: async () => { await app.close(); db.close(); } };
}

describe('правила стола: умолчания системы и свои значения комнаты', () => {
  it('умолчание системы действует в новой комнате; комната перекрывает его явным значением; равное умолчанию не хранится', async () => {
    const s = await stand({ states: 'gm', secret: true });
    expect((await s.state(s.gm)).rules ?? {}).toEqual({});
    await expect(s.rooms.setBelonging(s.player.id, s.roomId, 'arven', 'effects', 'prone', true)).rejects.toThrow('ставит и снимает ведущий');

    expect(await s.rooms.setRules(s.gm.id, s.roomId, { states: 'gm', secret: true })).toEqual({});
    expect(await s.rooms.setRules(s.gm.id, s.roomId, { states: 'self', secret: false, reactionRolls: false })).toEqual({ states: 'self', secret: false });
    expect((await s.state(s.player)).rules).toEqual({ states: 'self', secret: false });
    await s.rooms.setBelonging(s.player.id, s.roomId, 'arven', 'effects', 'prone', true);
    await s.close();
  });

  it('без умолчаний системы «спросить стол» и «игрок на себя» не хранятся, а «нет» у да/нет не теряет прежнее «да»', async () => {
    const s = await stand();
    expect(await s.rooms.setRules(s.gm.id, s.roomId, { payment: 'ask', states: 'self', reactionRolls: true })).toEqual({ reactionRolls: true });
    expect(await s.rooms.setRules(s.gm.id, s.roomId, { reactionRolls: false })).toEqual({});
    await s.close();
  });

  it('в комнате на одного умолчания системы не действуют', async () => {
    const s = await stand({ states: 'gm' });
    const solo = (await s.player.ok(s.http().post('/rooms').send({ worldId: s.worldId, title: 'Мой лист', solo: { sheetId: 'arven' } }))).id as string;
    await s.rooms.setBelonging(s.player.id, solo, 'arven', 'effects', 'prone', true);
    await s.close();
  });

  it('облик по здоровью: ступень не из правил системы не хранится и не мешает сохранить остальное', async () => {
    const s = await stand();
    expect(await s.rooms.setRules(s.gm.id, s.roomId, { secret: true, looks: { net_takoy: 'Раненый', ranen: 'Раненый' } })).toEqual({ secret: true, looks: { ranen: 'Раненый' } });
    await s.close();
  });
});

describe('карта без сетки', () => {
  it('у системы без сетки поля вид «карта» не включается, остальные виды — да', async () => {
    const s = await stand(undefined, system => { delete system.grid; });
    const cast = [{ sheet: 'ogre', as: 'foe' as const }];
    await expect(s.rooms.setScene(s.gm.id, s.roomId, { cast, mode: 'map' })).rejects.toThrow('нет сетки поля');
    await s.rooms.setScene(s.gm.id, s.roomId, { cast, mode: 'novel' });
    expect((await s.state(s.gm)).scene?.mode).toBe('novel');
    await s.close();
  });
});

describe('облик по здоровью — сводка по зрителю', () => {
  const looks = [{ id: 'main', label: 'Обычный', token: 'https://x.test/a.png' }, { id: 'hurt', label: 'Раненый', token: 'https://x.test/b.png' }];

  it('раненый лист показывается всем обликом «Раненый», вылеченный — выбранным; скрытый лист игроку в сводку не попадает', async () => {
    const s = await stand();
    await s.rooms.setScene(s.gm.id, s.roomId, { cast: [{ sheet: 'ogre', as: 'foe' }, { sheet: 'orc', as: 'foe', hidden: true }] });
    for (const id of ['ogre', 'orc']) await s.rooms.setSheetLooks(s.gm.id, s.roomId, id, looks, 'main');
    await s.rooms.setRules(s.gm.id, s.roomId, { looks: { ranen: 'Раненый' } });
    const before = await s.state(s.gm);
    expect(before.faces).toEqual({});
    const hurt = async (id: string, share: number) => {
      const max = before.health![id]!.max!;
      await s.rooms.setValue(s.gm.id, s.roomId, id, 'hp_current', Math.max(1, Math.floor(max * share)));
    };
    await hurt('ogre', 0.6);
    await hurt('orc', 0.6);
    expect((await s.state(s.gm)).faces).toEqual({ ogre: 'hurt', orc: 'hurt' });
    const seen = await s.state(s.player);
    expect(seen.faces).toEqual({ ogre: 'hurt' });
    expect(seen.rules).toEqual({ looks: { ranen: 'Раненый' } });
    expect(seen.sheets.find(sheet => sheet.id === 'ogre')!.look, 'выбранный облик листа не тронут: первый, он не хранится').toBeUndefined();

    await hurt('ogre', 1);
    expect((await s.state(s.player)).faces).toEqual({});
    await s.rooms.setRules(s.gm.id, s.roomId, {});
    expect((await s.state(s.gm)).faces).toEqual({});
    await s.close();
  });
});

describe('правила стола читаются в одном месте', () => {
  it('сырые правила комнаты берёт только одна функция сервиса', () => {
    const dir = fileURLToPath(new URL('../src/', import.meta.url));
    const files = (readdirSync(dir, { recursive: true }) as string[]).filter(name => name.endsWith('.ts') && !name.endsWith('store.ts'));
    const hits = files.flatMap(name => {
      const text = readFileSync(dir + name, 'utf8');
      return [...text.matchAll(/store\.rules\(/gu)].map(() => name);
    });
    expect(hits).toEqual(['rooms/rooms.service.ts']);
    const service = readFileSync(`${dir}rooms/rooms.service.ts`, 'utf8');
    expect([...service.matchAll(/this\.ownRules\(/gu)].length, 'свои правила: состояние комнаты и расчёт действующих').toBe(2);
  });
});
