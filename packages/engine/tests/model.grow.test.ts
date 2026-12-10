import { describe, it, expect } from 'vitest';
import { perform } from '../src/core/perform.ts';
import { growthOf, fieldShown } from '../src/model/grow.ts';
import { heldBy } from '../src/model/owned.ts';
import { grantedTo } from '../src/engine/effects.ts';
import { availableActions } from '../src/events/actions.ts';
import { fieldOf } from '../src/model/sheet-columns.ts';
import { lintSystem } from '../src/model/lint.ts';
import type { System, Sheet, Compendium } from '../src/model/types.ts';

const system = {
  id: 'grow', name: 'Рост',
  tables: {
    klass: {
      label: 'Классы', key: 'word',
      rows: [
        { value: 'plut', label: 'Плут', grow: [
          { at: 1, gives: [{ record: 'sneak' }, { field: 'sneak_dice' }] },
          { at: 2, gives: [{ effect: 'cunning' }] },
          { at: 3, picks: [{ key: 'sub', label: 'Подкласс', only: ['thief', 'killer'] }] },
        ] },
        { value: 'voin', label: 'Воин', grow: [{ at: 1, gives: [{ effect: 'second_wind' }] }] },
      ],
    },
    list: { shape: 'single', columns: [
      { key: 'class_name', label: 'Класс', kind: 'choice', from: 'klass', grows: { level: 'uroven' } },
      { key: 'uroven', label: 'Уровень', kind: 'number', default: 1 },
      { key: 'sneak_dice', label: 'Кости скрытой атаки', kind: 'number', default: 1, grown: true },
    ] },
    feature: { shape: 'book', use: 'action', label: 'Умение', columns: [], bindings: [{ label: 'Применить', effect: 'use', args: {} }] },
  },
  effects: {
    use: { label: 'Применить', activation: 'manual', steps: [] },
    cunning: { label: 'Хитрое действие', activation: 'manual', steps: [] },
    second_wind: { label: 'Второе дыхание', activation: 'manual', steps: [] },
  },
} as unknown as System;

const compendium = { records: [
  { id: 'sneak', table: 'feature', label: 'Скрытая атака', cells: {} },
  { id: 'thief', table: 'feature', label: 'Вор', cells: {} },
  { id: 'killer', table: 'feature', label: 'Убийца', cells: {} },
  { id: 'rapier', table: 'feature', label: 'Рапира', cells: {} },
] } as unknown as Compendium;

const sheet = (klass: string, uroven: number, has: Sheet['has'] = []): Sheet =>
  ({ id: 'sil', systemId: 'grow', name: 'Силь', values: { class_name: klass, uroven }, has, effects: [] } as unknown as Sheet);

const world = (one: Sheet) => ({ system, compendium, clock: null, sheets: [one], die: () => 1, newId: () => 'н' });

