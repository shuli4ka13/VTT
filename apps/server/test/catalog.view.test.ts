import { describe, it, expect } from 'vitest';
import request from 'supertest';
import { Test } from '@nestjs/testing';
import { WsAdapter } from '@nestjs/platform-ws';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { allowBigWorlds } from '../src/common/body-limit.ts';
import { AppModule } from '../src/app.module.ts';
import { openDatabase } from '../src/db/db.ts';

const dnd = () => JSON.parse(readFileSync(fileURLToPath(new URL('../../../samples/dnd5e.lite.world.json', import.meta.url)), 'utf8')) as { system: any; compendium: any };

describe('чужую опубликованную систему и книгу можно прочитать, сохранить — нельзя', () => {
  it('читает другой пользователь; правка отказывает', async () => {
    const db = openDatabase(':memory:');
    let idAt = 0;
    const ref = await Test.createTestingModule({
      imports: [AppModule.create({ database: db, now: () => '2026-12-04T00:00:00.000Z', newId: () => `id-${++idAt}`, die: () => 1 })],
    }).compile();
    const app = ref.createNestApplication({ bodyParser: false });
    allowBigWorlds(app);
    app.useWebSocketAdapter(new WsAdapter(app));
    await app.init();
    await app.listen(0, '127.0.0.1');
    const http = () => request(app.getHttpServer());
    const user = async (name: string) => {
      const login = await http().post('/auth/login').send({ name });
      return (r: request.Test) => r.set('Authorization', `Bearer ${login.body.token as string}`);
    };
    const owner = await user('Автор');
    const guest = await user('Гость');
    const { system, compendium } = dnd();

    const systemId = (await owner(http().post('/systems').send({ title: system.name, system }))).body.id as string;
    const bookId = (await owner(http().post('/compendiums').send({ title: 'Книга', systemId, compendium }))).body.id as string;
    expect((await owner(http().post(`/systems/${systemId}/publish`).send({}))).status).toBeLessThan(300);
    expect((await owner(http().post(`/compendiums/${bookId}/publish`).send({}))).status).toBeLessThan(300);

    const readSystem = await guest(http().get(`/systems/${systemId}`));
    expect(readSystem.status).toBe(200);
    expect(readSystem.body.system.name).toBe(system.name);
    const readBook = await guest(http().get(`/compendiums/${bookId}`));
    expect(readBook.status).toBe(200);
    expect(readBook.body.compendium.records.length).toBe(compendium.records.length);

    const saveSystem = await guest(http().put(`/systems/${systemId}`).send({ title: 'Взлом', system }));
    expect(saveSystem.status).toBeGreaterThanOrEqual(400);
    const saveBook = await guest(http().put(`/compendiums/${bookId}`).send({ title: 'Взлом', systemId, compendium }));
    expect(saveBook.status).toBeGreaterThanOrEqual(400);

    const again = await guest(http().get(`/systems/${systemId}`));
    expect(again.body.title).toBe(system.name);
    await app.close();
  });
});
