import { describe, it, expect } from 'vitest';
import request from 'supertest';
import { Test } from '@nestjs/testing';
import { WsAdapter } from '@nestjs/platform-ws';
import type { RoomState, UpgradePlan, JournalEntry } from '@vtt/schema';
import { allowBigWorlds } from '../src/common/body-limit.ts';
import { AppModule } from '../src/app.module.ts';
import { openDatabase } from '../src/db/db.ts';
import { RoomsService } from '../src/rooms/rooms.service.ts';

const v1 = () => ({
  id: 's', name: 'Правила',
  tables: {
    sheet: { shape: 'single', owner: 'sheet', columns: [
      { key: 'might', label: 'Сила', kind: 'number', default: 10 },
      { key: 'luck', label: 'Удача', kind: 'number', default: 0 },
      { key: 'rank', label: 'Звание', kind: 'text' },
      { key: 'secret', label: 'Тайна', kind: 'number', sees: 'gm' },
    ] },
  },
  blocks: [{ key: 'main', label: 'Главное', parts: [{ table: 'sheet' }] }],
  sheets: { hero: { label: 'Герой' } },
  effects: {
    focus: { label: 'Сосредоточен', activation: 'passive' },
    ward: { label: 'Оберег', activation: 'passive', params: [{ key: 'amount', label: 'Сколько', kind: 'number' }] },
  },
});

const v2 = () => {
  const next = v1() as any;
  const columns = next.tables.sheet.columns as any[];
  columns.find(c => c.key === 'might').label = 'Мощь';
  next.tables.sheet.columns = columns.filter(c => c.key !== 'luck' && c.key !== 'secret');
  next.tables.sheet.columns.push({ key: 'will', label: 'Воля', kind: 'number', default: 7 });
  next.tables.sheet.columns.find((c: any) => c.key === 'rank').kind = 'number';
  return next;
};

const hero = (id: string, name: string) => ({ id, systemId: 's', of: 'hero', name, values: { might: 15, luck: 4, rank: 'капитан', secret: 9 }, has: [], effects: [] });

