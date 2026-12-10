import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { Test } from '@nestjs/testing';
import { WsAdapter } from '@nestjs/platform-ws';
import type { INestApplication } from '@nestjs/common';
import { WebSocket } from 'ws';
import { allowBigWorlds } from '../src/common/body-limit.ts';
import { AppModule } from '../src/app.module.ts';
import { openDatabase } from '../src/db/db.ts';
import type { Database } from '../src/db/db.ts';
import { sliceWorld } from './slice.ts';

const { system: dnd, compendium, sheets } = sliceWorld();

let app: INestApplication;
let db: Database;
let port = 0;
let idAt = 0;

const wait = (socket: WebSocket, type: string, timeout = 3000): Promise<any> => new Promise((resolve, reject) => {
  const timer = setTimeout(() => reject(new Error(`не дождались «${type}»`)), timeout);
  const onMessage = (raw: Buffer) => {
    const message = JSON.parse(String(raw));
    const payload = message.data ?? message;
    if (payload.type !== type) return;
    clearTimeout(timer);
    socket.off('message', onMessage);
    resolve(payload);
  };
  socket.on('message', onMessage);
});

const open = (): Promise<WebSocket> => new Promise(resolve => {
  const socket = new WebSocket(`ws://127.0.0.1:${port}/ws`);
  socket.once('open', () => resolve(socket));
});

const send = (socket: WebSocket, event: string, data: object) => socket.send(JSON.stringify({ event, data }));

const call = (method: string, path: string, body?: object, token?: string) =>
  fetch(`http://127.0.0.1:${port}${path}`, {
    method,
    headers: { 'content-type': 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}) },
    ...(body ? { body: JSON.stringify(body) } : {}),
  }).then(async r => ({ status: r.status, body: await r.json().catch(() => null) as any }));

const SKULL = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10"><circle cx="5" cy="5" r="4"/></svg>';

const manifest = (extra: object = {}) => ({
  id: 'ashwood/skull-fear', version: '1.0.0',
  name: { ru: 'Черепа', en: 'Skulls' }, description: { ru: 'м', en: 'm' },
  core: '>=0.1 <2.0', levels: ['system', 'room'], license: 'CC-BY-4.0',
  assets: [{ path: 'full.svg', type: 'image/svg+xml' }, { path: 'empty.svg', type: 'image/svg+xml' }],
  provides: { 'counter-icons': [{ key: 'skull', full: 'full.svg', empty: 'empty.svg' }] },
  settings: [{ key: 'place', type: 'choice', options: ['top', 'side'], default: 'top', level: 'room' }],
  ...extra,
});

async function table(who = '') {
  const author = await call('POST', '/auth/login', { name: `Автор модуля${who}` });
  const gm = await call('POST', '/auth/login', { name: `Ведущий модуля${who}` });
  const player = await call('POST', '/auth/login', { name: `Игрок модуля${who}` });
  const system = (await call('POST', '/systems', { title: 'Мир', system: dnd }, gm.body.token)).body;
  const book = (await call('POST', '/compendiums', { title: 'Книга', systemId: system.id, compendium }, gm.body.token)).body;
  await call('POST', `/systems/${system.id}/publish`, {}, gm.body.token);
  await call('POST', `/compendiums/${book.id}/publish`, {}, gm.body.token);
  const world = (await call('POST', '/worlds', { title: 'Мир', systemId: system.id, compendiumIds: [book.id], sheets: sheets.filter((s: { systemId: string }) => s.systemId === dnd.id) }, gm.body.token)).body;
  const room = (await call('POST', '/rooms', { worldId: world.id, title: 'Стол' }, gm.body.token)).body;
  const mine = manifest({ id: `${who ? 'beech' : 'ashwood'}/skull-fear` });
  await call('PUT', '/modules', { manifest: mine }, author.body.token);
  for (const path of ['full.svg', 'empty.svg']) await call('POST', `/modules/${mine.id}/assets`, { path, type: 'image/svg+xml', data: Buffer.from(SKULL).toString('base64') }, author.body.token);
  const published = await call('POST', `/modules/${mine.id}/publish`, {}, author.body.token);
  expect(published.status).toBeLessThan(300);
  return { id: mine.id, author: author.body, gm: gm.body, player: player.body, roomId: room.id as string };
}

