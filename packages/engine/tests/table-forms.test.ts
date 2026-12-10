import { describe, it, expect } from 'vitest';
import { perform } from '../src/core/perform.ts';
import { lintSystem, errorsOf } from '../src/model/lint.ts';
import { columnsOf, keyOf, isRange } from '../src/model/tables.ts';
import { formOfRef, makeForm, moveIntoForm, formFit, takeOutOfForm, renameFormColumn, renameColumnReadsInBook, addFormTable, dropForm, isPlainRows } from '../src/model/table-forms.ts';
import { SAMPLE_WORLDS } from '../src/model/systems.ts';
import { flattenSystem } from '../src/model/inherit.ts';
import { namesAt } from '../src/model/names-at.ts';
import { bringIn } from '../src/model/bring.ts';
import type { System, Sheet, Compendium } from '../src/model/types.ts';

const ranges = (values: number[]) => [[0, 6], [7, 12], [13, 25]].map(([from, to], at) => ({ from, to, cells: { znachenie: values[at] } }));

const shoot = (formula: boolean) => ({
  label: 'Выстрел (Сам)', activation: 'manual',
  params: [
    { key: 'deystvuyuschiy', label: 'Кто действует', kind: 'sheet' },
    { key: 'vid', label: 'Вид оружия', kind: 'choice', from: 'vid_oruzhiya' },
    { key: 'distanciya', label: 'Дистанция', kind: 'number' },
  ],
  steps: formula
    ? [{ type: 'apply', target: { expr: '@deystvuyuschiy.slozhnost' }, direction: 'set', value: { expr: 'table(@vid.tablica_distanciy, @distanciya)' } }]
    : [
      { id: 'sl', type: 'table', table: { expr: '@vid.tablica_distanciy' }, value: { expr: '@distanciya' } },
      { type: 'apply', target: { expr: '@deystvuyuschiy.slozhnost' }, direction: 'set', value: { expr: '@sl' } },
    ],
});

const MORE: [string, string, number[]][] = [
  ['slozhnost_pp', 'ПП', [15, 13, 15]],
  ['slozhnost_drobovik', 'Дробовик', [13, 15, 20]],
  ['slozhnost_shturmovaya', 'Штурмовая винтовка', [17, 16, 15]],
  ['slozhnost_snayperskaya', 'Снайперская винтовка', [30, 25, 25]],
];

function lesha(grouped: boolean, formula = true): System {
  const pistol = grouped
    ? { label: 'Пистолеты', form: 'slozhnost_po_distancii', rows: ranges([13, 15, 20]) }
    : { label: 'Пистолеты', key: 'range', columns: [{ key: 'value', label: 'значение', kind: 'number' }], rows: ranges([13, 15, 20]).map(row => ({ ...row, cells: { value: row.cells.znachenie } })) };
  const bow = grouped
    ? { label: 'Лук и арбалет', form: 'slozhnost_po_distancii', rows: ranges([15, 13, 15]) }
    : { label: 'Лук и арбалет', key: 'range', columns: [{ key: 'znachenie', label: 'Значение', kind: 'number' }], rows: ranges([15, 13, 15]) };
  const more = Object.fromEntries(MORE.map(([key, label, values]) => [key, grouped
    ? { label, form: 'slozhnost_po_distancii', rows: ranges(values) }
    : { label, key: 'range', columns: [{ key: 'znachenie', label: 'Значение', kind: 'number' }], rows: ranges(values) }]));
  return {
    id: 'lesha', name: 'Леша компен кибер',
    ...(grouped ? { tableForms: { slozhnost_po_distancii: { label: 'Сложность по дистанции', key: 'range', columns: [{ key: 'znachenie', label: 'Значение', kind: 'number' }] } } } : {}),
    tables: {
      list: { shape: 'single', owner: 'sheet', columns: [{ key: 'slozhnost', label: 'Сложность', kind: 'number', default: 0 }] },
      slozhnost_pistolety: pistol,
      slozhnost_luk: bow,
      ...more,
      vid_oruzhiya: {
        label: 'Вид оружия',
        columns: [{ key: 'tablica_distanciy', label: 'Таблица дистанций', kind: 'table', ...(grouped ? { from: 'slozhnost_po_distancii' } : {}) }],
        rows: [
          { value: 'pistolet', label: 'Пистолет', cells: { tablica_distanciy: 'slozhnost_pistolety' } },
          { value: 'luk', label: 'Лук', cells: { tablica_distanciy: 'slozhnost_luk' } },
          ...MORE.map(([key, label]) => ({ value: key, label, cells: { tablica_distanciy: key } })),
        ],
      },
      oruzhie: {
        shape: 'book', use: 'item', label: 'Оружие',
        columns: [{ key: 'vid', label: 'Вид', kind: 'choice', from: 'vid_oruzhiya' }],
        bindings: [{ label: 'Выстрел', effect: 'vystrel', args: { deystvuyuschiy: { expr: '@holder' }, vid: { expr: '@vid' }, distanciya: { expr: '9' } } }],
      },
    },
    effects: { vystrel: shoot(formula) },
  } as unknown as System;
}

