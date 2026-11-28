import { describe, it, expect } from 'vitest';
import { perform } from '../src/core/perform.ts';
import { authorize } from '../src/core/authorize.ts';
import type { Room } from '../src/core/authorize.ts';
import { faceOf, initialsOf, lookOf, looksProblem, withLooks } from '../src/model/looks.ts';
import { serializeSheet, deserializeSheet, SheetShapeError } from '../src/model/serialize.ts';
import { lintSystem } from '../src/model/lint.ts';
import { tidyLayout, renameLayoutColumn } from '../src/model/layout.ts';
import { pinnedTags } from '../src/model/pages.ts';
import type { System, Sheet, SheetLook, Compendium } from '../src/model/types.ts';

const system = { id: 'с', name: 'с', tables: {}, effects: {} } as unknown as System;
const book = { records: [] } as unknown as Compendium;
const sheet = (id: string, extra: Partial<Sheet> = {}): Sheet => ({ id, systemId: 'с', name: id, values: {}, has: [], effects: [], ...extra } as Sheet);

const T = 'https://pics.example/token.png';
const A = 'https://pics.example/art.png';
const human: SheetLook = { id: 'human', label: 'Человек', token: T, art: A };
const wolf: SheetLook = { id: 'wolf', label: 'Волк', art: 'https://pics.example/wolf.png' };
const mask: SheetLook = { id: 'mask', label: 'В маске', token: 'https://pics.example/mask.png' };

describe('облики листа: что показывать', () => {
  it('нет обликов — картинки нет, остаются инициалы', () => {
    expect(faceOf(sheet('а'))).toEqual({});
    expect(initialsOf('Арвен Быстрая-Тень')).toBe('АБ');
  });

  it('активный — выбранный, без выбора — первый', () => {
    expect(lookOf(sheet('а', { looks: [human, wolf] }))?.id).toBe('human');
    expect(lookOf(sheet('а', { looks: [human, wolf], look: 'wolf' }))?.id).toBe('wolf');
  });

  it('у активного облика нет токена — берётся токен первого; арт — так же', () => {
    expect(faceOf(sheet('а', { looks: [human, wolf], look: 'wolf' }))).toEqual({ label: 'Волк', token: T, art: wolf.art });
    expect(faceOf(sheet('а', { looks: [human, mask], look: 'mask' }))).toEqual({ label: 'В маске', token: mask.token, art: A });
    expect(faceOf(sheet('а', { looks: [wolf] }))).toEqual({ label: 'Волк', art: wolf.art });
  });
});

describe('облики листа: запись приводится к одному виду', () => {
  it('первый облик активен сам и не записывается; пустой список снимает оба ключа', () => {
    expect(withLooks(sheet('а'), [human, wolf], 'human')).toEqual(sheet('а', { looks: [human, wolf] }));
    expect(withLooks(sheet('а'), [human, wolf], 'wolf')).toEqual(sheet('а', { looks: [human, wolf], look: 'wolf' }));
    expect(withLooks(sheet('а', { looks: [human, wolf], look: 'wolf' }), [])).toEqual(sheet('а'));
  });

  it('перестановка списка облик не меняет; активный убран — активен первый', () => {
    const was = sheet('а', { looks: [human, wolf] });
    expect(lookOf(withLooks(was, [wolf, human], 'human'))?.id).toBe('human');
    expect(withLooks(was, [wolf, human]), 'активным был первый — он и остаётся').toEqual(sheet('а', { looks: [wolf, human], look: 'human' }));
    const chosen = sheet('а', { looks: [human, wolf], look: 'wolf' });
    expect(withLooks(chosen, [wolf, human])).toEqual(sheet('а', { looks: [wolf, human] }));
    expect(withLooks(chosen, [human, mask])).toEqual(sheet('а', { looks: [human, mask] }));
  });

  it('что не облик — отказ словами', () => {
    expect(looksProblem([human, wolf, mask])).toBeNull();
    expect(looksProblem([human, { ...wolf, id: 'human' }])).toMatch(/одним ключом/);
    expect(looksProblem([{ id: 'x', label: 'Пусто' }])).toMatch(/нужна картинка/);
    expect(looksProblem([{ id: 'x', label: 'Скрипт', token: 'javascript:alert(1)' }])).toMatch(/не ссылка/);
    expect(looksProblem([{ id: 'x', label: 'Длинный', art: `https://a.example/${'я'.repeat(2100)}` }])).toMatch(/не ссылка/);
    expect(looksProblem([{ id: 'волк', label: 'Волк', token: T }])).toMatch(/нет ключа/);
    expect(looksProblem([{ id: 'x', label: ' ', token: T }])).toMatch(/нет подписи/);
    expect(looksProblem([{ id: 'x', label: 'Лишнее', token: T, size: 3 }])).toMatch(/только подпись/);
    expect(looksProblem(Array.from({ length: 25 }, (_, n) => ({ id: `l${n}`, label: 'Облик', token: T })))).toMatch(/не больше 24/);
  });
});

