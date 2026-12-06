import { group, test, deepEq, ok } from './harness.ts';
import { PIECES, bringPiece, donorOf } from '../src/model/pieces.ts';
import { lintSystem, errorsOf } from '../src/model/lint.ts';
import { calledOf, isPipeline } from '../src/engine/effects.ts';
import { availableActions } from '../src/events/actions.ts';
import { withLibrary } from '../src/model/owned.ts';
import type { System, Sheet } from '../src/model/types.ts';
import { fieldOf } from '../src/model/sheet-columns.ts';
import { recordKinds } from '../src/model/owned.ts';
import { bookView } from '../src/model/book-view.ts';

const unreachable = (system: System): string[] => {
  const view = bookView(system, undefined);
  const reach = new Set<string>([...system.grants ?? [], ...calledOf(view).map(([key]) => key)]);
  for (const [, kind] of recordKinds(system)) {
    for (const b of kind.bindings ?? []) reach.add(b.effect);
    for (const id of kind.grants ?? []) reach.add(id);
  }
  for (const record of system.library ?? []) for (const b of record.bindings ?? []) reach.add(b.effect);
  for (const effect of Object.values(view.effects)) for (const id of effect.grants ?? []) reach.add(id);
  return Object.entries(system.effects).filter(([id, e]) => isPipeline(e) && !reach.has(id)).map(([id]) => id);
};

const empty = (): System => ({ id: 'новая', name: 'Новая', tables: {}, effects: {} } as unknown as System);

group('куски систем: взять кусок со всем, от чего он зависит', () => {
  for (const piece of PIECES) {
    test(`«${piece.label}» в пустой системе не оставляет ошибок`, () => {
      ok(donorOf(piece), `донор «${piece.donor}» есть среди образцов`);
      const { system, added } = bringPiece(empty(), piece);
      ok(added.length > 0, 'что-то приехало');
      const errors = errorsOf(lintSystem(system));
      deepEq(errors.map(e => `${JSON.stringify(e.where)} ${e.text}`).slice(0, 3), []);
    });

    test(`«${piece.label}»: у каждой кнопки есть путь к игроку`, () => {
      deepEq(unreachable(bringPiece(empty(), piece).system), []);
    });
  }
});

group('кусок везёт то, на что ссылается слово словаря', () => {
  test('«Преимущество и помеха» — два слова и таблица меток бросков, где «урон» и «лечение» из их «Кроме»; ни правил, ни костей, ни полей', () => {
    const piece = PIECES.find(p => p.id === 'advantage')!;
    deepEq(bringPiece(empty(), piece).added.map(part => `${part.kind}:${part.key}`).sort(), ['rollEdit:advantage', 'rollEdit:disadvantage', 'table:rolls']);
  });
});

group('кусок добавляется, а не заменяет', () => {
  const abilities = PIECES.find(p => p.id === 'd20-abilities')!;
  const death = PIECES.find(p => p.id === 'dnd-death')!;

  test('второй раз ничего не приезжает', () => {
    const once = bringPiece(empty(), abilities).system;
    const twice = bringPiece(once, abilities);
    deepEq(twice.added, []);
    ok(twice.kept.length > 0);
  });

  test('своё одноимённое остаётся своим — кусок его не перезаписывает', () => {
    const mine = { ...empty(), tables: { list: { shape: 'single', columns: [{ key: 'level', label: 'Мой уровень', kind: 'number', default: 3 }] } } } as unknown as System;
    const out = bringPiece(mine, abilities);
    ok(out.kept.some(p => p.kind === 'field' && p.key === 'level'));
    deepEq(fieldOf(out.system, 'level')!.label, 'Мой уровень');
  });

  test('правила куска включаются для всех листов системы', () => {
    const out = bringPiece(empty(), death).system;
    deepEq(out.grants, ['fall', 'wake', 'death_now', 'stabilize']);
  });

  test('все куски D&D вместе — система без ошибок', () => {
    const all = PIECES.filter(p => p.donor === 'dnd5e').reduce((system, piece) => bringPiece(system, piece).system, empty());
    deepEq(errorsOf(lintSystem(all)).map(e => e.text).slice(0, 3), []);
  });
});

group('кусок доводит до игры', () => {
  const take = (...ids: string[]) => ids.reduce((system, id) => bringPiece(system, PIECES.find(p => p.id === id)!).system, empty());
  const hero = (has: string[] = []) => ({ id: 'h', systemId: 'новая', name: 'Герой', values: {}, has: has.map(of => ({ of })), effects: [] } as Sheet);

  test('«Ход в бою»: рывок, уклонение, отход и помощь — кнопки у любого листа без компендиума', () => {
    const system = take('d20-abilities', 'dnd-turn');
    const labels = availableActions(hero(), { system, compendium: { records: [] } }).map(a => a.label);
    for (const label of ['Уклонение', 'Рывок', 'Отход', 'Помощь']) ok(labels.includes(label), label);
  });

  test('«Оружие D&D» приносит примеры оружия: взял меч — появилась атака', () => {
    const system = take('d20-abilities', 'hp-armor', 'dnd-damage', 'dnd-weapons');
    const compendium = withLibrary(system, { records: [] });
    ok(compendium.records!.some(r => r.id === 'longsword'));
    const labels = availableActions(hero(['longsword']), { system, compendium }).map(a => a.label);
    ok(labels.some(label => label.startsWith('Длинный меч')), labels.join(', '));
  });

  test('таблица, из которой вход эффекта берёт значения, приезжает вместе с эффектом', () => {
    const system = take('d20-abilities', 'dnd-weapons');
    const strike = system.effects.strike!;
    for (const param of strike.params ?? []) {
      if (param.kind === 'choice' && param.from) ok(system.tables?.[param.from], `таблица «${param.from}»`);
    }
  });
});

group('подписка куска не тащит чужое', () => {
  const take = (...ids: string[]) => ids.reduce((system, id) => bringPiece(system, PIECES.find(p => p.id === id)!).system, empty());

  test('«Кости двойственности» слушают бросок по метке и атаку за собой не тащат', () => {
    const system = take('dh-duality');
    ok(!system.effects.hero_attack);
    ok((system.effects.duality!.on ?? []).every(h => h.on === 'rolled'));
  });

  test('атака, пришедшая другим куском, слышна той же подпиской — «Проблемы» чистые', () => {
    const system = take('dh-duality', 'dh-weapons');
    ok(system.effects.hero_attack);
    deepEq(errorsOf(lintSystem(system)).map(e => e.text), []);
  });
});

group('кусок и броски полей', () => {
  const skills = PIECES.find(piece => piece.label === 'Навыки D&D')!;

  test('правило броска едет только к приехавшим колонкам', () => {
    const { system } = bringPiece(empty(), skills);
    const donor = donorOf(skills)!;
    for (const roll of Object.values(system.rolls ?? {})) {
      for (const one of roll.fields) ok((system.tables?.[one.table]?.columns ?? []).some(c => c.key === one.column), `${one.table}.${one.column} есть в системе`);
    }
    ok(Object.keys(system.rolls ?? {}).length > 0 && Object.keys(system.rolls!).every(key => donor.rolls?.[key]), 'правила взяты у донора');
  });

});
