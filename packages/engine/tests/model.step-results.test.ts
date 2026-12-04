import { group, test, eq, deepEq } from './harness.ts';
import { exchange } from './play.ts';
import { lintSystem } from '../src/model/lint.ts';
import { resultsOf } from '../src/model/names-at.ts';
import { resultKeys } from '../src/model/references.ts';
import { STEP_WORDS } from '../src/words/steps.ts';
import type { System, Step, Param, Sheet, Compendium } from '../src/model/types.ts';

const ACTOR = { key: 'actor', label: 'Кто действует', kind: 'sheet' };
const DAMAGE = { key: 'damage', label: 'Сколько урона', kind: 'number' };
const THROWN = { key: 'thrown', label: 'Бросок атаки', kind: 'roll' };
const PARAMS = [ACTOR, DAMAGE, THROWN] as unknown as Param[];

const HIT = { id: 'hit', type: 'roll', die: 'd20', by: { expr: '@actor' } };
const NOBODY = { id: 'loose', type: 'roll', die: 'd20' };
const SUM = { id: 'sum', type: 'roll', fixed: { expr: '@damage + 2' } };
const LADDER = [{ label: 'крит', if: { expr: '@margin >= 10' } }];

const system = (steps: Record<string, unknown>[]) => ({
  id: 's', name: 's',
  tables: { sheet: { shape: 'single', columns: [{ key: 'armor', label: 'Броня', kind: 'number', default: 11 }, { key: 'life', label: 'Хиты', kind: 'number', default: 20 }] } },
  constants: { d20: { label: 'к20', kind: 'die', dice: [{ count: 1, sides: 20 }] } },
  effects: { blow: { label: 'Удар', activation: 'manual', params: PARAMS, steps } },
}) as unknown as System;

const paths = (step: Record<string, unknown>, chain: Record<string, unknown>[] = []): string[] =>
  resultsOf(system([...chain, step]), PARAMS, step as unknown as Step, [...chain, step] as unknown as Step[]).map(one => one.path);

const check = (value: string, more: Record<string, unknown> = {}) => ({ id: 'through', type: 'check', value: { expr: value }, versus: { expr: '@actor.armor' }, successWhen: 'over', ...more });

const errors = (steps: Record<string, unknown>[]): string[] => lintSystem(system(steps)).filter(one => one.level === 'error').map(one => one.text);
const reads = (expr: string) => ({ type: 'apply', target: { expr: '@actor.life' }, direction: 'subtract', value: { expr } });

group('итоги шага зависят от его настроек', () => {
  test('проверка числа с полем без ступеней — четыре итога', () => {
    deepEq(paths(check('@damage')), ['.success', '.margin', '.total', '.versus']);
    deepEq(paths(check('@actor.life')), ['.success', '.margin', '.total', '.versus']);
  });

  test('ступени добавляют ступень: списком и таблицей', () => {
    deepEq(paths(check('@damage', { degrees: LADDER })), ['.success', '.margin', '.total', '.versus', '.degree']);
    eq(paths(check('@damage', { degrees: { table: 'steps', of: 'margin' } })).includes('.degree'), true);
  });

  test('проверка броска с костью и входа-броска добавляет кости; проверка расчёта — нет', () => {
    const dice = ['.natural', '.atMax', '.atMin', '.dice.rolls'];
    deepEq(paths(check('@hit'), [HIT]).slice(4), dice);
    deepEq(paths(check('@thrown')).slice(4), dice);
    deepEq(paths(check('@sum'), [SUM]), ['.success', '.margin', '.total', '.versus']);
    deepEq(paths(check('@hit.total'), [HIT]), ['.success', '.margin', '.total', '.versus']);
  });

  test('имя, про которое здесь ничего не известно, считается броском', () => {
    eq(paths(check('@roll')).includes('.natural'), true);
  });

  test('вызов предлагает «сколько передали» и «после правок», только когда у блока есть вход-величина', () => {
    const calls = (params: Record<string, unknown>[]) => {
      const step = { id: 'done', type: 'emit', effect: 'other' };
      const whole = { ...system([step]), effects: { ...system([step]).effects, other: { label: 'Другое', activation: 'manual', params, steps: [] } } } as unknown as System;
      return resultsOf(whole, PARAMS, step as unknown as Step, [step] as unknown as Step[]).map(one => one.path);
    };
    deepEq(calls([{ key: 'much', label: 'Сколько', kind: 'number', role: 'amount' }]), ['.incoming', '.amount']);
    deepEq(calls([{ key: 'much', label: 'Сколько', kind: 'number' }]), []);
    deepEq(paths({ id: 'done', type: 'emit', effect: 'gone' }), ['.incoming', '.amount']);
  });

  test('бросок-расчёт предлагает только себя и «всего»; без бросающего нет «правили»', () => {
    deepEq(paths(SUM), ['', '.total']);
    deepEq(paths(NOBODY), ['', '.total', '.natural', '.rolled', '.atMax', '.atMin', '.dice.rolls']);
    deepEq(paths(HIT), ['', '.total', '.natural', '.rolled', '.atMax', '.atMin', '.dice.rolls', '.edited', '.words']);
  });
});