describe('облики листа: хранятся в листе и переживают чтение', () => {
  it('лист с обликами читается тем же', () => {
    const was = sheet('а', { looks: [human, wolf], look: 'wolf' });
    const back = deserializeSheet(serializeSheet(was));
    expect(back).toEqual(was);
    expect(serializeSheet(back)).toBe(serializeSheet(was));
  });

  it('кривые облики в лист не проходят', () => {
    expect(() => serializeSheet(sheet('а', { looks: [] }))).toThrow(SheetShapeError);
    expect(() => serializeSheet(sheet('а', { look: 'wolf' }))).toThrow(/нет среди обликов/);
    expect(() => serializeSheet(sheet('а', { looks: [human, wolf], look: 'human' }))).toThrow(/не записывается/);
    expect(() => serializeSheet(sheet('а', { looks: [{ id: 'x', label: 'Пусто' }] as SheetLook[] }))).toThrow(/нужна картинка/);
  });
});

describe('облики листа: операция мира', () => {
  const world = (sheets: Sheet[]) => ({ system, compendium: book, clock: null, sheets, die: () => 1 });

  it('задаёт облики и активный, остальное в листе не трогает', () => {
    const out = perform(world([sheet('а', { values: { хп: 7 } }), sheet('б')]), { op: 'look', sheetId: 'а', looks: [human, wolf], look: 'wolf' });
    expect(out.kind).toBe('done');
    expect(out.sheets.find(s => s.id === 'а')).toEqual(sheet('а', { values: { хп: 7 }, looks: [human, wolf], look: 'wolf' }));
    expect(out.sheets.find(s => s.id === 'б')).toEqual(sheet('б'));
  });

  it('активного нет в списке, кривой облик, облик стола — отказ', () => {
    expect(() => perform(world([sheet('а')]), { op: 'look', sheetId: 'а', looks: [human], look: 'wolf' })).toThrow(/нет среди обликов/);
    expect(() => perform(world([sheet('а')]), { op: 'look', sheetId: 'а', looks: [{ id: 'x', label: 'Пусто' }] })).toThrow(/нужна картинка/);
    expect(() => perform(world([sheet('desk')]), { op: 'look', sheetId: 'desk', looks: [human] })).toThrow(/у стола обликов нет/);
  });
});

describe('облики листа: кто вправе', () => {
  const members = [
    { userId: 'ведущий', role: 'gm' as const, sheetId: null },
    { userId: 'игрок-а', role: 'player' as const, sheetId: 'а' },
    { userId: 'игрок-б', role: 'player' as const, sheetId: 'б' },
  ];
  const room: Room = { system, sheets: [sheet('а'), sheet('б')], members };
  const want = (sheetId: string) => ({ kind: 'world' as const, op: { op: 'look' as const, sheetId, looks: [human] } });

  it('владелец листа и ведущий — да, чужой игрок — нет', () => {
    expect(authorize(room, 'игрок-а', want('а'))).toBeNull();
    expect(authorize(room, 'ведущий', want('а'))).toBeNull();
    expect(authorize(room, 'игрок-б', want('а'))).not.toBeNull();
  });

  it('в личной комнате облик меняет владелец листа', () => {
    const solo: Room = { system, sheets: [sheet('а')], members: [members[1]!], solo: true };
    expect(authorize(solo, 'игрок-а', want('а'))).toBeNull();
  });
});