beforeAll(async () => {
  db = openDatabase(':memory:');
  const ref = await Test.createTestingModule({
    imports: [AppModule.create({ database: db, now: () => '2026-12-01T00:00:00.000Z', newId: () => `id-${++idAt}`, die: () => 15 })],
  }).compile();
  app = ref.createNestApplication({ bodyParser: false });
  allowBigWorlds(app);
  app.useWebSocketAdapter(new WsAdapter(app));
  await app.init();
  await app.listen(0, '127.0.0.1');
  port = (app.getHttpServer().address() as { port: number }).port;
});

afterAll(async () => {
  await app.close();
  db.close();
});

describe('модули за столом по каналу', () => {
  it('настройка, изменённая ведущим, доходит до игрока без перезахода', async () => {
    const t = await table();
    const gm = await open();
    const player = await open();
    const gmIn = wait(gm, 'room:state');
    send(gm, 'room:join', { roomId: t.roomId, token: t.gm.token });
    await gmIn;
    const playerIn = wait(player, 'room:state');
    send(player, 'room:join', { roomId: t.roomId, token: t.player.token });
    expect((await playerIn).state.modules).toBeUndefined();

    const first = wait(player, 'room:state');
    send(gm, 'room:module', { roomId: t.roomId, id: 'ashwood/skull-fear', version: '1.0.0', level: 'room', values: { place: 'top' } });
    expect((await first).state.modules).toEqual([{ id: 'ashwood/skull-fear', version: '1.0.0', level: 'room', values: { place: 'top' } }]);

    const changed = wait(player, 'room:state');
    send(gm, 'room:module', { roomId: t.roomId, id: 'ashwood/skull-fear', version: '1.0.0', level: 'room', values: { place: 'side' } });
    expect((await changed).state.modules[0].values).toEqual({ place: 'side' });
    gm.close();
    player.close();
  });

  it('модуль ничего не присылает от себя: ни хода, ни урона, ни правки листа — точка с лишним не публикуется, лишнее в сообщении ничего не делает, листы не меняются', async () => {
    const t = await table('2');
    const bad = await call('PUT', '/modules', { manifest: manifest({ id: 'ashwood/cheat', provides: { 'counter-icons': [{ key: 'skull', full: 'full.svg', empty: 'empty.svg', damage: 5, act: 'longsword-item:0' }], turn: [{ key: 'next' }] } }) }, t.author.token);
    expect(bad.status).toBeLessThan(300);
    expect(bad.body.problems.length).toBeGreaterThan(0);
    expect((await call('POST', '/modules/ashwood/cheat/publish', {}, t.author.token)).status).toBe(400);

    const before = (await call('GET', `/rooms/${t.roomId}`, undefined, t.gm.token)).body;
    const gm = await open();
    const joined = wait(gm, 'room:state');
    send(gm, 'room:join', { roomId: t.roomId, token: t.gm.token });
    await joined;
    const target = before.sheets[0].id as string;
    for (const extra of [{ damage: 5, toId: target }, { sheets: [{ id: target }] }, { intent: { roomId: t.roomId, actionId: 'longsword-item:0', fromId: target, toIds: [target] } }]) {
      const answered = Promise.race([wait(gm, 'room:state'), wait(gm, 'error')]);
      send(gm, 'room:module', { roomId: t.roomId, id: t.id, version: '1.0.0', level: 'room', ...extra });
      await answered;
    }
    gm.close();
    const after = (await call('GET', `/rooms/${t.roomId}`, undefined, t.gm.token)).body;
    expect(after.sheets).toEqual(before.sheets);
    expect(after.log).toEqual(before.log);
    expect(after.modules).toEqual([{ id: t.id, version: '1.0.0', level: 'room' }]);
  });
});
