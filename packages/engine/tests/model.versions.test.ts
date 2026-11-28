import { describe, it, expect } from 'vitest';
import { SAMPLE_WORLDS } from '../src/model/systems.ts';
import { flattenSystem } from '../src/model/inherit.ts';
import { fieldOf, forgetFields } from '../src/model/sheet-columns.ts';
import { availableActions } from '../src/events/actions.ts';
import { perform } from '../src/core/perform.ts';
import { authorize } from '../src/core/authorize.ts';
import { diffSystems, migrateSheet, migrateSheets, withoutArchived } from '../src/model/versions.ts';
import { sheetsFor } from '../src/model/roles.ts';
import { serializeSheet, deserializeSheet } from '../src/model/serialize.ts';
import { calcAll, newPass } from '../src/engine/calc.ts';
import { withLibrary } from '../src/model/owned.ts';
import type { System, Sheet, Compendium } from '../src/model/types.ts';

const v1 = (): System => ({
  id: 's', name: 'Правила',
  tables: {
    sheet: { shape: 'single', owner: 'sheet', columns: [
      { key: 'might', label: 'Сила', kind: 'number', default: 10 },
      { key: 'luck', label: 'Удача', kind: 'number', default: 0 },
      { key: 'rank', label: 'Звание', kind: 'text' },
      { key: 'secret', label: 'Тайна', kind: 'number', sees: 'gm' },
      { key: 'bonus', label: 'Прибавка', kind: 'number', default: 1 },
    ] },
    skills: { label: 'Навыки', owner: 'sheet', key: 'word', rows: [{ value: 'run', label: 'Бег' }, { value: 'swim', label: 'Плавание' }],
      columns: [{ key: 'rank', label: 'Ранг', kind: 'number' }] },
    gear: { shape: 'book', use: 'item', label: 'Снаряжение', columns: [{ key: 'charges', label: 'Заряды', kind: 'number', default: 3 }, { key: 'note', label: 'Пометка', kind: 'text' }] },
  },
  sheets: { hero: { label: 'Герой' }, beast: { label: 'Зверь' } },
  effects: {
    blessed: { label: 'Благословлён', activation: 'passive' },
    focus: { label: 'Сосредоточен', activation: 'passive' },
    shield: { label: 'Щит веры', activation: 'passive' },
  },
} as unknown as System);

const v2 = (): System => {
  const next = v1() as any;
  const columns = next.tables.sheet.columns as any[];
  columns.find(c => c.key === 'might').label = 'Мощь';
  next.tables.sheet.columns = columns.filter(c => c.key !== 'luck' && c.key !== 'secret');
  next.tables.sheet.columns.push({ key: 'will', label: 'Воля', kind: 'number', default: 7 });
  next.tables.sheet.columns.find((c: any) => c.key === 'rank').kind = 'number';
  const bonus = next.tables.sheet.columns.find((c: any) => c.key === 'bonus');
  delete bonus.default;
  bonus.expr = { expr: '@might + 1' };
  next.tables.skills.rows = [{ value: 'run', label: 'Бег' }];
  next.tables.gear.columns = [{ key: 'charges', label: 'Заряды', kind: 'number', default: 3 }];
  delete next.sheets.beast;
  delete next.effects.focus;
  return next as System;
};

const book = { records: [{ id: 'wand', table: 'gear', label: 'Жезл', cells: {} }] } as unknown as Compendium;

const hero = (): Sheet => ({
  id: 'hero', systemId: 's', of: 'beast', name: 'Арвен',
  values: { might: 15, luck: 4, rank: 'капитан', secret: 9, bonus: 5, 'skills.run.rank': 2, 'skills.swim.rank': 3 },
  has: [{ of: 'wand', values: { charges: 1, note: 'трещина' } }],
  effects: [{ effectId: 'blessed' }, { effectId: 'focus' }],
} as unknown as Sheet);

const pass = () => ({ was: v1(), next: v2(), bookWas: book, bookNext: book, from: 1 });