describe('«Проблемы»: блок на телефоне и второстепенные колонки', () => {
  const base = (blocks: unknown[]): System => ({
    id: 'x', name: 'x', effects: {},
    tables: {
      sheet: { shape: 'single', owner: 'sheet', columns: [{ key: 'hp', label: 'Хиты', kind: 'number' }] },
      skills: { label: 'Навыки', owner: 'sheet', key: 'word', rows: [{ value: 'run', label: 'Бег' }],
        columns: [{ key: 'rank', label: 'Ранг', kind: 'number' }, { key: 'total', label: 'Итог', kind: 'number', expr: { expr: '@row.rank + 1' } }] },
    },
    pages: [{ key: 'top', label: 'Шапка', top: true }, { key: 'main', label: 'Основное' }],
    blocks,
  } as unknown as System);
  const errors = (s: System) => lintSystem(s).filter(p => p.level === 'error').map(p => p.text);
  const about = (s: System) => errors(s).filter(text => /на телефоне/.test(text));

  it('отметка у обычного блока — без замечаний', () => {
    expect(about(base([
      { key: 'health', label: 'Здоровье', page: 'top', parts: [{ table: 'sheet' }] },
      { key: 'skills', label: 'Навыки', phone: 'fold', parts: [{ table: 'skills', minor: ['rank'] }] },
      { key: 'notes', label: 'Заметки', phone: 'hide', parts: [{ table: 'sheet' }] },
    ]))).toEqual([]);
  });

  it('отметка у блока шапки и у вложенного блока — ошибка', () => {
    const found = about(base([
      { key: 'health', label: 'Здоровье', page: 'top', phone: 'fold', parts: [{ table: 'sheet' }] },
      { key: 'skills', label: 'Навыки', parts: [{ table: 'skills' }] },
      { key: 'inner', label: 'Внутри', parent: 'skills', phone: 'hide', parts: [{ table: 'sheet' }] },
    ]));
    expect(found).toHaveLength(2);
    expect(found[0]).toMatch(/«Здоровье» стоит в шапке листа/);
    expect(found[1]).toMatch(/«Внутри» вложен/);
  });

  it('второстепенная колонка, которой в блоке нет, и «все колонки» — ошибка', () => {
    expect(about(base([{ key: 'skills', label: 'Навыки', parts: [{ table: 'skills', columns: ['total'], minor: ['rank'] }] }])))
      .toEqual([expect.stringMatching(/колонку «Ранг», а в блоке её нет/)]);
    expect(about(base([{ key: 'skills', label: 'Навыки', parts: [{ table: 'skills', minor: ['rank', 'total'] }] }])))
      .toEqual([expect.stringMatching(/все колонки таблицы «Навыки»/)]);
  });

  it('поля «на виду при прокрутке» — только у полей листа в блоке шапки; отметка переживает уборку и переименование', () => {
    const pinned = (blocks: unknown[]) => lintSystem(base(blocks)).filter(p => /на виду/.test(p.text)).map(p => p.text);
    const good = base([{ key: 'health', label: 'Здоровье', page: 'top', parts: [{ table: 'sheet', pin: ['hp'] }] }]);
    expect(lintSystem(good).filter(p => /на виду/.test(p.text))).toEqual([]);
    expect(pinnedTags(good)).toEqual(['hp']);
    expect(pinned([{ key: 'health', label: 'Здоровье', parts: [{ table: 'sheet', pin: ['hp'] }] }])).toEqual([expect.stringMatching(/стоит не в шапке листа/)]);
    expect(pinned([{ key: 'skills', label: 'Навыки', page: 'top', parts: [{ table: 'skills', pin: ['rank'] }] }])).toEqual([expect.stringMatching(/а не таблицу со строками/)]);
    expect(pinned([{ key: 'health', label: 'Здоровье', page: 'top', parts: [{ table: 'sheet', columns: ['hp'], pin: ['mp'] }] }])).toEqual([expect.stringMatching(/а в блоке его нет/)]);
    tidyLayout(good);
    expect(good.blocks![0]!.parts[0]!.pin).toEqual(['hp']);
    renameLayoutColumn(good, 'sheet', 'hp', 'hits');
    expect(good.blocks![0]!.parts[0]!.pin).toEqual(['hits']);
    tidyLayout(good);
    expect(good.blocks![0]!.parts[0]).not.toHaveProperty('pin');
    const moved = base([{ key: 'health', label: 'Здоровье', page: 'main', parts: [{ table: 'sheet', pin: ['hp'] }] }]);
    tidyLayout(moved);
    expect(moved.blocks![0]!.parts[0], 'блок ушёл из шапки — отметка снята').not.toHaveProperty('pin');
  });

  it('у полей листа (не таблицы со строками) второстепенных колонок нет', () => {
    expect(about(base([{ key: 'health', label: 'Здоровье', parts: [{ table: 'sheet', minor: ['hp'] }] }])))
      .toEqual([expect.stringMatching(/не таблица со строками/)]);
  });

  it('отметка переживает уборку раскладки и переименование колонки; ушедшая колонка уходит и из отметки', () => {
    const s = base([{ key: 'skills', label: 'Навыки', phone: 'fold', parts: [{ table: 'skills', minor: ['rank'] }] }]);
    tidyLayout(s);
    expect(s.blocks![0]).toMatchObject({ phone: 'fold', parts: [{ table: 'skills', minor: ['rank'] }] });
    renameLayoutColumn(s, 'skills', 'rank', 'level');
    expect(s.blocks![0]!.parts[0]!.minor).toEqual(['level']);
    tidyLayout(s);
    expect(s.blocks![0]!.parts[0]).not.toHaveProperty('minor');
  });
});