describe('классы с развитием', () => {
  it('плут 1 → 3: Скрытая атака, поле костей, Хитрое действие и открытый выбор подкласса — без ручных записей', () => {
    expect(growthOf(system, sheet('plut', 1))).toMatchObject({ effects: [], records: ['sneak'], fields: ['sneak_dice'], slots: [] });
    const third = growthOf(system, sheet('plut', 3));
    expect(third).toMatchObject({ effects: ['cunning'], records: ['sneak'], fields: ['sneak_dice'] });
    expect(third.slots).toEqual([{ slot: 'plut:sub', row: 'plut', at: 3, key: 'sub', label: 'Подкласс', count: 1, only: ['thief', 'killer'], chosen: [] }]);
    expect(heldBy(system, sheet('plut', 3), compendium).map(one => one.key)).toEqual(['sneak']);
    expect(grantedTo(system, sheet('plut', 3), compendium)).toContain('cunning');
    expect(availableActions(sheet('plut', 3), { system, compendium }).map(action => action.id)).toEqual(expect.arrayContaining(['sneak:0', '+cunning']));
  });

  it('у воина нет поля «кости скрытой атаки» и нет умений плута', () => {
    const field = fieldOf(system, 'sneak_dice')!;
    expect(fieldShown(system, sheet('voin', 3), field)).toBe(false);
    expect(fieldShown(system, sheet('plut', 1), field)).toBe(true);
    expect(heldBy(system, sheet('voin', 3), compendium)).toEqual([]);
    expect(grantedTo(system, sheet('voin', 3), compendium)).toEqual(['second_wind']);
  });

  it('выдача не дублирует запись, которая уже стоит на листе руками', () => {
    expect(heldBy(system, sheet('plut', 1, [{ of: 'sneak' }]), compendium).map(one => one.key)).toEqual(['sneak']);
  });

  it('выбор проверяет операция: закрытый слот, чужая запись, слот полон — отказ; верный — запись с пометкой', () => {
    const add = (one: Sheet, id: string) => perform(world(one), { op: 'belonging', sheetId: 'sil', list: 'has', id, on: true, pick: 'plut:sub' } as never);
    expect(() => add(sheet('plut', 2), 'thief')).toThrow('выбора «plut:sub» у листа сейчас нет');
    expect(() => add(sheet('plut', 3), 'rapier')).toThrow('в этот выбор не входит');
    const done = add(sheet('plut', 3), 'thief');
    const chosen = done.kind === 'done' ? done.sheets[0]! : null;
    expect(chosen?.has).toEqual([{ of: 'thief', pick: 'plut:sub' }]);
    expect(() => add(chosen!, 'killer')).toThrow('этот выбор уже сделан');
  });

  it('выбор при закрытом слоте не действует: уровень понизили — подкласса нет, вернули — снова есть', () => {
    const has = [{ of: 'thief', pick: 'plut:sub' }];
    expect(heldBy(system, sheet('plut', 3, has), compendium).map(one => one.key)).toEqual(['thief', 'sneak']);
    expect(heldBy(system, sheet('plut', 2, has), compendium).map(one => one.key)).toEqual(['sneak']);
    expect(heldBy(system, sheet('voin', 3, has), compendium)).toEqual([]);
  });

  it('«Проблемы»: развитие у не-выбора, выдача несуществующего, выбор без источника, правка уровня «пока висит»', () => {
    const broken = structuredClone(system) as System;
    (broken.tables!.klass!.rows![0]!.grow![1]!.gives as unknown[]).push({ effect: 'nope' });
    (broken.tables!.klass!.rows![0]!.grow![2]!.picks as unknown[]).push({ key: 'style', label: 'Стиль' });
    broken.effects.haste = { label: 'Спешка', activation: 'passive', modifiers: [{ kind: 'value', target: 'uroven', op: 'add', value: { expr: '1' } }] } as never;
    const texts = lintSystem(broken, compendium).map(p => p.text);
    expect(texts).toEqual(expect.arrayContaining([
      '«Плут», ступень 2: эффекта «nope» нет',
      '«Плут», выбор «Стиль»: не сказано, из чего выбирать',
      'правка «пока висит» меняет «Уровень» — по нему растёт класс, его вводят, а не считают',
    ]));
    expect(lintSystem(system, compendium).filter(p => p.level === 'error')).toEqual([]);
  });
});