group('«Проблемы»: итог, которого шаг при своих настройках не даёт', () => {
  test('ступень без ступеней и кости без броска — находка', () => {
    eq(errors([check('@damage'), reads('if(@through.degree == "крит", 1, 0)')]).some(text => text.includes('нет итога «degree»')), true);
    eq(errors([check('@damage'), reads('@through.natural')]).some(text => text.includes('нет итога «natural»')), true);
    eq(errors([check('@damage'), reads('count(@through.dice.rolls, 6)')]).some(text => text.includes('нет итога «dice»')), true);
  });

  test('то, что шаг даёт, — без находок', () => {
    deepEq(errors([check('@damage'), reads('if(@through.success, @through.margin + @through.total - @through.versus, 0)')]), []);
    deepEq(errors([check('@damage', { degrees: LADDER }), reads('if(@through.degree == "крит", 1, 0)')]), []);
    deepEq(errors([HIT, check('@hit'), reads('@through.natural + @through.atMax + count(@through.dice.rolls, 6)')]), []);
    deepEq(errors([check('@thrown'), reads('@through.natural')]), []);
  });

  test('проверка расчёта: кости в итоге есть нулями — находки нет, хотя экран их не предлагает', () => {
    deepEq(errors([SUM, check('@sum'), reads('@through.natural')]), []);
  });

  test('итоги самого броска читаются при любых настройках', () => {
    deepEq(errors([SUM, reads('@sum.natural + @sum.total')]), []);
    deepEq(errors([NOBODY, reads('if(@loose.edited, 1, 0)')]), []);
  });
});

const TARGETS = { key: 'targets', label: 'Цели', kind: 'sheet', many: true, item: { key: 'target' } };
const PLAYED = [ACTOR, TARGETS, { ...DAMAGE, default: 5 }] as unknown as Param[];
const FIELD = { id: 'skill', type: 'roll', field: { expr: '@actor.armor' } };

const played = (steps: Record<string, unknown>[]) => ({
  id: 's', name: 's',
  constants: { d20: { label: 'к20', kind: 'die', dice: [{ count: 1, sides: 20 }] } },
  rolls: { test: { label: 'Проверка', die: 'd20', number: 'bonus', fields: [{ table: 'sheet', column: 'armor' }] } },
  tables: {
    sheet: { shape: 'single', owner: 'sheet', columns: [{ key: 'armor', label: 'Броня', kind: 'number', default: 11 }, { key: 'life', label: 'Хиты', kind: 'number', default: 20 }] },
    moves: { shape: 'book', use: 'action', label: 'Приём' },
  },
  effects: { blow: { label: 'Удар', activation: 'manual', params: PLAYED, steps } },
}) as unknown as System;

const BOOK = { records: [{ id: 'blow', table: 'moves', label: 'Удар', bindings: [{ label: 'Удар', effect: 'blow', args: {} }] }] } as unknown as Compendium;
const body = (id: string): Sheet => ({ id, systemId: 's', name: id, values: {}, has: [{ of: 'blow' }], effects: [] } as unknown as Sheet);

const refusedAtTable = (chain: Record<string, unknown>[], path: string): boolean => {
  const read = path === '.dice.rolls' ? `count(@${chain.at(-1)!.id}${path}, 1)` : `if(@${chain.at(-1)!.id}${path} == 1, 1, 0)`;
  const steps = [...chain, reads(read), { type: 'each', of: 'targets' }];
  try {
    exchange({ system: played(steps), compendium: BOOK, die: () => 7, sheets: [body('one'), body('two')], actionId: 'blow:0', fromId: 'one', toId: 'two' } as never);
    return false;
  } catch (error) {
    return (error as Error).message.includes('нет итога');
  }
};

const CHAINS: [string, Record<string, unknown>[]][] = [
  ['проверка числа', [check('@damage')]],
  ['проверка числа со ступенями', [check('@damage', { degrees: LADDER })]],
  ['проверка броска с костью', [HIT, check('@hit')]],
  ['проверка броска без бросающего', [NOBODY, check('@loose')]],
  ['проверка расчёта', [SUM, check('@sum')]],
  ['проверка итога броска числом', [HIT, check('@hit.total')]],
  ['бросок с костью', [HIT]],
  ['бросок без бросающего', [NOBODY]],
  ['бросок-расчёт', [SUM]],
  ['бросок поля', [FIELD]],
];

group('«Проблемы» и стол согласны: чего в ключах нет — за столом отказ, что есть — читается', () => {
  for (const [name, chain] of CHAINS) {
    test(name, () => {
      const step = chain.at(-1)!;
      const keys = resultKeys(step as unknown as Step, PLAYED, chain as unknown as Step[])!;
      const outputs = (STEP_WORDS as unknown as Record<string, { outputs: { path: string; onlyWith?: string }[] }>)[String(step.type)]!.outputs;
      for (const { path, onlyWith } of outputs) {
        if (!path || (step.field && onlyWith === 'field')) continue;
        const known = keys.has(path.slice(1).split('.')[0]!);
        eq(refusedAtTable(chain, path), !known, `${name}: ${path}`);
      }
      for (const one of resultsOf(played(chain), PLAYED, step as unknown as Step, chain as unknown as Step[])) {
        if (one.path) eq(keys.has(one.path.slice(1).split('.')[0]!), true, `${name}: предложен ${one.path}`);
      }
    });
  }

  test('шаг «Бросок» с именем входа-числа: проверка видит бросок, находки нет', () => {
    const named = { ...HIT, id: 'damage' };
    deepEq(errors([named, check('@damage'), reads('@through.natural')]).filter(text => text.includes('нет итога')), []);
    eq(refusedAtTable([named, check('@damage')], '.natural'), false);
  });

  test('проверка другой проверки — не бросок: кости дают находку', () => {
    const first = { ...check('@damage'), id: 'first' };
    eq(errors([first, check('@first'), reads('@through.natural')]).some(text => text.includes('нет итога «natural»')), true);
  });

  test('бросок без поля: «пройден» читать нечего — находка', () => {
    eq(errors([HIT, reads('if(@hit.success, 1, 0)')]).some(text => text.includes('нет итога «success»')), true);
  });
});