async function stand() {
  const db = openDatabase(':memory:');
  let idAt = 0;
  const ref = await Test.createTestingModule({
    imports: [AppModule.create({ database: db, now: () => '2026-11-28T00:00:00.000Z', newId: () => `id-${++idAt}`, die: () => 3 })],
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

  const systemId = (await author.ok(http().post('/systems').send({ title: 'Правила', system: v1() }))).id as string;
  const first = await author.ok(http().post(`/systems/${systemId}/publish`).send({}));
  const worldId = (await author.ok(http().post('/worlds').send({ title: 'Мир', systemId, compendiumIds: [], sheets: [hero('arven', 'Арвен'), hero('mirra', 'Мирра')] }))).id as string;
  const publishNext = async () => {
    await author.ok(http().put(`/systems/${systemId}`).send({ title: 'Правила', system: v2() }));
    return author.ok(http().post(`/systems/${systemId}/publish`).send({}));
  };
  const room = async () => {
    const roomId = (await gm.ok(http().post('/rooms').send({ worldId, title: 'Стол' }))).id as string;
    await player.ok(http().post(`/rooms/${roomId}/join`).send({}));
    await app.get(RoomsService).claimSheet(player.id, roomId, 'arven');
    const state = (by = gm): Promise<RoomState> => by.ok(http().get(`/rooms/${roomId}`));
    return { roomId, state };
  };
  return { app, db, http, author, gm, player, systemId, worldId, first, publishNext, room, close: async () => { await app.close(); db.close(); } };
}

describe('версии системы', () => {
  it('публикация даёт версию; новая публикация — новую, прежняя цела; без правок версия не растёт', async () => {
    const s = await stand();
    expect(s.first.version).toBe(1);
    expect((await s.author.ok(s.http().post(`/systems/${s.systemId}/publish`).send({}))).version, 'та же система — та же версия').toBe(1);
    expect((await s.publishNext()).version).toBe(2);
    const rows = s.db.raw.prepare('SELECT n, data FROM system_versions WHERE system_id = ? ORDER BY n').all(s.systemId) as { n: number; data: string }[];
    expect(rows.map(row => row.n)).toEqual([1, 2]);
    expect(JSON.parse(rows[0]!.data).tables.sheet.columns.map((c: { key: string }) => c.key)).toContain('luck');
    expect(JSON.parse(rows[1]!.data).tables.sheet.columns.map((c: { key: string }) => c.key)).not.toContain('luck');
    await s.close();
  });

  it('стол остаётся на своей версии, пока ведущий не перевёл: видит, что изменится, и переводит; значения на месте, ушедшее — в архиве', async () => {
    const s = await stand();
    const table = await s.room();
    expect((await table.state()).version).toEqual({ n: 1, latest: 1 });
    await s.publishNext();
    const before = await table.state();
    expect(before.version).toEqual({ n: 1, latest: 2 });
    expect(before.system.tables!.sheet!.columns!.map(c => c.key), 'правила стола прежние').toContain('luck');
    expect(before.sheets.find(sheet => sheet.id === 'arven')!.values).toMatchObject({ might: 15, luck: 4, rank: 'капитан' });

    const listed = async (by: typeof s.gm) => ((await by.ok(s.http().get('/rooms'))) as { id: string; behind?: true }[]).find(one => one.id === table.roomId)!;
    expect((await listed(s.gm)).behind, 'в списке столов ведущий видит, что стол отстал').toBe(true);
    expect((await listed(s.player)).behind, 'игроку отметка не нужна — переводит ведущий').toBeUndefined();

    expect((await s.player.call(s.http().get(`/rooms/${table.roomId}/upgrade`))).status, 'игрок разницу не запрашивает').toBe(403);
    expect((await s.player.call(s.http().post(`/rooms/${table.roomId}/upgrade`).send({ to: 2 }))).status, 'игрок не переводит').toBe(403);

    const plan = await s.gm.ok(s.http().get(`/rooms/${table.roomId}/upgrade`)) as UpgradePlan;
    expect(plan).toMatchObject({ from: 1, to: 2 });
    expect(plan.diff.added.map(note => note.label)).toEqual(['Воля']);
    expect(plan.diff.removed.map(note => note.label).sort()).toEqual(['Тайна', 'Удача']);
    expect(plan.diff.retyped.map(note => note.label)).toEqual(['Звание']);
    expect(plan.sheets.find(one => one.id === 'arven')!.archived.map(entry => entry.label).sort()).toEqual(['Звание', 'Тайна', 'Удача']);
    expect(plan.sheets.find(one => one.id === 'arven')!.warnings.some(text => /«Звание» сменило тип/.test(text))).toBe(true);
    expect((await table.state()).version, 'просмотр ничего не записал').toEqual({ n: 1, latest: 2 });

    expect((await s.gm.call(s.http().post(`/rooms/${table.roomId}/upgrade`).send({ to: 3 }))).status, 'не та версия — отказ').toBe(400);
    await s.gm.ok(s.http().post(`/rooms/${table.roomId}/upgrade`).send({ to: 2 }));

    const after = await table.state();
    expect(after.version).toEqual({ n: 2, latest: 2 });
    expect((await listed(s.gm)).behind, 'после перевода отметки нет').toBeUndefined();
    expect(after.system.tables!.sheet!.columns!.map(c => c.key)).toEqual(['might', 'rank', 'will']);
    const arven = after.sheets.find(sheet => sheet.id === 'arven')!;
    expect(arven.values).toEqual({ might: 15 });
    expect(arven.archive!.map(entry => [entry.label, entry.value, entry.why, entry.from]).sort()).toEqual([
      ['Звание', 'капитан', 'retyped', 1], ['Тайна', 9, 'removed', 1], ['Удача', 4, 'removed', 1],
    ]);
    expect(after.log.at(-1)!.text).toMatch(/версию правил 2/);

    const seen = (await table.state(s.player)).sheets.find(sheet => sheet.id === 'arven')!;
    expect(seen.archive!.map(entry => entry.label).sort(), 'скрытое поле игрок в архиве не видит').toEqual(['Звание', 'Удача']);

    const rooms = s.app.get(RoomsService);
    await rooms.setValue(s.player.id, table.roomId, 'arven', 'will', 12);
    expect((await table.state()).sheets.find(sheet => sheet.id === 'arven')!.values).toEqual({ might: 15, will: 12 });

    const journal = await s.gm.ok(s.http().get(`/rooms/${table.roomId}/journal`)) as JournalEntry[];
    expect(journal.find(entry => entry.op === 'upgrade')!.input).toEqual({ from: 1, to: 2 });
    expect((await s.gm.call(s.http().post(`/rooms/${table.roomId}/upgrade`).send({ to: 2 }))).status, 'уже на последней').toBe(400);
    await s.close();
  });

  it('убрать запись из архива может владелец листа', async () => {
    const s = await stand();
    const table = await s.room();
    await s.publishNext();
    await s.gm.ok(s.http().post(`/rooms/${table.roomId}/upgrade`).send({ to: 2 }));
    const rooms = s.app.get(RoomsService);
    await rooms.dropArchived(s.player.id, table.roomId, 'arven', 'luck');
    await expect(rooms.dropArchived(s.player.id, table.roomId, 'mirra', 'luck')).rejects.toThrow();
    const sheets = (await table.state()).sheets;
    expect(sheets.find(sheet => sheet.id === 'arven')!.archive!.some(entry => entry.tag === 'luck')).toBe(false);
    expect(sheets.find(sheet => sheet.id === 'mirra')!.archive!.some(entry => entry.tag === 'luck')).toBe(true);
    await s.close();
  });

  it('новый стол и лист без стола заводятся на последней версии — листы мира переведены, а не молча переехали', async () => {
    const s = await stand();
    await s.publishNext();
    const table = await s.room();
    const state = await table.state();
    expect(state.version).toEqual({ n: 2, latest: 2 });
    const arven = state.sheets.find(sheet => sheet.id === 'arven')!;
    expect(arven.values).toEqual({ might: 15 });
    expect(arven.archive!.map(entry => entry.label).sort()).toEqual(['Звание', 'Тайна', 'Удача']);

    const solo = await s.player.ok(s.http().post('/rooms').send({ worldId: s.worldId, title: 'Мирра', solo: { sheetId: 'mirra' } }));
    const mine = await s.player.ok(s.http().get(`/rooms/${solo.id as string}`)) as RoomState;
    expect(mine.version).toEqual({ n: 2, latest: 2 });
    expect(mine.sheets.find(sheet => sheet.id === 'mirra')!.values).toEqual({ might: 15 });
    await s.close();
  });

  it('лист без стола обновляет владелец; мира нет — перевода нет, состояние не падает', async () => {
    const s = await stand();
    const solo = await s.player.ok(s.http().post('/rooms').send({ worldId: s.worldId, title: 'Мирра', solo: { sheetId: 'mirra' } }));
    const roomId = solo.id as string;
    await s.publishNext();
    expect((await s.gm.call(s.http().get(`/rooms/${roomId}/upgrade`))).status, 'чужой не смотрит').toBeGreaterThanOrEqual(400);
    const plan = await s.player.ok(s.http().get(`/rooms/${roomId}/upgrade`)) as UpgradePlan;
    expect(plan.to).toBe(2);
    await s.player.ok(s.http().post(`/rooms/${roomId}/upgrade`).send({ to: 2 }));
    const mine = await s.player.ok(s.http().get(`/rooms/${roomId}`)) as RoomState;
    expect(mine.version).toEqual({ n: 2, latest: 2 });
    expect(mine.log.at(-1)!.text).toMatch(/Правила листа обновлены: версия 2/);

    await s.author.ok(s.http().delete(`/worlds/${s.worldId}`));
    const orphan = await s.player.ok(s.http().get(`/rooms/${roomId}`)) as RoomState;
    expect(orphan.version, 'мира нет — новой версии просто нет').toEqual({ n: 2, latest: 2 });
    expect((await s.player.call(s.http().get(`/rooms/${roomId}/upgrade`))).status).toBe(400);
    await s.close();
  });

  it('сохранение мира: присланные листы считаются собранными под последнюю версию — не переводятся второй раз, номер ставится последний', async () => {
    const s = await stand();
    await s.publishNext();
    const fresh = { ...hero('arven', 'Арвен'), values: { might: 15, rank: 5, will: 9 } };
    await s.author.ok(s.http().put(`/worlds/${s.worldId}`).send({ title: 'Мир', systemId: s.systemId, compendiumIds: [], sheets: [fresh] }));
    const row = s.db.raw.prepare('SELECT system_n AS n, sheets FROM worlds WHERE id = ?').get(s.worldId) as { n: number; sheets: string };
    expect(row.n).toBe(2);
    const saved = JSON.parse(row.sheets) as { values: object; archive?: unknown }[];
    expect(saved[0]!.values, 'число в поле, которое стало числом, в архив не уходит').toEqual({ might: 15, rank: 5, will: 9 });
    expect(saved[0]).not.toHaveProperty('archive');
    await s.close();
  });

  it('журнал после перевода не выдаёт игроку значение скрытого поля, которого в новых правилах уже нет', async () => {
    const s = await stand();
    const table = await s.room();
    const rooms = s.app.get(RoomsService);
    await rooms.setValue(s.gm.id, table.roomId, 'arven', 'secret', 42);
    await rooms.setValue(s.gm.id, table.roomId, 'arven', 'might', 16);
    await s.publishNext();
    await s.gm.ok(s.http().post(`/rooms/${table.roomId}/upgrade`).send({ to: 2 }));
    const forPlayer = JSON.stringify(await s.player.ok(s.http().get(`/rooms/${table.roomId}/journal`)));
    expect(forPlayer, 'значение скрытого поля').not.toContain('42');
    expect(forPlayer).not.toContain('"secret":');
    expect(forPlayer, 'открытое поле по-прежнему видно').toContain('"might":16');
    const forGm = JSON.stringify(await s.gm.ok(s.http().get(`/rooms/${table.roomId}/journal`)));
    expect(forGm).toContain('42');
    await s.close();
  });

  it('владельцу листа без стола план перевода не показывает скрытого; на английском запросе предупреждения — по-английски', async () => {
    const s = await stand();
    const solo = await s.player.ok(s.http().post('/rooms').send({ worldId: s.worldId, title: 'Мирра', solo: { sheetId: 'mirra' } }));
    await s.publishNext();
    const plan = await s.player.ok(s.http().get(`/rooms/${solo.id as string}/upgrade`)) as UpgradePlan;
    expect(plan.diff.removed.map(note => note.label)).toEqual(['Удача']);
    expect(plan.sheets[0]!.archived.map(entry => entry.label).sort()).toEqual(['Звание', 'Удача']);
    expect(JSON.stringify(plan)).not.toContain('Тайна');
    const english = (await s.player.call(s.http().get(`/rooms/${solo.id as string}/upgrade`).set('Accept-Language', 'en'))).body as UpgradePlan;
    expect(english.sheets[0]!.warnings.join(' ')).toMatch(/changed its type/);
    expect(english.sheets[0]!.warnings.join(' ')).not.toMatch(/[а-яё]{4,} [а-яё]{4,} [а-яё]{4,}/iu);
    await s.close();
  });

  it('стол с висящими эффектами (входы, привязка к якорю) переводится; журнал судит старые строки по прежним правилам, даже если поле потом открыли', async () => {
    const s = await stand();
    const table = await s.room();
    const rooms = s.app.get(RoomsService);
    s.db.raw.prepare('UPDATE room_sheets SET data = ? WHERE room_id = ? AND sheet_id = ?').run(JSON.stringify({
      ...hero('mirra', 'Мирра'),
      effects: [{ effectId: 'focus', inst: 'i1' }, { effectId: 'ward', args: { amount: 2 }, bond: { sheet: 'mirra', effect: 'focus', inst: 'i1' } }],
    }), table.roomId, 'mirra');
    await rooms.setValue(s.gm.id, table.roomId, 'arven', 'secret', 42);
    const opened = v1() as any;
    delete opened.tables.sheet.columns.find((c: any) => c.key === 'secret').sees;
    opened.tables.sheet.columns.push({ key: 'will', label: 'Воля', kind: 'number', default: 7 });
    await s.author.ok(s.http().put(`/systems/${s.systemId}`).send({ title: 'Правила', system: opened }));
    await s.author.ok(s.http().post(`/systems/${s.systemId}/publish`).send({}));
    const plan = await s.gm.ok(s.http().post(`/rooms/${table.roomId}/upgrade`).send({ to: 2 })) as UpgradePlan;
    expect(plan.to).toBe(2);
    const mirra = (await table.state()).sheets.find(sheet => sheet.id === 'mirra')!;
    expect(mirra.effects).toHaveLength(2);
    expect(s.db.raw.prepare('SELECT system_id AS id FROM rooms WHERE id = ?').get(table.roomId), 'стол помнит свою систему').toEqual({ id: s.systemId });
    await rooms.setValue(s.gm.id, table.roomId, 'arven', 'secret', 77);
    const journal = await s.player.ok(s.http().get(`/rooms/${table.roomId}/journal`)) as JournalEntry[];
    const sets = journal.filter(entry => entry.op === 'set');
    expect(JSON.stringify(sets[0]), 'строка до перевода: поле было «только ведущему»').not.toContain('42');
    expect(JSON.stringify(sets[1]), 'строка после перевода: поле открыто').toContain('77');
    await s.close();
  });

  it('мир пересобрали на другой системе — столу, заведённому на прежней, новую версию не предлагают и перевести его нельзя', async () => {
    const s = await stand();
    const table = await s.room();
    const otherId = (await s.author.ok(s.http().post('/systems').send({ title: 'Другие правила', system: v2() }))).id as string;
    await s.author.ok(s.http().post(`/systems/${otherId}/publish`).send({}));
    await s.author.ok(s.http().put(`/systems/${otherId}`).send({ title: 'Другие правила', system: { ...v2(), name: 'Другие' } }));
    await s.author.ok(s.http().post(`/systems/${otherId}/publish`).send({}));
    await s.author.ok(s.http().put(`/worlds/${s.worldId}`).send({ title: 'Мир', systemId: otherId, compendiumIds: [], sheets: [] }));
    expect((await table.state()).version, 'у чужой системы версия 2, но это не «новая версия» правил стола').toEqual({ n: 1, latest: 1 });
    const res = await s.gm.call(s.http().get(`/rooms/${table.roomId}/upgrade`));
    expect(res.status).toBe(400);
    expect(JSON.stringify(res.body)).toMatch(/на других правилах/);
    await s.close();
  });

  it('мир, сохранённый с номером прежней версии, переводится при сохранении; в журнале игрок не видит, какую запись архива убрал ведущий', async () => {
    const s = await stand();
    const table = await s.room();
    await s.publishNext();
    await s.author.ok(s.http().put(`/worlds/${s.worldId}`).send({ title: 'Мир', systemId: s.systemId, compendiumIds: [], sheets: [hero('arven', 'Арвен')], systemN: 1 }));
    const row = s.db.raw.prepare('SELECT system_n AS n, sheets FROM worlds WHERE id = ?').get(s.worldId) as { n: number; sheets: string };
    expect(row.n).toBe(2);
    const saved = JSON.parse(row.sheets) as { values: object; archive: { label: string }[] }[];
    expect(saved[0]!.values).toEqual({ might: 15 });
    expect(saved[0]!.archive.map(entry => entry.label).sort()).toEqual(['Звание', 'Тайна', 'Удача']);
    expect((await s.author.call(s.http().put(`/worlds/${s.worldId}`).send({ title: 'Мир', systemId: s.systemId, compendiumIds: [], sheets: [], systemN: 9 }))).status).toBe(400);

    await s.gm.ok(s.http().post(`/rooms/${table.roomId}/upgrade`).send({ to: 2 }));
    await s.app.get(RoomsService).dropArchived(s.gm.id, table.roomId, 'arven', 'secret');
    const journal = await s.player.ok(s.http().get(`/rooms/${table.roomId}/journal`)) as JournalEntry[];
    expect(journal.find(entry => entry.op === 'archive')!.input).toEqual({ sheetId: 'arven' });
    await s.close();
  });

  it('база без версий: системам заводится версия 1, мирам — номер 1; повторное открытие ничего не меняет', async () => {
    const { DatabaseSync } = await import('node:sqlite');
    const { mkdtempSync, rmSync } = await import('node:fs');
    const { tmpdir } = await import('node:os');
    const { join } = await import('node:path');
    const dir = mkdtempSync(join(tmpdir(), 'vtt-versions-'));
    const file = join(dir, 'old.db');
    const raw = new DatabaseSync(file);
    raw.exec(`CREATE TABLE published_systems (id TEXT PRIMARY KEY, title TEXT NOT NULL, owner_id TEXT NOT NULL, data TEXT NOT NULL, published_data TEXT, status TEXT NOT NULL DEFAULT 'draft', updated_at TEXT NOT NULL);
      CREATE TABLE worlds (id TEXT PRIMARY KEY, title TEXT NOT NULL, owner_id TEXT NOT NULL, system_id TEXT NOT NULL, compendium_ids TEXT NOT NULL, sheets TEXT NOT NULL, updated_at TEXT NOT NULL);
      CREATE TABLE rooms (id TEXT PRIMARY KEY, title TEXT NOT NULL, world_id TEXT NOT NULL, system TEXT NOT NULL, compendium TEXT NOT NULL, created_at TEXT NOT NULL);
      INSERT INTO published_systems VALUES ('s', 'Правила', 'u', '{"a":2}', '{"a":1}', 'published', 't');
      INSERT INTO published_systems VALUES ('d', 'Черновик', 'u', '{}', NULL, 'draft', 't');
      INSERT INTO worlds VALUES ('w', 'Мир', 'u', 's', '[]', '[]', 't');
      INSERT INTO rooms VALUES ('r', 'Стол', 'w', '{}', '{}', 't');`);
    raw.close();
    for (const round of [1, 2]) {
      const db = openDatabase(file);
      expect(db.raw.prepare('SELECT system_id, n, data FROM system_versions').all(), `открытие ${round}`).toEqual([{ system_id: 's', n: 1, data: '{"a":1}' }]);
      expect(db.raw.prepare('SELECT system_n FROM worlds').all()).toEqual([{ system_n: 1 }]);
      expect(db.raw.prepare('SELECT system_n FROM rooms').all()).toEqual([{ system_n: null }]);
      db.close();
    }
    rmSync(dir, { recursive: true, force: true });
  });
});