describe('разница версий правил', () => {
  it('называет появившиеся, исчезнувшие, сменившие тип и ставшие вычисляемыми поля; смена подписи — не разница', () => {
    const diff = diffSystems(v1(), v2());
    expect(diff.added.map(note => note.label)).toEqual(['Воля']);
    expect(diff.removed.map(note => note.label).sort()).toEqual(['Плавание', 'Тайна', 'Удача']);
    expect(diff.retyped).toEqual([{ tag: 'rank', label: 'Звание', was: 'слово', now: 'число' }]);
    expect(diff.computed.map(note => note.label)).toEqual(['Прибавка']);
    expect([...diff.added, ...diff.removed, ...diff.retyped, ...diff.computed].some(note => note.tag === 'might')).toBe(false);
  });

  it('одна и та же версия — пустая разница', () => {
    expect(diffSystems(v1(), v1())).toEqual({ added: [], removed: [], retyped: [], computed: [] });
  });
});

describe('перевод листа на новую версию правил', () => {
  it('значения остаются по тегам, новое поле читается начальным значением, ушедшее лежит в архиве с подписью и причиной', () => {
    const { sheet, archived, warnings } = migrateSheet(pass(), hero());
    expect(sheet.values).toEqual({ might: 15, 'skills.run.rank': 2 });
    const flat = flattenSystem(v2());
    const resolved = calcAll(flat, sheet, newPass(flat, sheet, { compendium: book }));
    expect(resolved.might).toBe(15);
    expect(resolved.will).toBe(7);
    expect(resolved.bonus).toBe(16);
    const byTag = Object.fromEntries(archived.map(entry => [entry.tag, entry]));
    expect(byTag.luck).toEqual({ tag: 'luck', label: 'Удача', value: 4, why: 'removed', from: 1 });
    expect(byTag.secret).toEqual({ tag: 'secret', label: 'Тайна', value: 9, why: 'removed', from: 1, sees: 'gm' });
    expect(byTag.rank).toMatchObject({ label: 'Звание', value: 'капитан', why: 'retyped' });
    expect(byTag.bonus).toMatchObject({ label: 'Прибавка', value: 5, why: 'computed' });
    expect(byTag['skills.swim.rank']).toMatchObject({ value: 3, why: 'removed' });
    expect(sheet.archive).toEqual(archived);
    expect(warnings.some(({ text }) => /«Звание» сменило тип/.test(text))).toBe(true);
    expect(warnings.some(({ text }) => /«Прибавка» теперь считается само/.test(text))).toBe(true);
  });

  it('значение вещи по ушедшей колонке — в архив, по живой — на месте; снятый эффект и тип листа — с предупреждением', () => {
    const { sheet, archived, warnings } = migrateSheet(pass(), hero());
    expect(sheet.has).toEqual([{ of: 'wand', values: { charges: 1 } }]);
    expect(archived.find(entry => entry.value === 'трещина')).toMatchObject({ label: 'Жезл: Пометка', why: 'removed' });
    expect(sheet.effects).toEqual([{ effectId: 'blessed' }]);
    expect(archived.find(entry => entry.why === 'effect')).toMatchObject({ tag: 'effect:focus', label: 'Сосредоточен' });
    expect(sheet).not.toHaveProperty('of');
    expect(warnings.some(({ text }) => /типа листа «Зверь»/.test(text))).toBe(true);
    expect(warnings.some(({ text }) => /эффекта «Сосредоточен»/.test(text))).toBe(true);
  });

  it('повторный перевод дописывает архив, запись с тем же тегом заменяется; убранная запись уходит, пустой архив не хранится', () => {
    const first = migrateSheet(pass(), hero()).sheet;
    const again = migrateSheet({ ...pass(), was: v2(), next: v2(), from: 2 }, first);
    expect(again.sheet).toEqual(first);
    expect(again.archived).toEqual([]);
    const cut = withoutArchived(first, 'luck');
    expect(cut.archive!.some(entry => entry.tag === 'luck')).toBe(false);
    const empty = first.archive!.reduce((sheet, entry) => withoutArchived(sheet, entry.tag), first);
    expect(empty).not.toHaveProperty('archive');
  });

  it('переведённый лист проходит сторож и читается тем же', () => {
    const { sheet } = migrateSheet(pass(), hero());
    expect(deserializeSheet(serializeSheet(sheet))).toEqual({ ...sheet, values: Object.fromEntries(Object.entries(sheet.values).sort(([a], [b]) => a.localeCompare(b))) });
  });

  it('выбор из таблицы, строки которой в новой версии нет, уходит в архив; живой выбор остаётся', () => {
    const base = (rows: string[]): System => ({
      id: 's', name: 'Правила', effects: {},
      tables: {
        classes: { label: 'Классы', key: 'word', rows: rows.map(value => ({ value, label: value })), columns: [{ key: 'die', label: 'Кость', kind: 'number' }] },
        sheet: { shape: 'single', owner: 'sheet', columns: [
          { key: 'job', label: 'Класс', kind: 'choice', from: 'classes' },
          { key: 'side', label: 'Второй класс', kind: 'choice', from: 'classes' },
        ] },
      },
    } as unknown as System);
    const sheet = { id: 'a', systemId: 's', name: 'Арвен', values: { job: 'rogue', side: 'fighter' }, has: [], effects: [] } as unknown as Sheet;
    const { sheet: moved, archived, warnings } = migrateSheet({ was: base(['fighter', 'rogue']), next: base(['fighter']), from: 1 }, sheet);
    expect(moved.values).toEqual({ side: 'fighter' });
    expect(archived).toEqual([{ tag: 'job', label: 'Класс', value: 'rogue', why: 'retyped', from: 1 }]);
    expect(warnings).toHaveLength(1);
    const same = migrateSheet({ was: base(['fighter']), next: base(['fighter']), from: 1 }, sheet);
    expect(same.sheet, 'выбор, которого не было и в прежних правилах, перевод не трогает').toEqual(sheet);
  });

  it('поле переехало с листа к столу — значение со своего листа уходит в архив, разница называет поле', () => {
    const base = (owner: string): System => ({
      id: 's', name: 'Правила', effects: {},
      tables: { fate: { shape: 'single', owner, columns: [{ key: 'doom', label: 'Рок', kind: 'number' }] } },
    } as unknown as System);
    const sheet = { id: 'a', systemId: 's', name: 'Арвен', values: { doom: 3 }, has: [], effects: [] } as unknown as Sheet;
    const { sheet: moved, archived } = migrateSheet({ was: base('sheet'), next: base('desk'), from: 1 }, sheet);
    expect(moved.values).toEqual({});
    expect(archived).toMatchObject([{ tag: 'doom', label: 'Рок', value: 3, why: 'retyped' }]);
    expect(diffSystems(base('sheet'), base('desk')).retyped.map(note => note.tag)).toEqual(['doom']);
  });

  it('колонка вещи стала считаться сама — в архив с предупреждением; скрытая с листа колонка значение хранит', () => {
    const next = v1() as any;
    next.tables.gear.columns = [
      { key: 'charges', label: 'Заряды', kind: 'number', expr: { expr: '2 + 2' } },
      { key: 'note', label: 'Пометка', kind: 'text', onSheet: false },
    ];
    const { sheet, archived, warnings } = migrateSheet({ ...pass(), next }, hero());
    expect(sheet.has).toEqual([{ of: 'wand', values: { note: 'трещина' } }]);
    expect(archived.find(entry => entry.label === 'Жезл: Заряды')).toMatchObject({ value: 1, why: 'computed' });
    expect(warnings.some(({ text }) => /«Жезл: Заряды» теперь считается само/.test(text))).toBe(true);
  });

  it('два экземпляра снятого эффекта — одна запись архива; запись скрытого поля, ставшего другим, прячется по более узкому кругу', () => {
    const twice = { ...hero(), effects: [{ effectId: 'focus', inst: 'a' }, { effectId: 'focus', inst: 'b' }] } as unknown as Sheet;
    const out = migrateSheet(pass(), twice);
    expect(out.sheet.archive!.filter(entry => entry.tag === 'effect:focus')).toHaveLength(1);
    const next = v1() as any;
    next.tables.sheet.columns.find((c: any) => c.key === 'rank').kind = 'number';
    next.tables.sheet.columns.find((c: any) => c.key === 'rank').sees = 'gm';
    const narrowed = migrateSheet({ ...pass(), next }, hero());
    expect(narrowed.archived.find(entry => entry.tag === 'rank')).toMatchObject({ sees: 'gm' });
  });

  it('сторож пропускает то, что пишет сам движок: входы и привязку висящего эффекта, значение-список', () => {
    const live = { ...hero(), values: { might: 15, tags: ['a', 'b'] },
      effects: [{ effectId: 'shield', inst: 'i1', args: { amount: 2, who: 'hero', kinds: ['fire'] }, bond: { sheet: 'holder', effect: 'focus', inst: 'i1' } }] } as unknown as Sheet;
    expect(deserializeSheet(serializeSheet(live))).toEqual({ ...live, values: { might: 15, tags: ['a', 'b'] } });
    expect(() => serializeSheet({ ...live, effects: [{ effectId: 'shield', args: { deep: { no: 1 } } }] })).toThrow(/обязано быть скаляром/);
    expect(() => serializeSheet({ ...live, values: { nested: { no: 1 } } })).toThrow(/скаляром/);
  });

  it('снят держатель привязки — держимое на других листах снято вместе с ним, висящих привязок нет', () => {
    const holder = { ...hero(), id: 'holder', of: 'hero', effects: [{ effectId: 'focus', inst: 'i1' }] } as unknown as Sheet;
    const held = { ...hero(), id: 'held', of: 'hero', effects: [{ effectId: 'shield', bond: { sheet: 'holder', effect: 'focus', inst: 'i1' } }, { effectId: 'blessed' }] } as unknown as Sheet;
    const stray = { ...hero(), id: 'stray', of: 'hero', effects: [{ effectId: 'shield', bond: { sheet: 'nobody', effect: 'focus' } }] } as unknown as Sheet;
    const out = migrateSheets(pass(), [holder, held, stray]);
    expect(out[0]!.sheet.effects).toEqual([]);
    expect(out[1]!.sheet.effects).toEqual([{ effectId: 'blessed' }]);
    expect(out[1]!.archived.some(entry => entry.tag === 'effect:shield')).toBe(true);
    expect(out[2]!.sheet.effects, 'привязка, которой не было и до перевода, не трогается').toEqual(stray.effects);
  });
});