describe('развитие и связи', () => {
  it('переименование поля уровня ведёт «развитие по полю»; поле класса в выдаче — тоже', async () => {
    const { renameDeep } = await import('../src/model/rename.ts');
    const renamed = renameDeep(system, new Map([['uroven', 'level'], ['sneak_dice', 'sneak']]));
    const column = renamed.tables!.list!.columns!.find(one => one.key === 'class_name')!;
    expect(column.grows).toEqual({ level: 'level' });
    expect(renamed.tables!.klass!.rows![0]!.grow![0]!.gives).toEqual([{ record: 'sneak' }, { field: 'sneak' }]);
  });

  it('кусок с таблицей классов в корне несёт развитие и всё выданное; попутно перенесённая таблица — без развития', async () => {
    const { bringIn } = await import('../src/model/bring.ts');
    const donor = { ...system, library: compendium.records } as System;
    const empty = { id: 'new', name: 'Новая', effects: {}, tables: {} } as unknown as System;
    const whole = bringIn(empty, donor, [{ kind: 'table', key: 'klass' }]).system;
    expect(Object.keys(whole.effects).sort()).toEqual(['cunning', 'second_wind', 'use']);
    expect((whole.library ?? []).map(one => one.id).sort()).toEqual(['killer', 'sneak', 'thief']);
    expect(whole.tables!.klass!.rows![0]!.grow).toBeDefined();
    expect(whole.tables!.list!.columns!.find(column => column.key === 'sneak_dice')!.grown).toBe(true);
    const side = bringIn(empty, donor, [{ kind: 'field', key: 'class_name' }]).system;
    expect(side.tables!.klass!.rows!.every(row => row.grow === undefined)).toBe(true);
    expect(Object.keys(side.effects)).toEqual([]);
    expect(side.tables!.list!.columns!.map(column => column.key)).toEqual(['class_name', 'uroven']);
    expect(side.tables!.list!.columns![0]!.grows).toEqual({ level: 'uroven' });
  });

  it('«вернуть как было» у попутно перенесённой таблицы классов не возвращает развитие', async () => {
    const { knowContent, forgetContent, takePiece, restorePart } = await import('../src/model/pieces.ts');
    const donor = { ...system, library: compendium.records } as System;
    const piece = { id: 'side', donor: 'grow', label: 'Класс', hint: '', take: [{ field: 'class_name' }], system: donor };
    knowContent([piece]);
    try {
      const empty = { id: 'new', name: 'Новая', effects: {}, tables: {} } as unknown as System;
      const taken = takePiece(empty, piece);
      taken.tables!.klass!.label = 'Мои классы';
      const back = restorePart(taken, 'side', { kind: 'table', key: 'klass' });
      expect(back.tables!.klass!.label).toBe('Классы');
      expect(back.tables!.klass!.rows!.every(row => row.grow === undefined)).toBe(true);
      expect(lintSystem(back).filter(problem => problem.level === 'error')).toEqual([]);
      const rooted = { id: 'whole', donor: 'grow', label: 'Классы', hint: '', take: [{ table: 'klass' }], system: donor };
      knowContent([rooted]);
      const whole = takePiece(empty, rooted);
      const column = () => whole.tables!.list!.columns!.find(one => one.key === 'sneak_dice')!;
      column().label = 'Кубики';
      const reset = restorePart(whole, 'whole', { kind: 'field', key: 'sneak_dice' });
      const again = reset.tables!.list!.columns!.find(one => one.key === 'sneak_dice')!;
      expect(again.label).toBe('Кости скрытой атаки');
      expect(again.grown).toBe(true);
    } finally {
      forgetContent(['side', 'whole']);
    }
  });
});

describe('образец D&D: плут и воин растут по SRD 5.2.1', async () => {
  const { PLAYABLE_WORLDS } = await import('../src/model/systems.ts');
  const dnd = PLAYABLE_WORLDS.find(world => world.system.id === 'dnd5e')!;
  const book = dnd.compendium as Compendium;
  const at = (klass: string, level: number): Sheet => ({ id: 'x', systemId: 'dnd5e', name: 'X', values: { class_name: klass, level }, has: [], effects: [] } as unknown as Sheet);

  it('плут 1 → 3: «Скрытая атака», «Хитрое действие» и выбор подкласса — без ручных записей', () => {
    const system = dnd.system as System;
    expect(growthOf(system, at('plut', 1)).records).toEqual(['feature_sneak']);
    expect(growthOf(system, at('plut', 2)).records).toEqual(['feature_sneak', 'feature_cunning']);
    expect(growthOf(system, at('plut', 3)).slots.map(slot => slot.label)).toEqual(['Подкласс плута']);
    expect(grantedTo(system, at('plut', 1), book)).toContain('sneak_attack');
  });

  it('у воина нет «костей скрытой атаки», и скрытую атаку ему ничто не выдаёт', () => {
    const system = dnd.system as System;
    expect(fieldShown(system, at('voin', 5), fieldOf(system, 'sneak_dice')!)).toBe(false);
    expect(grantedTo(system, at('voin', 5), book)).not.toContain('sneak_attack');
    expect(heldBy(system, at('voin', 2), book).map(one => one.key)).toEqual(['feature_second_wind', 'feature_action_surge']);
  });
});

