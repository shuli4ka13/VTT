import { describe, it, expect } from 'vitest';
import request from 'supertest';
import { Test } from '@nestjs/testing';
import { WsAdapter } from '@nestjs/platform-ws';
import { allowBigWorlds } from '../src/common/body-limit.ts';
import { AppModule } from '../src/app.module.ts';
import { openDatabase } from '../src/db/db.ts';

const rules = (withDamage = true) => ({
  id: 's', name: 'Правила',
  tables: {
    sheet: { shape: 'single', owner: 'sheet', columns: [{ key: 'hp', label: 'Хиты', kind: 'number', default: 10 }] },
    weapon: {
      shape: 'book', use: 'item', label: 'Оружие',
      columns: withDamage ? [{ key: 'damage', label: 'Урон', kind: 'number' }] : [{ key: 'weight', label: 'Вес', kind: 'number' }],
      bindings: [{ label: 'Ударить', effect: 'hit', args: { power: { expr: withDamage ? '@damage' : '@weight' } } }],
    },
  },
  blocks: [{ key: 'main', label: 'Главное', parts: [{ table: 'sheet' }] }],
  sheets: { hero: { label: 'Герой' } },
  effects: { hit: { label: 'Удар', activation: 'manual', params: [{ key: 'power', label: 'Сила', kind: 'number' }], steps: [] } },
});

const shop = { records: [{ id: 'sword', table: 'weapon', label: 'Меч', cells: { damage: 5 } }, { id: 'axe', table: 'weapon', label: 'Топор', cells: { damage: 6 } }] };
const hero = { id: 'arven', systemId: 's', of: 'hero', name: 'Арвен', values: { hp: 7 }, has: [{ of: 'sword' }], effects: [] };