describe('архив листа: кто видит и кто убирает', () => {
  const room = () => {
    const moved = migrateSheet(pass(), hero()).sheet;
    return { system: flattenSystem(v2()), sheets: [moved, { ...moved, id: 'other', archive: undefined } as unknown as Sheet] };
  };

  it('запись скрытого поля игрок не получает, ведущий получает', () => {
    const { system, sheets } = room();
    const forPlayer = sheetsFor(system, sheets, { gm: false, sheetId: 'hero' });
    expect(forPlayer[0]!.archive!.some(entry => entry.tag === 'secret')).toBe(false);
    expect(forPlayer[0]!.archive!.some(entry => entry.tag === 'luck')).toBe(true);
    const forGm = sheetsFor(system, sheets, { gm: true, sheetId: null });
    expect(forGm[0]!.archive!.some(entry => entry.tag === 'secret')).toBe(true);
  });

  it('служебную запись («никому») не получает и владелец; значение по тегу, которого в правилах нет, игроку не уходит', () => {
    const { system, sheets } = room();
    const service = { ...sheets[0]!, archive: [...sheets[0]!.archive!, { tag: 'tick', label: 'Счётчик', value: 3, why: 'removed' as const, sees: 'none' as const }], values: { ...sheets[0]!.values, ghost: 7 } } as Sheet;
    const forOwner = sheetsFor(system, [service], { gm: false, sheetId: 'hero' })[0]!;
    expect(forOwner.archive!.some(entry => entry.tag === 'tick')).toBe(false);
    expect(forOwner.values).not.toHaveProperty('ghost');
    const forGm = sheetsFor(system, [service], { gm: true, sheetId: null })[0]!;
    expect(forGm.archive!.some(entry => entry.tag === 'tick')).toBe(true);
    expect(forGm.values).toHaveProperty('ghost', 7);
  });

  it('скрытую запись владелец убрать не может — отказ теми же словами, что «записи нет»', () => {
    const { system, sheets } = room();
    const members = [{ userId: 'mine', role: 'player' as const, sheetId: 'hero' }];
    const hidden = authorize({ system, sheets, members }, 'mine', { kind: 'world', op: { op: 'archive', sheetId: 'hero', tag: 'secret' } });
    expect(hidden).toMatch(/такой записи нет/);
    expect(authorize({ system, sheets, members }, 'mine', { kind: 'world', op: { op: 'archive', sheetId: 'hero', tag: 'nope' } })).toBeNull();
  });

  it('убирает запись владелец листа или ведущий; чужой игрок — нет; записи нет — отказ', () => {
    const { system, sheets } = room();
    const members = [
      { userId: 'gm', role: 'gm' as const, sheetId: null },
      { userId: 'mine', role: 'player' as const, sheetId: 'hero' },
      { userId: 'their', role: 'player' as const, sheetId: 'other' },
    ];
    const want = { kind: 'world' as const, op: { op: 'archive' as const, sheetId: 'hero', tag: 'luck' } };
    expect(authorize({ system, sheets, members }, 'mine', want)).toBeNull();
    expect(authorize({ system, sheets, members }, 'gm', want)).toBeNull();
    expect(authorize({ system, sheets, members }, 'their', want)).not.toBeNull();
    const world = { system, compendium: book, clock: null, sheets, die: () => 1 };
    const out = perform(world, want.op);
    expect(out.sheets.find(sheet => sheet.id === 'hero')!.archive!.some(entry => entry.tag === 'luck')).toBe(false);
    expect(() => perform(world, { op: 'archive', sheetId: 'hero', tag: 'nope' })).toThrow(/такой записи нет/);
  });
});

