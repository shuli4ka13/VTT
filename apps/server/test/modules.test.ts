import { describe, it, expect } from 'vitest';
import request from 'supertest';
import { Test } from '@nestjs/testing';
import { WsAdapter } from '@nestjs/platform-ws';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import type { RoomState } from '@vtt/schema';
import { allowBigWorlds } from '../src/common/body-limit.ts';
import { AppModule } from '../src/app.module.ts';
import { openDatabase } from '../src/db/db.ts';
import { RoomsService } from '../src/rooms/rooms.service.ts';

const dnd = () => JSON.parse(readFileSync(fileURLToPath(new URL('../../../samples/dnd5e.world.json', import.meta.url)), 'utf8')) as { system: any; compendium: any; sheets: any[] };

const SKULL = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10"><circle cx="5" cy="5" r="4"/></svg>';
const b64 = (text: string) => Buffer.from(text).toString('base64');

const skulls = (version = '1.0.0') => ({
  id: 'ashwood/skull-fear', version,
  name: { ru: 'Черепа Страха', en: 'Skulls of Fear' },
  description: { ru: 'Страх ведущего черепами', en: 'GM Fear as skulls' },
  core: '>=0.1 <2.0', levels: ['system', 'room'], license: 'CC-BY-4.0',
  assets: [{ path: 'full.svg', type: 'image/svg+xml' }, { path: 'empty.svg', type: 'image/svg+xml' }],
  provides: { 'counter-icons': [{ key: 'skull', full: 'full.svg', empty: 'empty.svg' }] },
  settings: [
    { key: 'place', type: 'choice', options: ['top', 'side'], default: 'top', level: 'room' },
    { key: 'sound', type: 'toggle', default: true, level: 'room', personal: true },
  ],
});

