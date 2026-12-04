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
  await app.listen(0, '127.0.0.1');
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
  return { db, http, author, gm, player, rooms, roomId, state, publish, close: async () => { await app.close(); db.close(); } };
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

  it('предел модулей за столом: комнатные и личные записи игрока считаются раздельно', async () => {
    const s = await stand();
    const tiny = (n: number) => ({ id: `ashwood/tiny-${n}`, version: '1.0.0', name: { ru: `М${n}`, en: `M${n}` }, description: { ru: 'м', en: 'm' }, core: '>=0.1 <2.0', levels: ['personal', 'room'], license: 'CC-BY-4.0', provides: {} });
    for (let n = 0; n < 21; n += 1) {
      await s.author.ok(s.http().put('/modules').send({ manifest: tiny(n) }));
      await s.author.ok(s.http().post(`/modules/ashwood/tiny-${n}/publish`).send({}));
    }
    for (let n = 0; n < 20; n += 1) await s.rooms.useModule(s.player.id, s.roomId, { id: `ashwood/tiny-${n}`, version: '1.0.0', level: 'personal' });
    await expect(s.rooms.useModule(s.player.id, s.roomId, { id: 'ashwood/tiny-20', version: '1.0.0', level: 'personal' })).rejects.toThrow('за столом уже 20 модулей');
    await s.rooms.useModule(s.gm.id, s.roomId, { id: 'ashwood/tiny-20', version: '1.0.0', level: 'room' });
    await s.rooms.useModule(s.gm.id, s.roomId, { id: 'ashwood/tiny-0', version: '1.0.0', level: 'personal' });
    await s.close();
  });

  it('загрузки ограничены: число файлов и сумма размеров черновика, число модулей одного автора', async () => {
    const s = await stand();
    await s.author.ok(s.http().put('/modules').send({ manifest: skulls() }));
    const big = Buffer.concat([Buffer.from('OggS'), Buffer.alloc(1_900_000)]).toString('base64');
    let refused = '';
    for (let n = 0; n < 12 && !refused; n += 1) {
      const res = await s.author.call(s.http().post('/modules/ashwood/skull-fear/assets').send({ path: `big${n}.ogg`, type: 'audio/ogg', data: big }));
      if (res.status >= 400) refused = JSON.stringify(res.body);
    }
    expect(refused).toContain('больше предела');
    const second = await s.author.ok(s.http().put('/modules').send({ manifest: { ...skulls(), id: 'ashwood/other' } }));
    for (let n = 0; n < 198; n += 1) await s.author.ok(s.http().post('/modules/ashwood/other/assets').send({ path: `f${n}.svg`, type: 'image/svg+xml', data: b64(SKULL) }));
    expect(second.id).toBe('ashwood/other');
    const over = await s.author.call(s.http().post('/modules/ashwood/other/assets').send({ path: 'f198.svg', type: 'image/svg+xml', data: b64(SKULL) }));
    expect(over.status).toBe(400);
    const replaced = await s.author.call(s.http().post('/modules/ashwood/other/assets').send({ path: 'f0.svg', type: 'image/svg+xml', data: b64(SKULL) }));
    expect(replaced.status).toBeLessThan(300);
    for (let n = 2; n < 50; n += 1) await s.author.ok(s.http().put('/modules').send({ manifest: { ...skulls(), id: `ashwood/m${n}` } }));
    const many = await s.author.call(s.http().put('/modules').send({ manifest: { ...skulls(), id: 'ashwood/m51' } }));
    expect(many.status).toBe(400);
    await s.close();
  });

  it('манифест с пустым местом в списке файлов — 400 словами, а не 500', async () => {
    const s = await stand();
    const res = await s.author.call(s.http().put('/modules').send({ manifest: { ...skulls(), assets: [null] } }));
    expect(res.status).toBe(400);
    await s.close();
  });

  it('модуль «для системы» проверяет и версию правил, и то, что у стола есть id системы', async () => {
    const s = await stand();
    const forSystem = (range: string) => ({ ...skulls(), id: 'ashwood/for-dnd', system: { id: 'dnd5e', range } });
    const put = async (range: string, version: string) => {
      await s.author.ok(s.http().put('/modules').send({ manifest: { ...forSystem(range), version } }));
      for (const path of ['full.svg', 'empty.svg']) await s.author.ok(s.http().post('/modules/ashwood/for-dnd/assets').send({ path, type: 'image/svg+xml', data: b64(SKULL) }));
      await s.author.ok(s.http().post('/modules/ashwood/for-dnd/publish').send({}));
    };
    await put('>=5', '1.0.0');
    await expect(s.rooms.useModule(s.gm.id, s.roomId, { id: 'ashwood/for-dnd', version: '1.0.0', level: 'room' })).rejects.toThrow('другой системы');
    await put('>=1', '1.1.0');
    await s.rooms.useModule(s.gm.id, s.roomId, { id: 'ashwood/for-dnd', version: '1.1.0', level: 'room' });
    expect((await s.http().get('/modules?system=dnd5e&systemN=1')).body.map((card: { id: string }) => card.id)).toContain('ashwood/for-dnd');
    await s.close();
  });

  it('значение настройки «файл» — только путь из файлов модуля нужного вида', async () => {
    const s = await stand();
    const manifest = { ...skulls(), id: 'ashwood/skin', settings: [{ key: 'pic', type: 'asset', asset: 'image/svg+xml', level: 'room' }] };
    await s.author.ok(s.http().put('/modules').send({ manifest }));
    for (const path of ['full.svg', 'empty.svg']) await s.author.ok(s.http().post('/modules/ashwood/skin/assets').send({ path, type: 'image/svg+xml', data: b64(SKULL) }));
    await s.author.ok(s.http().post('/modules/ashwood/skin/publish').send({}));
    const use = (pic: string) => s.rooms.useModule(s.gm.id, s.roomId, { id: 'ashwood/skin', version: '1.0.0', level: 'room', values: { pic } });
    await expect(use('nothing.svg')).rejects.toThrow('не годится');
    await expect(use('x'.repeat(5000))).rejects.toThrow('не годится');
    await use('full.svg');
    await s.close();
  });

  it('у стола без номера версии правил модуль «для системы» не включается: сервер не полагается на клиента', async () => {
    const s = await stand();
    await s.author.ok(s.http().put('/modules').send({ manifest: { ...skulls(), id: 'ashwood/for-dnd', system: { id: 'dnd5e', range: '>=1' } } }));
    for (const path of ['full.svg', 'empty.svg']) await s.author.ok(s.http().post('/modules/ashwood/for-dnd/assets').send({ path, type: 'image/svg+xml', data: b64(SKULL) }));
    await s.author.ok(s.http().post('/modules/ashwood/for-dnd/publish').send({}));
    s.db.raw.prepare('UPDATE rooms SET system_n = NULL WHERE id = ?').run(s.roomId);
    await expect(s.rooms.useModule(s.gm.id, s.roomId, { id: 'ashwood/for-dnd', version: '1.0.0', level: 'room' })).rejects.toThrow('другой системы');
    await s.close();
  });

  it('зависимости: без нужного модуля не включить, нужный не убрать, пока на нём стоит другой; отказ называет модуль', async () => {
    const s = await stand();
    const make = async (name: string, version: string, extra: object = {}) => {
      const manifest = { id: `ashwood/${name}`, version, name: { ru: `Имя ${name}`, en: `Name ${name}` }, description: { ru: 'м', en: 'm' }, core: '>=0.1 <2.0', levels: ['room'], license: 'CC-BY-4.0', provides: {}, ...extra };
      await s.author.ok(s.http().put('/modules').send({ manifest }));
      await s.author.ok(s.http().post(`/modules/ashwood/${name}/publish`).send({}));
    };
    await make('base', '1.0.0');
    await make('base', '2.0.0');
    await make('addon', '1.0.0', { requires: [{ id: 'ashwood/base', range: '>=1 <2' }] });
    const use = (id: string, version: string | null) => s.rooms.useModule(s.gm.id, s.roomId, { id, version, level: 'room' });
    await expect(use('ashwood/addon', '1.0.0')).rejects.toThrow('Имя base');
    await use('ashwood/base', '2.0.0');
    await expect(use('ashwood/addon', '1.0.0'), 'версия нужного модуля не из диапазона').rejects.toThrow('Имя base');
    await use('ashwood/base', '1.0.0');
    await use('ashwood/addon', '1.0.0');
    await expect(use('ashwood/base', null)).rejects.toThrow('Имя addon');
    await expect(use('ashwood/base', '2.0.0')).rejects.toThrow('Имя addon');
    await use('ashwood/addon', null);
    await use('ashwood/base', null);
    expect((await s.state(s.gm)).modules ?? []).toEqual([]);
    await s.close();
  });

  it('при смене версии не подошедшее новому типу значение сбрасывается и попадает в список сброшенных, пока ведущий не задаст заново; ключ, убранный из манифеста, из базы не стирается', async () => {
    const s = await stand();
    const make = async (version: string, settings: object[]) => {
      const manifest = { id: 'ashwood/dial', version, name: { ru: 'Циферблат', en: 'Dial' }, description: { ru: 'м', en: 'm' }, core: '>=0.1 <2.0', levels: ['room'], license: 'CC-BY-4.0', provides: {}, settings };
      await s.author.ok(s.http().put('/modules').send({ manifest }));
      await s.author.ok(s.http().post('/modules/ashwood/dial/publish').send({}));
    };
    await make('1.0.0', [
      { key: 'size', type: 'number', label: { ru: 'Размер', en: 'Size' }, level: 'room' },
      { key: 'old', type: 'text', level: 'room' },
    ]);
    await s.rooms.useModule(s.gm.id, s.roomId, { id: 'ashwood/dial', version: '1.0.0', level: 'room', values: { size: 3, old: 'x' } });
    await make('2.0.0', [{ key: 'size', type: 'text', label: { ru: 'Размер', en: 'Size' }, level: 'room' }]);
    await s.rooms.useModule(s.gm.id, s.roomId, { id: 'ashwood/dial', version: '2.0.0', level: 'room' });
    expect((await s.state(s.gm)).modules).toEqual([{ id: 'ashwood/dial', version: '2.0.0', level: 'room' }]);
    const stored = () => JSON.parse((s.db.raw.prepare('SELECT vals FROM module_uses WHERE room_id = ?').get(s.roomId) as { vals: string }).vals);
    expect(stored()).toEqual({ size: 3, old: 'x' });
    const reset = await s.gm.ok(s.http().get(`/rooms/${s.roomId}/modules/reset`));
    expect(reset.reset).toEqual([{ id: 'ashwood/dial', name: { ru: 'Циферблат', en: 'Dial' }, key: 'size', label: { ru: 'Размер', en: 'Size' }, level: 'room' }]);
    await s.rooms.useModule(s.gm.id, s.roomId, { id: 'ashwood/dial', version: '2.0.0', level: 'room', values: { size: 'big' } });
    expect((await s.gm.ok(s.http().get(`/rooms/${s.roomId}/modules/reset`))).reset).toEqual([]);
    expect(stored()).toEqual({ size: 'big', old: 'x' });
    await s.rooms.useModule(s.gm.id, s.roomId, { id: 'ashwood/dial', version: '2.0.0', level: 'room' });
    expect(stored(), 'повторное включение без значений настройки не стирает').toEqual({ size: 'big', old: 'x' });
    await s.close();
  });
});