describe('тождество: перевод на ту же версию ничего не меняет', () => {
  const plain = (sheet: Sheet) => JSON.parse(JSON.stringify(sheet));
  let total = 0;

  for (const world of SAMPLE_WORLDS as { system: System; compendium: Compendium; sheets: Sheet[] }[]) {
    it(`${world.system.name}: листы образца и листы после сыгранных действий`, () => {
      const system = world.system;
      const flat = flattenSystem(system);
      const full = withLibrary(flat, world.compendium);
      const same = { was: system, next: system, bookWas: full, bookNext: full, from: 1 };
      let sheets = world.sheets;
      let played = 0;
      for (const sheet of world.sheets) {
        const actions = availableActions(sheets.find(one => one.id === sheet.id)!, { system: flat, compendium: full }).slice(0, 4);
        for (const action of actions) {
          const other = world.sheets.find(one => one.id !== sheet.id && one.of === sheet.of)?.id ?? sheet.id;
          for (const toIds of [[sheet.id], [other], []]) {
            try {
              const out = perform({ system: flat, compendium: full, clock: null, sheets, die: sides => Math.ceil(sides / 2) },
                { op: 'act', intent: { actionId: action.id, fromId: sheet.id, toIds } });
              if (out.kind === 'done') { sheets = out.sheets; played += 1; break; }
            } catch { continue; }
          }
        }
      }
      total += played;
      for (const [stage, list] of [['образец', world.sheets], ['после действий', sheets]] as const) {
        const out = migrateSheets(same, list);
        for (const [at, one] of out.entries()) {
          expect(one.archived, `${stage}: ${list[at]!.id}`).toEqual([]);
          expect(one.warnings, `${stage}: ${list[at]!.id}`).toEqual([]);
          expect(plain(one.sheet), `${stage}: ${list[at]!.id}`).toEqual(plain(list[at]!));
          expect(() => serializeSheet(one.sheet), `${stage}: ${list[at]!.id} проходит сторож`).not.toThrow();
        }
      }
      const unknown = world.sheets.flatMap(sheet => Object.keys(sheet.values).filter(tag => fieldOf(flat, tag)?.value.kind !== 'stored').map(tag => `${sheet.id}.${tag}`));
      expect(unknown, 'в values образца лежат только хранимые поля').toEqual([]);
      forgetFields(flat);
    });
  }

  it('в образцах что-то действительно сыграно — листы «после действий» не те же, что образцовые', () => {
    expect(total).toBeGreaterThan(5);
  });
});