const book = { records: [
  { id: 'pistolet', table: 'oruzhie', label: 'Пистолет', cells: { vid: 'pistolet' } },
  { id: 'luk', table: 'oruzhie', label: 'Лук', cells: { vid: 'luk' } },
] } as unknown as Compendium;

const shooter = { id: 's', systemId: 'lesha', name: 'Стрелок', values: {}, has: [{ of: 'pistolet' }, { of: 'luk' }], effects: [] } as unknown as Sheet;

function fire(system: System, weapon: string): unknown {
  const out = perform({ system, compendium: book, clock: null, sheets: [shooter], die: sides => sides }, { op: 'act', intent: { actionId: `${weapon}:0`, fromId: 's', toIds: [] } } as never);
  if (out.kind !== 'done') throw new Error(JSON.stringify(out).slice(0, 400));
  return out.sheets[0]!.values['slozhnost'];
}

const texts = (system: System, compendium: Compendium = book) => lintSystem(system, compendium).map(one => `${one.level}: ${one.text}`);

describe('мир по образцу Лёши: шесть таблиц промежутков, лук стреляет', () => {
  it('сегодняшние данные прода: «любая таблица», у таблиц по одной колонке с разными ключами', () => {
    const system = lesha(false);
    expect(errorsOf(lintSystem(system, book))).toEqual([]);
    expect(fire(system, 'pistolet')).toBe(15);
    expect(fire(system, 'luk')).toBe(13);
  });

  it('те же таблицы набором: колонки общие, «Таблица дистанций» — из набора', () => {
    const system = lesha(true);
    expect(texts(system)).toEqual([]);
    expect(fire(system, 'pistolet')).toBe(15);
    expect(fire(system, 'luk')).toBe(13);
  });

  it('шаг «Таблица» через клетку колонки вида «таблица» читает так же', () => {
    expect(fire(lesha(false, false), 'luk')).toBe(13);
    expect(fire(lesha(true, false), 'luk')).toBe(13);
  });

  it('у таблицы набора колонки и вид ключа — набора', () => {
    const system = lesha(true);
    const bow = system.tables!.slozhnost_luk!;
    expect(columnsOf(system, bow).map(column => column.label)).toEqual(['Значение']);
    expect(keyOf(system, bow)).toBe('range');
    expect(isRange(system, bow)).toBe(true);
  });

  it('первая часть через колонку вида «таблица» из набора называет набор, текстом — таблицу', () => {
    const system = lesha(true);
    const names = namesAt(system, 'vystrel', { part: 'steps', index: 0 });
    expect(formOfRef(system, { expr: '@vid.tablica_distanciy' }, names)).toEqual({ kind: 'form', key: 'slozhnost_po_distancii' });
    expect(formOfRef(system, 'slozhnost_luk', names)).toEqual({ kind: 'table', key: 'slozhnost_luk' });
    const plain = lesha(false);
    expect(formOfRef(plain, { expr: '@vid.tablica_distanciy' }, namesAt(plain, 'vystrel', { part: 'steps', index: 0 }))).toEqual({ kind: 'any', column: 'Таблица дистанций' });
  });
});

