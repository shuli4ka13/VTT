import { describe, it, expect } from 'vitest';
import { SAMPLE_WORLDS } from '../src/samples.ts';
import { forecastOf, availableActions, withBook, asksOf, flattenSystem, forgetFields } from '../src/index.ts';
import type { Sheet } from '../src/model/types.ts';

const worldOf = (name: string) => {
  const found = SAMPLE_WORLDS.find(one => one.system.name === name)!;
  return { ...found, ...withBook(flattenSystem(found.system), found.compendium), clock: null, sheets: found.sheets as unknown as Sheet[] };
};

const actionOf = (world: ReturnType<typeof worldOf>, sheetId: string, label: string) =>
  availableActions(world.sheets.find(one => one.id === sheetId)!, world).find(one => one.label === label)!;

describe('предпросмотр броска: «Будет: …»', () => {
  const dnd = worldOf('D&D 5e');
  const sword = actionOf(dnd, 'arven', 'Длинный меч · Удар');

  it('атака по цели: кость, прибавка подписью, порог полем цели с числом', () => {
    const seen = forecastOf(dnd, { actionId: sword.id, fromId: 'arven', toIds: ['goblin'] })!;
    expect(seen.dice).toBe('к20');
    expect(seen.bonus).toEqual({ label: 'Бонус атаки', value: 7 });
    expect(seen.versus).toMatchObject({ label: 'Класс брони', tag: 'ac', sheetIds: ['goblin'] });
    expect(typeof seen.versus!.value).toBe('number');
  });

  it('без цели бросок виден, порог — подписью без числа', () => {
    const seen = forecastOf(dnd, { actionId: sword.id, fromId: 'arven', toIds: [] })!;
    expect(seen.dice).toBe('к20');
    expect(seen.versus).toEqual({ label: 'Класс брони', sheetIds: [] });
  });

  it('заявка «с преимуществом» меняет запись кости и называется словами', () => {
    const seen = forecastOf(dnd, { actionId: sword.id, fromId: 'arven', toIds: ['goblin'], claims: { arven: ['advantage'] } })!;
    expect(seen.dice).toBe('2к20, лучшая');
    expect(seen.edits.length).toBeGreaterThan(0);
  });

  it('тайный порог — подписью, без числа', () => {
    const system = structuredClone(dnd.system);
    for (const table of Object.values(system.tables) as { columns?: { key: string; sees?: string }[] }[]) {
      for (const column of table.columns ?? []) if (column.key === 'ac') column.sees = 'gm';
    }
    forgetFields(system);
    const seen = forecastOf({ ...dnd, system }, { actionId: sword.id, fromId: 'arven', toIds: ['goblin'] })!;
    expect(seen.versus?.label).toBe('Класс брони');
    expect(seen.versus?.value).toBeUndefined();
  });

  it('предпросмотр не меняет листы', () => {
    const before = JSON.stringify(dnd.sheets);
    forecastOf(dnd, { actionId: sword.id, fromId: 'arven', toIds: ['goblin'] });
    expect(JSON.stringify(dnd.sheets)).toBe(before);
  });

  it('бросок поля подписан полем, порог по таблице — числом без цели', () => {
    const cp = worldOf('Киберпанк RED');
    const shot = actionOf(cp, 'silver', 'Тяжёлый пистолет · Выстрелить');
    const inputs = Object.fromEntries(asksOf(shot.id, cp).map(ask => [ask.key, ask.kind === 'number' ? 0 : null]));
    const seen = forecastOf(cp, { actionId: shot.id, fromId: 'silver', toIds: [], inputs })!;
    expect(seen.dice).toBe('к10');
    expect(seen.bonus?.label).toMatch(/^Пистолеты/);
    expect(seen.versus?.value).toBe(13);
    const lucky = forecastOf(cp, { actionId: shot.id, fromId: 'silver', toIds: [], inputs: { ...inputs, spend_luck: 1 } })!;
    expect(lucky.bonus?.value).toBe(seen.bonus?.value);
    expect(lucky.adds).toEqual([expect.objectContaining({ value: 1 })]);
  });

  it('встречный бросок цели — порога нет, строка только с костью', () => {
    const sr = worldOf('Shadowrun: Шестой мир');
    const shot = actionOf(sr, sr.sheets[0]!.id, '«Арес Предатор VI» · Выстрелить');
    const inputs = Object.fromEntries(asksOf(shot.id, sr).map(ask => [ask.key, ask.default ?? (ask.from ? (sr.system.tables[ask.from] as { rows?: { value: string }[] }).rows?.[0]?.value : 0)]));
    const seen = forecastOf(sr, { actionId: shot.id, fromId: sr.sheets[0]!.id, toIds: [sr.sheets[1]!.id], inputs })!;
    expect(seen.dice).toMatch(/^\d+к6$/);
    expect(seen.versus).toBeUndefined();
  });

  it('не заполнен вход, без которого не посчитать, — предпросмотра нет, а не падение', () => {
    const sr = worldOf('Shadowrun: Шестой мир');
    const shot = actionOf(sr, sr.sheets[0]!.id, '«Арес Предатор VI» · Выстрелить');
    expect(forecastOf(sr, { actionId: shot.id, fromId: sr.sheets[0]!.id, toIds: [sr.sheets[1]!.id], inputs: {} })).toBeNull();
  });

  it('действие без броска — предпросмотра нет', () => {
    const dash = actionOf(dnd, 'arven', 'Рывок');
    expect(forecastOf(dnd, { actionId: dash.id, fromId: 'arven', toIds: [] })).toBeNull();
  });
});