async function stand() {
  const db = openDatabase(':memory:');
  let idAt = 0;
  const ref = await Test.createTestingModule({
    imports: [AppModule.create({ database: db, now: () => '2026-11-30T00:00:00.000Z', newId: () => `id-${++idAt}` })],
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
  const author = await user('Автор');
  const gm = await user('Ведущий');
  const player = await user('Игрок');
  const { system, compendium, sheets } = dnd();
  const systemId = (await gm.ok(http().post('/systems').send({ title: system.name, system }))).id;
  const bookId = (await gm.ok(http().post('/compendiums').send({ title: 'Книга', systemId, compendium }))).id;
  await gm.ok(http().post(`/systems/${systemId}/publish`).send({}));
  await gm.ok(http().post(`/compendiums/${bookId}/publish`).send({}));
  const worldId = (await gm.ok(http().post('/worlds').send({ title: 'Мир', systemId, compendiumIds: [bookId], sheets }))).id as string;
  const roomId = (await gm.ok(http().post('/rooms').send({ worldId, title: 'Стол' }))).id as string;
  await player.ok(http().post(`/rooms/${roomId}/join`).send({}));
  const rooms = app.get(RoomsService);
  const state = (by: typeof gm): Promise<RoomState> => by.ok(http().get(`/rooms/${roomId}`));
  const publish = async (version = '1.0.0') => {
    await author.ok(http().put('/modules').send({ manifest: skulls(version) }));
    for (const path of ['full.svg', 'empty.svg']) await author.ok(http().post('/modules/ashwood/skull-fear/assets').send({ path, type: 'image/svg+xml', data: b64(SKULL) }));
    return author.ok(http().post('/modules/ashwood/skull-fear/publish').send({}));
  };
  return { http, author, gm, player, rooms, roomId, state, publish, close: async () => { await app.close(); db.close(); } };
}

describe('модули на сервере', () => {
  it('автор собирает черновик, грузит файлы по одному, публикует; опубликованное неизменно — только новая версия', async () => {
    const s = await stand();
    const draft = await s.author.ok(s.http().put('/modules').send({ manifest: skulls() }));
    expect(draft.problems).toEqual([]);
    const published = await s.publish();
    expect(published).toMatchObject({ id: 'ashwood/skull-fear', version: '1.0.0', points: ['counter-icons'], author: 'Автор' });
    const again = await s.author.call(s.http().post('/modules/ashwood/skull-fear/publish').send({}));
    expect(again.status).toBe(409);
    expect((await s.http().get('/modules')).body.map((card: { id: string }) => card.id)).toEqual(['ashwood/skull-fear']);
    expect((await s.http().get('/modules?point=fx')).body).toEqual([]);
    await s.author.ok(s.http().put('/modules').send({ manifest: { ...skulls('1.1.0'), assets: [{ path: 'full.svg', type: 'image/svg+xml', hash: 'a'.repeat(64), size: 1 }, { path: 'x.svg', type: 'image/svg+xml', hash: 'b'.repeat(64), size: 1 }] } }));
    const page = (await s.author.ok(s.http().get('/modules/ashwood/skull-fear'))).draft as { assets: { path: string; hash?: string }[] };
    expect(page.assets.find(one => one.path === 'x.svg')!.hash, 'хэш из манифеста клиента не принимается').toBeUndefined();
    expect(page.assets.find(one => one.path === 'full.svg')!.hash, 'хэш загруженного файла сохраняется').not.toBe('a'.repeat(64));
    const taken = await s.gm.call(s.http().put('/modules').send({ manifest: skulls() }));
    expect(taken.status).toBe(409);
    await s.close();
  });

  it('файл отдаётся по хэшу песочницей: без скриптов, без угадывания типа, навсегда в кэше', async () => {
    const s = await stand();
    await s.publish();
    const manifest = (await s.http().get('/modules/ashwood/skull-fear/1.0.0')).body as { assets: { hash: string }[] };
    const file = await s.http().get(`/m/${manifest.assets[0]!.hash}`);
    expect(file.status).toBe(200);
    expect(file.headers['content-type']).toContain('image/svg+xml');
    expect(file.headers['content-security-policy']).toContain('sandbox');
    expect(file.headers['x-content-type-options']).toBe('nosniff');
    expect(file.headers['cache-control']).toContain('immutable');
    expect(file.headers['set-cookie']).toBeUndefined();
    expect((await s.http().get('/m/not-a-hash')).status).toBe(404);
    await s.close();
  });

  it('SVG со скриптом и картинка не того вида при загрузке отклоняются', async () => {
    const s = await stand();
    await s.author.ok(s.http().put('/modules').send({ manifest: skulls() }));
    const evil = await s.author.call(s.http().post('/modules/ashwood/skull-fear/assets').send({ path: 'full.svg', type: 'image/svg+xml', data: b64('<svg><script>alert(1)</script></svg>') }));
    expect(evil.status).toBe(400);
    expect(evil.body.message).toContain('отклонена');
    const fake = await s.author.call(s.http().post('/modules/ashwood/skull-fear/assets').send({ path: 'a.png', type: 'image/png', data: b64(SKULL) }));
    expect(fake.status).toBe(400);
    const unfinished = await s.author.call(s.http().post('/modules/ashwood/skull-fear/publish').send({}));
    expect(unfinished.status).toBe(400);
    await s.close();
  });

  it('ведущий включает модуль в комнате с настройками, игрок — нет; у модуля стола игрок меняет у себя только то, что автор разрешил («звук»)', async () => {
    const s = await stand();
    await s.publish();
    await expect(s.rooms.useModule(s.player.id, s.roomId, { id: 'ashwood/skull-fear', version: '1.0.0', level: 'room' })).rejects.toThrow();
    await expect(s.rooms.useModule(s.player.id, s.roomId, { id: 'ashwood/skull-fear', version: '1.0.0', level: 'personal' })).rejects.toThrow('на этом уровне не включают');
    await s.rooms.useModule(s.gm.id, s.roomId, { id: 'ashwood/skull-fear', version: '1.0.0', level: 'room', values: { place: 'side' } });
    expect((await s.state(s.player)).modules).toEqual([{ id: 'ashwood/skull-fear', version: '1.0.0', level: 'room', values: { place: 'side' } }]);
    await expect(s.rooms.useModule(s.gm.id, s.roomId, { id: 'ashwood/skull-fear', version: '1.0.0', level: 'room', values: { place: 'middle' } })).rejects.toThrow('не годится');
    await s.rooms.useModule(s.player.id, s.roomId, { id: 'ashwood/skull-fear', version: '1.0.0', level: 'personal', values: { sound: false } });
    await expect(s.rooms.useModule(s.player.id, s.roomId, { id: 'ashwood/skull-fear', version: '1.0.0', level: 'personal', values: { place: 'top' } })).rejects.toThrow('не годится');
    expect((await s.state(s.gm)).modules).toEqual([
      { id: 'ashwood/skull-fear', version: '1.0.0', level: 'room', values: { place: 'side' } },
      { id: 'ashwood/skull-fear', version: '1.0.0', level: 'personal', by: s.player.id, values: { sound: false } },
    ]);
    await s.rooms.useModule(s.gm.id, s.roomId, { id: 'ashwood/skull-fear', version: null, level: 'room' });
    expect((await s.state(s.gm)).modules, 'модуль убран со стола — личные настройки к нему тоже не действуют').toEqual([]);
    await s.close();
  });

  it('снятая автором версия у стола пропадает — работает запасной вариант', async () => {
    const s = await stand();
    await s.publish();
    await s.rooms.useModule(s.gm.id, s.roomId, { id: 'ashwood/skull-fear', version: '1.0.0', level: 'room' });
    await s.author.ok(s.http().delete('/modules/ashwood/skull-fear/1.0.0'));
    expect((await s.state(s.gm)).modules).toEqual([]);
    expect((await s.http().get('/modules/ashwood/skull-fear/1.0.0')).status).toBe(410);
    await s.close();
  });
});
