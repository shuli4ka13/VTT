import { describe, it, expect } from 'vitest';
import request from 'supertest';
import { Test } from '@nestjs/testing';
import { WsAdapter } from '@nestjs/platform-ws';
import { allowBigWorlds } from '../src/common/body-limit.ts';
import { AppModule } from '../src/app.module.ts';
import { openDatabase } from '../src/db/db.ts';

const rules = {
  id: 's', name: 'Правила',
  tables: {
    sheet: { shape: 'single', owner: 'sheet', columns: [{ key: 'hp', label: 'Хиты', kind: 'number', default: 10 }] },
    spell: { shape: 'book', use: 'action', label: 'Заклинание', columns: [] },
  },
  blocks: [{ key: 'main', label: 'Главное', parts: [{ table: 'sheet' }] }],
  sheets: { hero: { label: 'Герой' } },
  effects: { hit: { label: 'Удар', activation: 'manual', steps: [] } },
};

const glow = (key = 'glowing') => ({
  id: 'glow', table: 'spell', label: 'Сияние',
  bindings: [{ label: 'Засиять', effect: 'glow_cast' }],
  effects: {
    glow_cast: { label: 'Засиять', activation: 'manual', params: [{ key: 'kto', label: 'Кто', kind: 'sheet' }], steps: [{ type: 'status', effect: key, to: { expr: '@kto' } }] },
    [key]: { label: 'Сияет', activation: 'passive' },
  },
});

const hero = { id: 'arven', systemId: 's', of: 'hero', name: 'Арвен', values: { hp: 7 }, has: [{ of: 'glow' }], effects: [] };

async function stand() {
  const db = openDatabase(':memory:');
  let idAt = 0;
  const ref = await Test.createTestingModule({
    imports: [AppModule.create({ database: db, now: () => `2026-12-06T00:00:${String(++idAt).padStart(2, '0')}.000Z`, newId: () => `id-${++idAt}`, die: () => 3 })],
  }).compile();
  const app = ref.createNestApplication({ bodyParser: false });
  allowBigWorlds(app);
  app.useWebSocketAdapter(new WsAdapter(app));
  await app.init();
  await app.listen(0, '127.0.0.1');
  const http = () => request(app.getHttpServer());
  const login = await http().post('/auth/login').send({ name: 'Автор' });
  const call = (r: request.Test) => r.set('Authorization', `Bearer ${login.body.token as string}`);
  const ok = async (r: request.Test) => { const res = await call(r); if (res.status >= 300) throw new Error(`${res.status} ${JSON.stringify(res.body)}`); return res.body; };
  const fail = async (r: request.Test) => { const res = await call(r); expect(res.status).toBe(400); return JSON.stringify(res.body); };
  const systemId = (await ok(http().post('/systems').send({ title: 'Правила', system: rules }))).id as string;
  await ok(http().post(`/systems/${systemId}/publish`).send({}));
  const book = async (title: string, compendium: unknown) => {
    const id = (await ok(http().post('/compendiums').send({ title, systemId, compendium }))).id as string;
    return { id, publish: () => ok(http().post(`/compendiums/${id}/publish`).send({})), refused: () => fail(http().post(`/compendiums/${id}/publish`).send({})) };
  };
  return { http, ok, fail, systemId, book, close: async () => { await app.close(); db.close(); } };
}

describe('свои эффекты книги за столом', () => {
  it('запись вешает свой эффект: правила его не знают, стол — знает', async () => {
    const s = await stand();
    const spells = await s.book('Заклинания', { records: [glow()] });
    await spells.publish();
    const worldId = (await s.ok(s.http().post('/worlds').send({ title: 'Мир', systemId: s.systemId, compendiumIds: [spells.id], sheets: [hero] }))).id as string;
    const roomId = (await s.ok(s.http().post('/rooms').send({ worldId, title: 'Стол' }))).id as string;
    await s.ok(s.http().post(`/rooms/${roomId}/act`).send({ roomId, actionId: 'glow:0', fromId: 'arven', toIds: [] }));
    const state = await s.ok(s.http().get(`/rooms/${roomId}`));
    const arven = state.sheets.find((sheet: { id: string }) => sheet.id === 'arven');
    expect(arven.effects.map((one: { effectId: string }) => one.effectId)).toEqual(['glowing']);
    await s.close();
  });

  it('книгу сняли с мира — её эффект снят с листа мира, стол заводится и считается', async () => {
    const s = await stand();
    const spells = await s.book('Заклинания', { records: [glow()] });
    await spells.publish();
    const shining = { ...hero, effects: [{ effectId: 'glowing' }] };
    const worldId = (await s.ok(s.http().post('/worlds').send({ title: 'Мир', systemId: s.systemId, compendiumIds: [spells.id], sheets: [shining] }))).id as string;
    await s.ok(s.http().patch(`/worlds/${worldId}`).send({ title: 'Мир', compendiumIds: [] }));
    const roomId = (await s.ok(s.http().post('/rooms').send({ worldId, title: 'Стол' }))).id as string;
    const state = await s.ok(s.http().get(`/rooms/${roomId}`));
    const arven = state.sheets.find((sheet: { id: string }) => sheet.id === 'arven');
    expect(arven.effects).toEqual([]);
    expect(arven.has).toEqual([{ of: 'glow' }]);
    await s.close();
  });

  it('свой эффект с ключом правил книга не публикует', async () => {
    const s = await stand();
    const broken = await s.book('Сломанная', { records: [glow('hit')] });
    expect(await broken.refused()).toContain('занят эффектом правил');
    await s.close();
  });

  it('две книги с одним ключом эффекта в один мир не собираются', async () => {
    const s = await stand();
    const one = await s.book('Первая', { records: [glow()] });
    await one.publish();
    const other = await s.book('Вторая', { effects: { glowing: { label: 'Сияет иначе', activation: 'passive' } }, records: [] });
    await other.publish();
    expect(await s.fail(s.http().post('/worlds').send({ title: 'Мир', systemId: s.systemId, compendiumIds: [one.id, other.id], sheets: [] }))).toContain('повторяется ключ эффекта');
    await s.close();
  });
});