describe('правило колонки: названа — она, одна — она, несколько — отказ подписями', () => {
  const two = (third: string): System => {
    const system = lesha(true);
    system.tableForms!.slozhnost_po_distancii!.columns.push({ key: 'modifikator', label: 'Модификатор', kind: 'number' });
    (system.effects.vystrel!.steps![0] as { value: { expr: string } }).value.expr = `table(@vid.tablica_distanciy, @distanciya${third})`;
    return system;
  };

  it('колонок несколько и ни одна не названа — отказ за столом и ошибка «Проблем» с подписями колонок', () => {
    const system = two('');
    expect(() => fire(system, 'luk')).toThrow(/несколько колонок — не сказано, какую взять: Значение, Модификатор/u);
    expect(texts(system).some(text => text.startsWith('error') && text.includes('«Сложность по дистанции» несколько колонок') && text.includes('Значение, Модификатор'))).toBe(true);
  });

  it('колонка названа — берётся она', () => {
    expect(fire(two(', "znachenie"'), 'luk')).toBe(13);
  });

  it('названа колонка, которой в наборе нет — ошибка', () => {
    expect(texts(two(', "dalnost"')).some(text => text.startsWith('error') && text.includes('нет колонки «dalnost»'))).toBe(true);
  });
});

describe('«Проблемы» набора таблиц', () => {
  it('клетка ссылается на таблицу не из набора — ошибка', () => {
    const system = lesha(true);
    system.tables!.vid_oruzhiya!.rows![1]!.cells!.tablica_distanciy = 'vid_oruzhiya';
    expect(texts(system)).toContain('error: в строке «Лук» колонка «Таблица дистанций» указывает на «Вид оружия» — это не таблица набора «Сложность по дистанции»');
  });

  it('промежутки с пропуском и наложением — предупреждения', () => {
    const system = lesha(true);
    system.tables!.slozhnost_luk!.rows = [{ from: 0, to: 6, cells: { znachenie: 15 } }, { from: 9, to: 12, cells: { znachenie: 13 } }, { from: 12, to: 25, cells: { znachenie: 15 } }];
    const found = texts(system);
    expect(found).toContain('warn: в «Лук и арбалет» не покрыто 7–8: значение 7 не найдёт строку');
    expect(found.some(text => text.startsWith('warn') && text.includes('накладываются'))).toBe(true);
  });

  it('пустая клетка-ссылка, которую читают, — предупреждение', () => {
    const system = lesha(true);
    delete system.tables!.vid_oruzhiya!.rows![1]!.cells!.tablica_distanciy;
    expect(texts(system)).toContain('warn: у «Лук» не выбрана «Таблица дистанций» — «Выстрел (Сам)» не найдёт, какую таблицу читать');
  });

  it('значение колонки, которой нет в наборе, — ошибка', () => {
    const system = lesha(true);
    system.tables!.slozhnost_pistolety!.rows![0]!.cells = { value: 13 };
    expect(texts(system)).toContain('error: в «Пистолеты» есть значение колонки «value», которой в наборе «Сложность по дистанции» нет');
  });

  it('«любая таблица» и названная колонка — предупреждение с советом выбрать набор', () => {
    const system = lesha(false);
    (system.effects.vystrel!.steps![0] as { value: { expr: string } }).value.expr = 'table(@vid.tablica_distanciy, @distanciya, "znachenie")';
    expect(texts(system).some(text => text.startsWith('warn') && text.includes('выберите у «Таблица дистанций» набор таблиц'))).toBe(true);
  });

  it('ссылка на набор, которого нет, — ошибка', () => {
    const system = lesha(true);
    system.tables!.slozhnost_luk!.form = 'net_takogo';
    system.tables!.vid_oruzhiya!.columns![0]!.from = 'net_takogo';
    expect(texts(system).filter(text => text === 'error: набора таблиц «net_takogo» в системе нет').length).toBeGreaterThan(0);
  });

  it('колонка набора, которая выбирает таблицу из набора, которого нет, — ошибка', () => {
    const system = lesha(true);
    system.tableForms!.slozhnost_po_distancii!.columns.push({ key: 'dalshe', label: 'Дальше', kind: 'table', from: 'ushel' } as never);
    expect(texts(system).filter(text => text === 'error: набора таблиц «ushel» в системе нет').length).toBeGreaterThan(0);
  });
});