async function stand() {
  const db = openDatabase(':memory:');
  let idAt = 0;
  const ref = await Test.createTestingModule({
    imports: [AppModule.create({ database: db, now: () => `2026-12-03T00:00:${String(++idAt).padStart(2, '0')}.000Z`, newId: () => `id-${++idAt}`, die: () => 3 })],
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
    const fail = async (r: request.Test) => { const res = await call(r); expect(res.status).toBe(400); return JSON.stringify(res.body); };
    return { ok, fail, call };
  };
  const author = await user('Автор');
  const systemId = (await author.ok(http().post('/systems').send({ title: 'Правила', system: rules() }))).id as string;
  await author.ok(http().post(`/systems/${systemId}/publish`).send({}));
  const bookId = (await author.ok(http().post('/compendiums').send({ title: 'Лавка', systemId, compendium: shop }))).id as string;
  await author.ok(http().post(`/compendiums/${bookId}/publish`).send({}));
  const worldId = (await author.ok(http().post('/worlds').send({ title: 'Мир', systemId, compendiumIds: [bookId], sheets: [hero] }))).id as string;
  const breakRules = async () => {
    await author.ok(http().put(`/systems/${systemId}`).send({ title: 'Правила', system: rules(false) }));
    return author.ok(http().get(`/systems/${systemId}/books`));
  };
  return { db, http, user, author, systemId, bookId, worldId, breakRules, close: async () => { await app.close(); db.close(); } };
}

describe('подходит ли книга к правилам', () => {
  it('до публикации правил хозяин видит, какой книге они перестанут подходить; публикация не запрещена, а стол из мира с этой книгой не заводится', async () => {
    const s = await stand();
    expect(await s.author.ok(s.http().get(`/systems/${s.systemId}/books`))).toEqual([]);
    const misfits = await s.breakRules();
    expect(misfits).toMatchObject([{ id: s.bookId, title: 'Лавка', mine: true }]);
    expect(misfits[0].problems.map((p: { text: string }) => p.text).join(' ')).toContain('не заполнено «Вес»');
    await s.author.ok(s.http().post(`/systems/${s.systemId}/publish`).send({}));
    const refused = await s.author.fail(s.http().post('/rooms').send({ worldId: s.worldId, title: 'Стол' }));
    expect(refused).toContain('компендиум «Лавка» к правилам системы не подходит');
    await s.author.ok(s.http().patch(`/worlds/${s.worldId}`).send({ title: 'Мир переименован', compendiumIds: [s.bookId] }));
    await s.author.ok(s.http().patch(`/worlds/${s.worldId}`).send({ title: 'Мир', compendiumIds: [] }));
    await s.author.ok(s.http().post('/rooms').send({ worldId: s.worldId, title: 'Стол' }));
    expect(await s.author.fail(s.http().patch(`/worlds/${s.worldId}`).send({ title: 'Мир', compendiumIds: [s.bookId] }))).toContain('Лавка');
    expect(await s.author.fail(s.http().post('/worlds').send({ title: 'Ещё мир', systemId: s.systemId, compendiumIds: [s.bookId], sheets: [] }))).toContain('Лавка');
    await s.close();
  });

  it('проверка компендиума упала на битом черновике — компендиум в списке с «проверить не удалось», а не пустой список', async () => {
    const s = await stand();
    const broken = rules() as any;
    broken.tables.weapon.extends = 'нет-такой';
    await s.author.ok(s.http().put(`/systems/${s.systemId}`).send({ title: 'Правила', system: broken }));
    const list = await s.author.ok(s.http().get(`/systems/${s.systemId}/books`));
    expect(list).toMatchObject([{ id: s.bookId, problems: [{ where: 'Лавка' }] }]);
    expect(list[0].problems[0].text).toContain('проверить не удалось');
    await s.close();
  });

  it('план перевода называет каждую запись, которой не хватает значения, а не склеивает одинаковые тексты', async () => {
    const s = await stand();
    const roomId = (await s.author.ok(s.http().post('/rooms').send({ worldId: s.worldId, title: 'Стол' }))).id as string;
    await s.breakRules();
    await s.author.ok(s.http().post(`/systems/${s.systemId}/publish`).send({}));
    const plan = await s.author.ok(s.http().get(`/rooms/${roomId}/upgrade`));
    expect(plan.problems).toHaveLength(2);
    expect(plan.problems.join('\n')).toContain('Меч');
    expect(plan.problems.join('\n')).toContain('Топор');
    await s.close();
  });

  it('чужой список неподходящих книг не получает', async () => {
    const s = await stand();
    const other = await s.user('Чужой');
    const res = await s.http().get(`/systems/${s.systemId}/books`).set('Authorization', 'Bearer x');
    expect(res.status).toBeGreaterThanOrEqual(400);
    await expect(other.ok(s.http().get(`/systems/${s.systemId}/books`))).rejects.toThrow(/403|404/);
    await s.close();
  });

  it('стол на прежних правилах не переводится, пока книга не подходит', async () => {
    const s = await stand();
    const roomId = (await s.author.ok(s.http().post('/rooms').send({ worldId: s.worldId, title: 'Стол' }))).id as string;
    await s.breakRules();
    await s.author.ok(s.http().post(`/systems/${s.systemId}/publish`).send({}));
    expect(await s.author.fail(s.http().post(`/rooms/${roomId}/upgrade`).send({ to: 2 }))).toContain('Лавка');
    await s.close();
  });

  it('копия системы забирает книгу и мир: книга — черновик того, кто копирует, мир собирается на копии из копии книги', async () => {
    const s = await stand();
    const other = await s.user('Копирующий');
    const copyId = (await other.ok(s.http().post('/systems').send({ title: 'Правила — копия', system: rules() }))).id as string;
    const book = await other.ok(s.http().post(`/compendiums/${s.bookId}/copy`).send({ title: 'Лавка — копия', systemId: copyId }));
    const mine = await other.ok(s.http().get('/compendiums'));
    expect(mine.find((one: { id: string }) => one.id === book.id)).toMatchObject({ title: 'Лавка — копия', systemId: copyId });
    await other.ok(s.http().post(`/systems/${copyId}/publish`).send({}));
    await other.ok(s.http().post(`/compendiums/${book.id}/publish`).send({}));
    const world = await other.ok(s.http().post(`/worlds/${s.worldId}/copy`).send({ title: 'Мир — копия', systemId: copyId, compendiumIds: [book.id] }));
    const listed = (await other.ok(s.http().get('/worlds'))).find((one: { id: string }) => one.id === world.id);
    expect(listed).toMatchObject({ title: 'Мир — копия', systemId: copyId, compendiumIds: [book.id], sheetCount: 1 });
    await other.ok(s.http().post('/rooms').send({ worldId: world.id, title: 'Стол' }));
    await s.close();
  });

  it('копию правили до сборки мира: листы переводятся под правила копии — убранное поле уходит в архив, вещь из невзятого компендиума остаётся ссылкой и стол заводится', async () => {
    const s = await stand();
    const other = await s.user('Копирующий');
    const changed = rules() as any;
    changed.tables.sheet.columns = [{ key: 'life', label: 'Жизнь', kind: 'number', default: 3 }];
    const copyId = (await other.ok(s.http().post('/systems').send({ title: 'Правила — копия', system: changed }))).id as string;
    await other.ok(s.http().post(`/systems/${copyId}/publish`).send({}));
    const world = await other.ok(s.http().post(`/worlds/${s.worldId}/copy`).send({ title: 'Мир — копия', systemId: copyId, compendiumIds: [] }));
    const [sheet] = JSON.parse((s.db.raw.prepare('SELECT sheets FROM worlds WHERE id = ?').get(world.id) as { sheets: string }).sheets);
    expect(sheet.values.hp).toBeUndefined();
    expect(JSON.stringify(sheet.archive)).toContain('hp');
    await other.ok(s.http().post('/rooms').send({ worldId: world.id, title: 'Стол' }));
    await s.close();
  });

  it('копировать чужую книгу на чужую неопубликованную систему нельзя', async () => {
    const s = await stand();
    const other = await s.user('Копирующий');
    const draftId = (await s.author.ok(s.http().post('/systems').send({ title: 'Черновик', system: rules() }))).id as string;
    await expect(other.ok(s.http().post(`/compendiums/${s.bookId}/copy`).send({ title: 'x', systemId: draftId }))).rejects.toThrow(/404/);
    await s.close();
  });
});

describe('черновик, устаревший в другой вкладке', () => {
  it('сохранение и публикация правил и компендиума поверх чужой правки — отказ; со своей версией и без версии — проходят', async () => {
    const s = await stand();
    const { author, http, systemId, bookId } = s;
    const stale = (await author.ok(http().get(`/systems/${systemId}`))).updatedAt as string;
    const fresh = (await author.ok(http().put(`/systems/${systemId}`).send({ title: 'Правила', system: rules(), since: stale }))).updatedAt as string;
    const refused = async (r: request.Test) => { const res = await author.call(r); expect(res.status).toBe(409); return res.body.message as string; };
    expect(await refused(http().put(`/systems/${systemId}`).send({ title: 'Правила', system: rules(), since: stale }))).toContain('изменили в другом месте');
    expect(await refused(http().post(`/systems/${systemId}/publish`).send({ since: stale }))).toContain('изменили в другом месте');
    const published = (await author.ok(http().post(`/systems/${systemId}/publish`).send({ since: fresh }))).updatedAt as string;
    expect(published).not.toBe(fresh);
    await author.ok(http().post(`/systems/${systemId}/publish`));

    const oldBook = (await author.ok(http().get(`/compendiums/${bookId}`))).updatedAt as string;
    const newBook = (await author.ok(http().put(`/compendiums/${bookId}`).send({ title: 'Лавка', systemId, compendium: shop, since: oldBook }))).updatedAt as string;
    expect(await refused(http().post(`/compendiums/${bookId}/publish`).send({ since: oldBook }))).toContain('изменили в другом месте');
    await author.ok(http().post(`/compendiums/${bookId}/publish`).send({ since: newBook }));
    await s.close();
  });
});