describe('развитие: правки записей, выключенные записи, повтор выбора, кэш содержимого', async () => {
  const { calcAll, newPass } = await import('../src/engine/calc.ts');
  const tough = structuredClone(system) as System;
  (tough.tables!.list!.columns as unknown[]).push({ key: 'hp', label: 'Хиты', kind: 'number', default: 10 });
  const book = { records: [
    ...compendium.records!,
    { id: 'guard', table: 'feature', label: 'Стойкость', cells: {}, modifiers: [{ kind: 'value', target: 'hp', op: 'add', value: { expr: '2' } }] },
  ] } as unknown as Compendium;
  (tough.tables!.klass!.rows![1]!.grow![0]!.gives as unknown[]).push({ record: 'guard' });
  (tough.tables!.klass!.rows![0]!.grow![2]!.picks![0]!.only as string[]).push('guard');
  const hpOf = (one: Sheet) => calcAll(tough, one, newPass(tough, one, { compendium: book })).hp;

  it('правка выданной записи действует; правка выбора при закрытом слоте — нет', () => {
    expect(hpOf(sheet('voin', 1))).toBe(12);
    expect(hpOf(sheet('plut', 3, [{ of: 'guard', pick: 'plut:sub' }]))).toBe(12);
    expect(hpOf(sheet('plut', 2, [{ of: 'guard', pick: 'plut:sub' }]))).toBe(10);
  });

  it('выключенная запись с тем же id не глушит выданную', () => {
    expect(heldBy(tough, sheet('voin', 1, [{ of: 'guard', off: true }]), book).map(one => one.key)).toEqual(['guard']);
  });

  it('та же запись в тот же выбор дважды — отказ', () => {
    const wide = structuredClone(system) as System;
    wide.tables!.klass!.rows![0]!.grow![2]!.picks![0]!.count = 2;
    const twice = { system: wide, compendium, clock: null, sheets: [sheet('plut', 3, [{ of: 'thief', pick: 'plut:sub' }])], die: () => 1, newId: () => 'н' };
    expect(() => perform(twice, { op: 'belonging', sheetId: 'sil', list: 'has', id: 'thief', on: true, pick: 'plut:sub' } as never)).toThrow('здесь уже выбрано');
  });

  it('в запись, выданную развитием, значение не вписывается — ни за столом, ни шагом эффекта; в свою — вписывается', () => {
    const counted = structuredClone(system) as System;
    counted.tables!.feature!.columns = [{ key: 'uses', label: 'Применений', kind: 'number', default: 0 }] as never;
    counted.effects!.use!.steps = [{ type: 'apply', target: { expr: '@item.uses' }, direction: 'set', value: { expr: '1' } }] as never;
    const at = (one: Sheet) => ({ system: counted, compendium, clock: null, sheets: [one], die: () => 1, newId: () => 'н' });
    const granted = sheet('plut', 1);
    expect(() => perform(at(granted), { op: 'set', sheetId: 'sil', tag: 'item:sneak.uses', value: 2 } as never)).toThrow('выдана развитием');
    expect(() => perform(at(granted), { op: 'act', intent: { actionId: 'sneak:0', fromId: 'sil', toIds: [] } } as never)).toThrow('выдана развитием');
    const own = sheet('voin', 1, [{ of: 'rapier' }]);
    const out = perform(at(own), { op: 'set', sheetId: 'sil', tag: 'item:rapier.uses', value: 2 } as never);
    expect(out.sheets[0]!.has![0]!.values).toEqual({ uses: 2 });
  });

  it('содержимое модуля, загруженное заново, пересчитывает свои части', async () => {
    const { contentPiece, knowContent, forgetContent, partsOf } = await import('../src/model/pieces.ts');
    const meta = { id: 'a/pack', version: '1.0.0', description: { ru: 'П', en: 'P' } };
    knowContent([contentPiece(meta, { key: 'p', label: { ru: 'П', en: 'P' }, effects: { m_a__pack__one: { label: 'Один' } } })]);
    const first = partsOf(contentPiece(meta, { key: 'p', label: { ru: 'П', en: 'P' }, effects: { m_a__pack__one: { label: 'Один' } } }));
    const second = contentPiece(meta, { key: 'p', label: { ru: 'П', en: 'P' }, effects: { m_a__pack__one: { label: 'Один' }, m_a__pack__two: { label: 'Два' } } });
    knowContent([second]);
    expect(first.map(part => part.key)).toEqual(['m_a__pack__one']);
    expect(partsOf(second).map(part => part.key).sort()).toEqual(['m_a__pack__one', 'm_a__pack__two']);
    forgetContent(['a/pack:p']);
  });
});