describe('переименование колонок набора на образцах', () => {
  for (const world of SAMPLE_WORLDS) {
    it(`${world.system.name}: каждая справочная таблица уходит в набор, её колонки получают новые ключи — «Проблемы» те же`, () => {
      const before = errorsOf(lintSystem(flattenSystem(world.system), world.compendium)).map(problem => problem.text);
      for (const [id, table] of Object.entries(world.system.tables ?? {})) {
        if (!isPlainRows(table) || table.form || table.otherwise !== undefined || !(table.columns ?? []).length) continue;
        const system = structuredClone(world.system) as System;
        const records = structuredClone(world.compendium) as Compendium;
        expect(makeForm(system, id, 'probe_form', 'Проба'), id).toBe(true);
        for (const column of table.columns ?? []) {
          renameColumnReadsInBook(system, records, { form: 'probe_form' }, new Map([[column.key, `x_${column.key}`]]));
          expect(renameFormColumn(system, 'probe_form', column.key, `x_${column.key}`), `${id}.${column.key}`).toBe(true);
        }
        expect(errorsOf(lintSystem(flattenSystem(system), records)).map(problem => problem.text), id).toEqual(before);
      }
    }, 120_000);
  }
});

describe('набор собирается из таблиц: сделать, перенести, вынуть, переименовать колонку', () => {
  it('перенос в набор с другим ключом колонки переписывает пути: вход, ссылка через колонку, поле листа, неподвижный адрес, «строки»', () => {
    const system = {
      id: 'puti', name: 'Пути',
      tableForms: { progressii: { label: 'Прогрессии', columns: [{ key: 'bonus', label: 'Бонус', kind: 'number' }] } },
      tables: {
        list: { shape: 'single', owner: 'sheet', columns: [
          { key: 'uroven', label: 'Уровень', kind: 'choice', from: 'urovni', default: 'pervyy' },
          { key: 'master', label: 'Мастерство', kind: 'number', expr: { expr: '@uroven.prof + @urovni.vtoroy.prof' } },
          { key: 'itog', label: 'Итог', kind: 'number', default: 0 },
        ] },
        urovni: { label: 'Уровни', columns: [{ key: 'prof', label: 'бонус', kind: 'number' }], rows: [
          { value: 'pervyy', label: 'Первый', cells: { prof: 2 } },
          { value: 'vtoroy', label: 'Второй', cells: { prof: 3 } },
        ] },
        navyki: { label: 'Навыки', owner: 'sheet', columns: [{ key: 'stupen', label: 'Ступень', kind: 'choice', from: 'urovni', default: 'pervyy' }], rows: [
          { value: 'beg', label: 'Бег' },
        ] },
        klassy: { label: 'Классы', columns: [{ key: 'put', label: 'Путь', kind: 'choice', from: 'urovni' }, { key: 'prof', label: 'Своё', kind: 'number' }, { key: 'sila', label: 'Сила пути', kind: 'number', expr: { expr: '@row.put.prof + @row.prof' } }], rows: [
          { value: 'voin', label: 'Воин', cells: { put: 'vtoroy', prof: 7 } },
        ] },
      },
      effects: {
        schet: {
          label: 'Счёт', activation: 'manual',
          params: [
            { key: 'kto', label: 'Кто', kind: 'sheet' },
            { key: 'ur', label: 'Уровень', kind: 'choice', from: 'urovni' },
            { key: 'kl', label: 'Класс', kind: 'choice', from: 'klassy' },
          ],
          steps: [
            { type: 'apply', target: { expr: '@kto.itog' }, direction: 'set', value: { expr: '@ur.prof + @kl.put.prof + @kl.prof + @kto.uroven.prof + count(rows("urovni", "prof"))' } },
            { type: 'apply', target: { expr: '@kto.itog' }, direction: 'add', value: { expr: '@kto.navyki.[@kl.put.prof].stupen.prof + if(@ur.prof > 1, 1, 0)' } },
          ],
        },
      },
    } as unknown as System;
    expect(moveIntoForm(system, 'urovni', 'progressii').ok).toBe(true);
    expect((system.effects.schet!.steps![0] as { value: { expr: string } }).value.expr)
      .toBe('@ur.bonus + @kl.put.bonus + @kl.prof + @kto.uroven.bonus + count(rows("urovni", "bonus"))');
    expect((system.effects.schet!.steps![1] as { value: { expr: string } }).value.expr)
      .toBe('@kto.navyki.[@kl.put.bonus].stupen.bonus + if(@ur.bonus > 1, 1, 0)');
    expect(system.tables!.klassy!.columns![2]!.expr).toEqual({ expr: '@row.put.bonus + @row.prof' });
    expect(system.tables!.list!.columns![1]!.expr).toEqual({ expr: '@uroven.bonus + @urovni.vtoroy.bonus' });
    expect(errorsOf(lintSystem(system))).toEqual([]);
  });

  it('пистолетная таблица становится набором, лук переносится в него — подписи «значение» и «Значение» сходятся, чтения переписаны', () => {
    const system = lesha(false);
    (system.effects.vystrel!.steps![0] as { value: { expr: string } }).value.expr = 'table("slozhnost_luk", @distanciya, "znachenie")';
    expect(makeForm(system, 'slozhnost_pistolety', 'slozhnost_po_distancii', 'Сложность по дистанции')).toBe(true);
    const fit = moveIntoForm(system, 'slozhnost_luk', 'slozhnost_po_distancii');
    expect(fit.ok).toBe(true);
    for (const [key] of MORE) expect(moveIntoForm(system, key, 'slozhnost_po_distancii').ok).toBe(true);
    expect(system.tables!.slozhnost_luk).toEqual({ label: 'Лук и арбалет', form: 'slozhnost_po_distancii', rows: ranges([15, 13, 15]).map(row => ({ ...row, cells: { value: row.cells.znachenie } })) });
    expect((system.effects.vystrel!.steps![0] as { value: { expr: string } }).value.expr).toBe('table("slozhnost_luk", @distanciya, "value")');
    system.tables!.vid_oruzhiya!.columns![0]!.from = 'slozhnost_po_distancii';
    expect(errorsOf(lintSystem(system, book))).toEqual([]);
    expect(fire(system, 'luk')).toBe(13);
  });

  it('не подходит — причина словами', () => {
    const system = lesha(true);
    system.tables!.drugaya = { label: 'Другая', columns: [{ key: 'mod', label: 'Модификатор', kind: 'number' }], key: 'range', rows: [] } as never;
    expect(formFit(system, 'drugaya', 'slozhnost_po_distancii')).toEqual({ ok: false, why: 'в наборе нет колонки «Модификатор»' });
    system.tables!.drugaya!.key = 'word';
    expect(formFit(system, 'drugaya', 'slozhnost_po_distancii')).toEqual({ ok: false, why: 'строки — слова, а в наборе — промежутки от – до' });
    system.tables!.drugaya!.otherwise = 0;
    expect(formFit(system, 'drugaya', 'slozhnost_po_distancii').ok).toBe(false);
  });

  it('колонка с той же подписью, но другой формулой, в набор не переносится — значения не меняются молча', () => {
    const system = lesha(true);
    system.tables!.drugaya = { label: 'Другая', key: 'range', columns: [{ key: 'znachenie', label: 'Значение', kind: 'number', expr: { expr: '5' } }], rows: [] } as never;
    expect(formFit(system, 'drugaya', 'slozhnost_po_distancii')).toEqual({ ok: false, why: 'колонка «Значение» в наборе устроена иначе — сверьте формулу, выбор, границы и умолчание' });
  });

  it('вынутая таблица получает свою копию колонок и вида ключа', () => {
    const system = lesha(true);
    takeOutOfForm(system, 'slozhnost_luk');
    expect(system.tables!.slozhnost_luk!.form).toBeUndefined();
    expect(columnsOf(system, system.tables!.slozhnost_luk).map(column => column.key)).toEqual(['znachenie']);
    expect(keyOf(system, system.tables!.slozhnost_luk)).toBe('range');
    expect(fire(system, 'luk')).toBe(13);
  });

  it('ключ колонки набора меняется во всех таблицах набора и в чтениях через ссылку на набор', () => {
    const system = lesha(true, false);
    (system.effects.vystrel!.steps![0] as { column?: string }).column = 'znachenie';
    renameFormColumn(system, 'slozhnost_po_distancii', 'znachenie', 'sl');
    expect(system.tables!.slozhnost_luk!.rows![0]!.cells).toEqual({ sl: 15 });
    expect((system.effects.vystrel!.steps![0] as { column?: string }).column).toBe('sl');
    expect(fire(system, 'luk')).toBe(13);
  });

  it('переименование колонки набора: занятый ключ — отказ; вид клетки, формулы набора и прочих мест идут следом', () => {
    const system = lesha(true);
    const form = system.tableForms!.slozhnost_po_distancii!;
    form.columns.push({ key: 'mod', label: 'Модификатор', kind: 'number', expr: { expr: 'table("slozhnost_luk", 0, "znachenie")' } } as never);
    system.tables!.slozhnost_luk!.rows![0]!.view = { znachenie: 'big' } as never;
    (system.effects.vystrel as { modifiers?: unknown }).modifiers = [{ kind: 'value', target: { expr: '@holder.slozhnost' }, value: { expr: 'table("slozhnost_pp", 1, "znachenie")' } }];
    expect(renameFormColumn(system, 'slozhnost_po_distancii', 'znachenie', 'mod')).toBe(false);
    expect(renameFormColumn(system, 'slozhnost_po_distancii', 'znachenie', 'sl')).toBe(true);
    expect(system.tables!.slozhnost_luk!.rows![0]!.view).toEqual({ sl: 'big' });
    expect((form.columns[1]!.expr as { expr: string }).expr).toBe('table("slozhnost_luk", 0, "sl")');
    expect(((system.effects.vystrel as { modifiers: { value: { expr: string } }[] }).modifiers[0]!.value.expr)).toBe('table("slozhnost_pp", 1, "sl")');
  });

  it('чтение колонки, которой нет, ловится и в формуле колонки набора — одной находкой', () => {
    const system = lesha(true);
    system.tableForms!.slozhnost_po_distancii!.columns.push({ key: 'mod', label: 'Модификатор', kind: 'number', expr: { expr: 'table("slozhnost_luk", 0, "net")' } } as never);
    expect(texts(system).filter(text => text.includes('«net»'))).toHaveLength(1);
  });

  it('чтение колонки в кнопке типа и в клетке записи книги ловится, переименование кнопку ведёт следом', () => {
    const system = lesha(true);
    system.tables!.oruzhie!.bindings![0]!.args!.distanciya = { expr: 'table("slozhnost_luk", 1, "net")' } as never;
    const withRecord = { records: [...book.records, { id: 'arbalet', table: 'oruzhie', label: 'Арбалет', cells: { vid: 'luk', ves: { expr: 'table("slozhnost_pp", 1, "netu")' } } }] } as unknown as Compendium;
    expect(texts(system, withRecord).filter(text => /«net»|«netu»/u.test(text))).toHaveLength(2);
    system.tables!.oruzhie!.bindings![0]!.args!.distanciya = { expr: 'table("slozhnost_luk", 1, "znachenie")' } as never;
    renameFormColumn(system, 'slozhnost_po_distancii', 'znachenie', 'sl');
    expect((system.tables!.oruzhie!.bindings![0]!.args!.distanciya as { expr: string }).expr).toBe('table("slozhnost_luk", 1, "sl")');
  });

  it('клетка записи книги с колонкой «таблица» из набора указывает на таблицу не из набора — ошибка', () => {
    const system = lesha(true);
    system.tables!.oruzhie!.columns!.push({ key: 'svoya', label: 'Своя дистанция', kind: 'table', from: 'slozhnost_po_distancii' } as never);
    system.tables!.chuzhaya = { label: 'Чужая', key: 'range', columns: [{ key: 'x', label: 'Икс', kind: 'number' }], rows: [] } as never;
    const withRecord = { records: [{ id: 'arbalet', table: 'oruzhie', label: 'Арбалет', cells: { vid: 'luk', svoya: 'chuzhaya' } }] } as unknown as Compendium;
    expect(texts(system, withRecord)).toContain('error: в строке «Арбалет» колонка «Своя дистанция» указывает на «Чужая» — это не таблица набора «Сложность по дистанции»');
  });

  it('перенос куска: набор не ложится на таблицу с тем же ключом', () => {
    const target = { id: 't', name: 'Цель', tables: { slozhnost_po_distancii: { label: 'Чужая', rows: [] } }, effects: {} } as unknown as System;
    const { system, kept } = bringIn(target, lesha(true), [{ kind: 'tableForm', key: 'slozhnost_po_distancii' }]);
    expect(system.tableForms?.slozhnost_po_distancii).toBeUndefined();
    expect(kept).toContainEqual({ kind: 'tableForm', key: 'slozhnost_po_distancii' });
  });

  it('новая таблица в набор и удаление пустого набора', () => {
    const system = lesha(true);
    expect(addFormTable(system, 'slozhnost_po_distancii', 'slozhnost_granatomet', 'Гранатомёт')).toBe(true);
    expect(addFormTable(system, 'slozhnost_po_distancii', 'slozhnost_drobovik', 'Дробовик')).toBe(false);
    expect(addFormTable(system, 'slozhnost_po_distancii', 'slozhnost_po_distancii', 'Тёзка')).toBe(false);
    expect(dropForm(system, 'slozhnost_po_distancii')).toBe(false);
  });
});
