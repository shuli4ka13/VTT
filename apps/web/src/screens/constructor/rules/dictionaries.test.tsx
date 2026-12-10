// @vitest-environment jsdom
import { describe, it, expect, beforeEach } from 'vitest';
import { screen, fireEvent, act, within } from '@testing-library/react';
import { renderOpen } from '../../../testing/render-open.tsx';
import { RulesTab } from './rules-tab.tsx';
import { FormulaBar } from '../../../ui/formula-bar.tsx';
import { useFormulaBar } from '../../../store/formula-bar.ts';
import { useWorld, emptySystem } from '../../../store/world.ts';
import { pickCombo, comboOptions } from '../../../testing/cards.ts';

const comboWith = (value: string): HTMLElement[] => ([...document.querySelectorAll<HTMLElement>('[role="combobox"]')]).filter(el => comboOptions(el).some(o => o.value === value));

const открыть = (раздел: string) => fireEvent.click(screen.getAllByText(раздел)[0]!);

const openRow = (name: string): void => {
  const row = [...document.body.querySelectorAll<HTMLElement>('.summary-row')]
    .find(one => !one.closest('[role="dialog"]') && one.querySelector('.summary-row__name')?.textContent === name);
  if (!row) throw new Error(`нет строки «${name}»`);
  fireEvent.click(row);
};

const ВИДЫ: Record<string, string> = { one: 'одна кость', sum: 'несколько костей, сумма', hits: 'набор костей (пул): считаем успехи', best: 'набор костей (пул): берём лучшую', percent: 'процентная', parts: 'две кости с именами' };
const завести = (вид = 'one') => {
  fireEvent.click(screen.getByText('+ Кость'));
  const dialog = screen.getByRole('dialog', { name: 'добавить кость' });
  fireEvent.click(within(dialog).getByText(ВИДЫ[вид] ?? вид));
};
const изОбразцов = () => {
  fireEvent.click(screen.getByText('+ Правка'));
  fireEvent.click(screen.getByText('Из образцов'));
};

describe('Словари: кости, правки броска, таблицы', () => {
  beforeEach(() => {
    useWorld.setState(state => ({
      ...state,
      system: emptySystem(),
      activeEffectId: null,
    }));
  });

  it('«+ из справочника» кладёт в словарь готовую пару: преимущество и помеха гасят друг друга', () => {
    renderOpen(<RulesTab />);
    открыть('Броски');
    изОбразцов();
    fireEvent.click(screen.getByText('Переброс кости и выбор лучшего/худшего броска'));

    const edits = useWorld.getState().system.roll_edits ?? {};
    expect(edits.advantage?.cancels).toEqual(['disadvantage']);
    expect(edits.disadvantage?.cancels).toEqual(['advantage']);
    expect(edits.advantage?.ops).toEqual([{ op: 'addDie' }, { op: 'keepBest', n: 1 }]);
    expect(screen.getAllByText('Добавить кость, оставить лучшую.').length).toBeGreaterThan(0);
    for (const word of [edits.advantage!, edits.disadvantage!]) {
      openRow(word.label!);
      expect(screen.getAllByTitle('больше не гасят друг друга')).toHaveLength(1);
    }
  });

  it('справочник не затирает запись, которую автор уже завёл под тем же ключом', () => {
    useWorld.setState(state => ({
      ...state,
      system: { ...emptySystem(), roll_edits: { advantage: { label: 'Своё преимущество', ops: [{ op: 'addDie' }] } } },
      activeEffectId: null,
    }));
    renderOpen(<RulesTab />);
    открыть('Броски');
    изОбразцов();
    fireEvent.click(screen.getByText('Переброс кости и выбор лучшего/худшего броска'));

    const edits = useWorld.getState().system.roll_edits ?? {};
    expect(edits.advantage?.label).toBe('Своё преимущество');
    expect(edits.disadvantage?.label).toBe('Помеха');
  });

  it('кость заводится и попадает в словарь системы', () => {
    renderOpen(<RulesTab />);
    открыть('Броски');
    завести();
    const dies = Object.values(useWorld.getState().system.constants ?? {});
    expect(dies.some(c => c.kind === 'die')).toBe(true);
  });

  it('заготовки кости: набор со счётом успехов, набор с лучшей, две кости с именами — и чтение у набора сразу на виду', () => {
    renderOpen(<RulesTab />);
    открыть('Броски');
    const последняя = () => Object.values(useWorld.getState().system.constants ?? {}).at(-1)!;
    завести('hits');
    expect(последняя()).toEqual({ label: '', kind: 'die', dice: [{ sides: 6 }], read: { kind: 'count', atLeast: 5 } });
    expect(screen.getByText('Из выпавшего берём')).toBeTruthy();
    завести('best');
    expect(последняя()).toEqual({ label: '', kind: 'die', dice: [{ sides: 6 }], read: 'best' });
    завести('parts');
    expect(последняя().dice).toEqual([{ sides: 12, name: 'first', label: 'Первая' }, { sides: 12, name: 'second', label: 'Вторая' }]);
    завести('sum');
    expect(последняя().dice).toEqual([{ count: 2, sides: 6 }]);
  });

  it('у набора, которому число костей задаёт бросок, вместо единицы — «задаёт бросок»', () => {
    useWorld.setState(state => ({ ...state, system: {
      ...emptySystem(),
      constants: { pool: { label: 'набор', kind: 'die', dice: [{ sides: 6 }], read: { kind: 'count', atLeast: 5 } }, one: { label: 'одна', kind: 'die', dice: [{ sides: 20 }] } },
      rolls: { r: { die: 'pool', number: 'count', fields: [] } },
    } as never }));
    renderOpen(<RulesTab />);
    открыть('Броски');
    openRow('набор');
    expect(screen.getAllByPlaceholderText('задаёт бросок')).toHaveLength(1);
    expect((screen.getByPlaceholderText('задаёт бросок') as HTMLInputElement).value).toBe('');
    openRow('одна');
    expect(screen.queryByPlaceholderText('задаёт бросок')).toBeNull();
  });

  it('«+ ещё часть» превращает бросок в составной и просит имена частей', () => {
    renderOpen(<RulesTab />);
    открыть('Броски');
    завести();
    fireEvent.click(screen.getByText('+ ещё часть'));

    const die = Object.values(useWorld.getState().system.constants ?? {})[0];
    expect(die?.dice).toHaveLength(2);

    expect(screen.getAllByPlaceholderText('как зовётся эта часть')).toHaveLength(2);

    const [first] = screen.getAllByPlaceholderText('как зовётся эта часть');
    fireEvent.change(first!, { target: { value: 'Надежда' } });
    expect(Object.values(useWorld.getState().system.constants ?? {})[0]?.dice?.[0])
      .toEqual({ sides: 20, name: 'nadezhda', label: 'Надежда' });
  });

  it('поле «сколько»: единица и пустое поле снимают ключ — умолчание в данные не пишется', () => {
    renderOpen(<RulesTab />);
    открыть('Броски');
    завести();
    const dice = () => Object.values(useWorld.getState().system.constants ?? {})[0]!.dice!;
    expect(dice()).toEqual([{ sides: 20 }]);

    fireEvent.click(screen.getByText('+ ещё часть'));
    expect(dice()[1]).toEqual({ sides: 20 });

    const [count] = screen.getAllByPlaceholderText('сколько');
    fireEvent.change(count!, { target: { value: '3' } }); fireEvent.blur(count!);
    expect(dice()[0]!.count).toBe(3);
    fireEvent.change(count!, { target: { value: '1' } }); fireEvent.blur(count!);
    expect('count' in dice()[0]!).toBe(false);

    fireEvent.change(count!, { target: { value: '2' } }); fireEvent.blur(count!);
    expect(dice()[0]!.count).toBe(2);
    fireEvent.change(count!, { target: { value: '' } }); fireEvent.blur(count!);
    expect('count' in dice()[0]!).toBe(false);

    fireEvent.change(count!, { target: { value: '' } });
    expect((count as HTMLInputElement).value).toBe('');
  });

  it('счёт костей — число или формула в одном поле: @пул берёт число из листа', () => {
    useWorld.setState(state => ({
      ...state,
      system: {
        ...emptySystem(),
        tables: { лист: { shape: 'single', columns: [{ key: 'пул', label: 'Пул', kind: 'number', default: 6 }] } },
        constants: { d: { label: 'Пул', kind: 'die', dice: [{ count: 1, sides: 6 }] } },
      },
      activeEffectId: null,
    }));
    renderOpen(<RulesTab />);
    открыть('Броски');
    fireEvent.change(screen.getByPlaceholderText('сколько'), { target: { value: '@пул' } }); fireEvent.blur(screen.getByPlaceholderText('сколько'));

    expect(Object.values(useWorld.getState().system.constants ?? {})[0]?.dice?.[0])
      .toEqual({ count: { expr: '@пул' }, sides: 6 });
    expect(within(screen.getByRole('dialog')).getByText(/по числу «Пул»/)).toBeTruthy();
  });

  it('чтение кости выбирается селектом; сумма в данных не оседает', () => {
    renderOpen(<RulesTab />);
    открыть('Броски');
    завести();
    const [key] = Object.keys(useWorld.getState().system.constants ?? {});

    fireEvent.click(screen.getByText('+ ещё часть'));

    const select = screen.getByDisplayValue('сумма');
    pickCombo(select, 'best');
    expect(useWorld.getState().system.constants?.[key!]?.read).toBe('best');

    pickCombo(select, 'count');
    expect(useWorld.getState().system.constants?.[key!]?.read)
      .toEqual({ kind: 'count', atLeast: 19 }, 'порог предлагается «почти максимум» по граням кости');

    pickCombo(select, 'sum');
    expect('read' in (useWorld.getState().system.constants?.[key!] ?? {})).toBe(false);
  });

  it('у одной кости выбора «что берём» нет — брать не из чего; у составной он на виду', () => {
    renderOpen(<RulesTab />);
    открыть('Броски');
    завести();
    expect(screen.queryByDisplayValue('сумма')).toBeNull();

    fireEvent.click(screen.getByText('+ ещё часть'));
    expect(screen.getByDisplayValue('сумма')).toBeTruthy();
  });

  it('правка броска заводится со своим именем и набором примитивов', () => {
    renderOpen(<RulesTab />);
    открыть('Броски');
    fireEvent.click(screen.getByText('+ Правка'));
    fireEvent.click(screen.getByText('Своё слово'));

    const name = screen.getByPlaceholderText('как это зовётся в вашем мире');
    fireEvent.change(name, { target: { value: 'Фора' } });

    fireEvent.click(screen.getByText('Перебросить').closest('button')!);

    const edits = useWorld.getState().system.roll_edits!;
    const [key] = Object.keys(edits);
    expect(edits[key!]).toEqual({
      label: 'Фора', ops: [{ op: 'addDie' }, { op: 'keepBest', n: 1 }],
    });
  });

  it('название из нескольких слов набирается целиком, ключ не меняется', () => {
    renderOpen(<RulesTab />);
    открыть('Броски');
    завести();
    const [ключ] = Object.keys(useWorld.getState().system.constants ?? {});
    const name = screen.getByPlaceholderText('название кости');

    for (const шаг of ['Ведущая', 'Ведущая ', 'Ведущая кость', 'Ведущая кость ', 'Ведущая кость проверки']) {
      fireEvent.change(name, { target: { value: шаг } });
    }

    const constants = useWorld.getState().system.constants!;
    expect(Object.keys(constants)).toEqual([ключ]);
    expect(constants[ключ!]!.label).toBe('Ведущая кость проверки');
  });

  it('грани кости: стёр «20», набрал «100» — кость стала к100', () => {
    renderOpen(<RulesTab />);
    открыть('Броски');
    завести();
    const term = document.querySelector('.dice-term')!;
    const [, sides] = [...term.querySelectorAll('input')] as HTMLInputElement[];

    fireEvent.change(sides!, { target: { value: '' } });
    expect(sides!.value).toBe('', 'пустота живёт, пока набирают');
    fireEvent.change(sides!, { target: { value: '100' } });
    fireEvent.blur(sides!);

    const [key] = Object.keys(useWorld.getState().system.constants ?? {});
    expect(useWorld.getState().system.constants![key!]!.dice![0]!.sides).toBe(100);
  });

  it('«прибавить к итогу» — кость: слово кладёт прибавку, а не кость в набор', () => {
    renderOpen(<RulesTab />);
    открыть('Броски');
    fireEvent.click(screen.getByText('+ Правка'));
    fireEvent.click(screen.getByText('Своё слово'));
    fireEvent.click(screen.getByText('Прибавить').closest('button')!);

    const edits = useWorld.getState().system.roll_edits!;
    const [key] = Object.keys(edits);
    expect(edits[key!]!.ops).toEqual([{ op: 'plus', die: '1d6' }]);
    expect(screen.getByRole('dialog').querySelector('.dialog__sub')!.textContent).toMatch(/^Прибавить 1к6\./);
  });

  it('палитра правок — готовые фразы, включая оба направления взрыва', () => {
    renderOpen(<RulesTab />);
    открыть('Броски');
    fireEvent.click(screen.getByText('+ Правка'));
    fireEvent.click(screen.getByText('Своё слово'));
    fireEvent.click(screen.getByText(/^Другие правки:/));
    const [add] = screen.getAllByPlaceholderText('+ добавить…');
    const options = comboOptions(add!).map(o => o.label);
    expect(options).toContain('взрывать на максимуме');
    expect(options).toContain('взрывать на единице');
    expect(options).toContain('сдвинуть степень успеха');
  });

  it('в мире с одной костью про части не спрашивают вовсе', () => {
    useWorld.setState(state => ({
      ...state,
      system: {
        ...emptySystem(),
        constants: { lead: { label: 'к20', kind: 'die', dice: [{ count: 1, sides: 20 }] } },
        roll_edits: { фора: { label: 'Фора', ops: [{ op: 'addDie' }] } },
      },
      activeEffectId: null,
    }));
    renderOpen(<RulesTab />);
    открыть('Броски');
    expect(document.querySelectorAll('.chip__part').length).toBe(0);
  });

  it('в мире с составной костью часть выбирается в строке действия', () => {
    useWorld.setState(state => ({
      ...state,
      system: {
        ...emptySystem(),
        constants: {
          duality: {
            label: 'Кости дуальности', kind: 'die',
            dice: [
              { count: 1, sides: 12, name: 'hope', label: 'Надежда' },
              { count: 1, sides: 12, name: 'fear', label: 'Страх' },
            ],
          },
        },
        roll_edits: { вдох: { label: 'Вдохновение', ops: [{ op: 'addDie' }] } },
      },
      activeEffectId: null,
    }));
    renderOpen(<RulesTab />);
    открыть('Броски');
    openRow('Вдохновение');

    const part = screen.getByLabelText('чему именно');
    expect(comboOptions(part).map(o => o.label)).toEqual(['весь бросок', 'Надежда', 'Страх']);

    pickCombo(part, 'hope');
    expect(useWorld.getState().system.roll_edits!.вдох!.ops[0]).toEqual({ op: 'addDie', part: 'hope' });

    const phrase = part.closest('[role="dialog"]')!.querySelector('.dialog__sub')!.textContent;
    expect(phrase).toMatch(/^Добавить кость \(Надежда\)\./);
  });

  it('«гасится» ссылается на другую правку — закон гашения это данные', () => {
    useWorld.setState(state => ({
      ...state,
      system: {
        ...emptySystem(),
        roll_edits: {
          up: { label: 'Фора', ops: [{ op: 'addDie' }] },
          down: { label: 'Подножка', ops: [{ op: 'addDie' }] },
        },
      },
      activeEffectId: null,
    }));
    renderOpen(<RulesTab />);
    открыть('Броски');
    openRow('Фора');

    pickCombo(screen.getAllByPlaceholderText('+ слово')[0]!, 'down');

    const edits = useWorld.getState().system.roll_edits!;
    expect(edits.up!.cancels).toEqual(['down']);
    expect(edits.down!.cancels).toEqual(['up']);
  });

  it('пару «гасят друг друга» снимают с обеих сторон, даже если ссылка была односторонней', () => {
    useWorld.setState(state => ({
      ...state,
      system: {
        ...emptySystem(),
        roll_edits: {
          a: { label: 'Фора', ops: [{ op: 'addDie' }] },
          z: { label: 'Подножка', ops: [{ op: 'addDie' }], cancels: ['a'] },
        },
      },
      activeEffectId: null,
    }));
    renderOpen(<RulesTab />);
    открыть('Броски');
    fireEvent.click(screen.getAllByTitle('больше не гасят друг друга')[0]!);
    expect('cancels' in useWorld.getState().system.roll_edits!.z!).toBe(false);
  });

  it('удалённая правка забирает за собой встречную ссылку', () => {
    useWorld.setState(state => ({
      ...state,
      system: {
        ...emptySystem(),
        roll_edits: {
          up: { label: 'Фора', ops: [{ op: 'addDie' }], cancels: ['down'] },
          down: { label: 'Подножка', ops: [{ op: 'addDie' }], cancels: ['up'] },
        },
      },
      activeEffectId: null,
    }));
    renderOpen(<RulesTab />);
    открыть('Броски');

    openRow('Фора');
    fireEvent.click(within(screen.getByRole('dialog')).getByText('Удалить правку'));
    fireEvent.click(within(screen.getByRole('dialog')).getByText('точно убрать'));

    const edits = useWorld.getState().system.roll_edits!;
    expect(edits.up).toBeUndefined();
    expect('cancels' in edits.down!, 'ссылки в пустоту не остаётся').toBe(false);
  });

  it('правку, на которую ссылается эффект, удалить нельзя', () => {
    useWorld.setState(state => ({
      ...state,
      system: {
        ...emptySystem(),
        roll_edits: { up: { label: 'Фора', ops: [{ op: 'addDie' }] } },
        effects: {
          lucky: {
            label: 'Везучий', activation: 'passive',
            modifiers: [{ kind: 'edit', call: 'roll', param: 'edits', edit: 'up' }],
          },
        },
      },
      activeEffectId: null,
    }));
    renderOpen(<RulesTab />);
    открыть('Броски');
    const guarded = screen.getByTitle('правка используется эффектом') as HTMLButtonElement;
    expect(guarded.disabled).toBe(true);
  });

  it('таблица с ключом «число»: новая строка получает свободное число, а не 0', () => {
    useWorld.setState(state => ({ ...state, system: { ...emptySystem(), tables: { владение: { label: 'Владение', key: 'number', rows: [{ value: 0 }] } } } as never }));
    renderOpen(<RulesTab />);
    открыть('Таблицы');
    fireEvent.click(screen.getByText('Владение'));
    fireEvent.click(screen.getByText('+ строка'));
    fireEvent.click(screen.getByText('+ строка'));
    expect(useWorld.getState().system.tables!.владение!.rows!.map(r => r.value)).toEqual([0, 1, 2]);
  });

  it('таблица по диапазонам заводится в словарь системы', () => {
    renderOpen(<RulesTab />);
    открыть('Таблицы');
    fireEvent.click(screen.getByText('+ таблица'));
    const tables = Object.values(useWorld.getState().system.tables ?? {});
    expect(tables.length).toBe(1);
    expect(screen.getByPlaceholderText('как зовётся таблица')).toBeTruthy();
  });

  it('переименование первой кости не трогает вторую и не меняет порядок', () => {
    useWorld.setState(state => ({
      ...state,
      system: {
        ...emptySystem(),
        constants: {
          dieA: { label: 'Кость А', kind: 'die', dice: [{ count: 1, sides: 20 }] },
          dieB: { label: 'Кость Б', kind: 'die', dice: [{ count: 1, sides: 6 }] },
        },
      },
      activeEffectId: null,
    }));
    renderOpen(<RulesTab />);
    открыть('Броски');

    openRow('Кость А');
    const first = screen.getByDisplayValue('Кость А');
    fireEvent.change(first, { target: { value: 'Секира' } });

    const constants = useWorld.getState().system.constants!;
    expect(Object.keys(constants)).toEqual(['dieA', 'dieB']);
    expect(constants.dieB).toEqual({ label: 'Кость Б', kind: 'die', dice: [{ count: 1, sides: 6 }] });
    expect(constants.dieA).toEqual({ label: 'Секира', kind: 'die', dice: [{ count: 1, sides: 20 }] });
  });

  it('кость, на которую ссылается бросок в эффекте, удалить нельзя', () => {
    useWorld.setState(state => ({
      ...state,
      system: {
        ...emptySystem(),
        constants: { lead: { label: 'Ведущая кость', kind: 'die', dice: [{ count: 1, sides: 20 }] } },
        effects: {
          hit: {
            label: 'Удар', activation: 'manual', params: [],
            steps: [{ id: 'удар_бросок', type: 'roll', die: 'lead', by: { expr: '@действующий' } }],
          },
        },
      },
      activeEffectId: null,
    }));
    renderOpen(<RulesTab />);
    открыть('Броски');
    const where = within(screen.getByRole('dialog')).getByText('Где бросают:').parentElement!;
    expect(where.textContent).toContain('«Удар»');
    const guarded = within(screen.getByRole('dialog')).getByText('Удалить') as HTMLButtonElement;
    expect(guarded.disabled).toBe(true);
    expect(guarded.title).toContain('Кость используется');
    expect(guarded.title).toContain('«Удар»');
  });

  it('таблицу, на которую ссылается поле, удалить нельзя', () => {
    useWorld.setState(state => ({
      ...state,
      system: {
        ...emptySystem(),
        tables: { лист: { shape: 'single', columns: [{ key: 'pb', label: 'Бонус мастерства', expr: { expr: 'table("proficiency", #level)' } }] }, proficiency: { label: 'Бонус мастерства', key: 'range',
          columns: [{ key: 'value', label: 'значение', kind: 'number' }], rows: [{ from: 1, to: 4, cells: { value: 2 } }] } },
      },
      activeEffectId: null,
    }));
    renderOpen(<RulesTab />);
    открыть('Таблицы');
    const guarded = screen.getByTitle(/^нельзя удалить: берут отсюда:/) as HTMLButtonElement;
    expect(guarded.disabled).toBe(true);
  });

  it('таблицу, которая стоит только в блоке листа, удалить можно — подсказка называет блок, откуда она уйдёт', () => {
    useWorld.setState(state => ({
      ...state,
      system: { ...emptySystem(), tables: { броня: { label: 'Броня', owner: 'sheet', key: 'word', columns: [{ key: 'класс', label: 'Класс', kind: 'number' }], rows: [{ value: 'голова' }] } },
        blocks: [{ key: 'Бой', parts: [{ table: 'броня' }] }] },
      activeEffectId: null,
    }));
    renderOpen(<RulesTab />);
    открыть('Таблицы');
    const remove = screen.getByTitle(/^удалить таблицу из системы и убрать из блоков: блок «Бой»/) as HTMLButtonElement;
    expect(remove.disabled).toBe(false);
  });

  it('таблицу, которую никто не берёт, удаляют кнопкой в её шапке', () => {
    useWorld.setState(state => ({
      ...state,
      system: { ...emptySystem(), tables: { старое: { label: 'Старое', key: 'word', rows: [{ value: 'имя' }] } } },
      activeEffectId: null,
    }));
    renderOpen(<RulesTab />);
    открыть('Таблицы');
    fireEvent.click(screen.getByTitle('удалить таблицу из системы'));
    fireEvent.click(screen.getByText('точно убрать'));
    expect(useWorld.getState().system.tables?.старое).toBeUndefined();
  });

  it('смена ключа на диапазоны не стирает строки молча — сначала вопрос', () => {
    useWorld.setState(state => ({
      ...state,
      system: { ...emptySystem(), tables: { типы: { label: 'Типы', key: 'word', rows: [{ value: 'огонь' }, { value: 'холод' }] } } },
      activeEffectId: null,
    }));
    renderOpen(<RulesTab />);
    открыть('Таблицы');
    fireEvent.click(screen.getAllByText('Типы').at(-1)!);
    pickCombo(comboWith('range')[0]!, 'range');
    expect(useWorld.getState().system.tables!.типы!.rows).toHaveLength(2);
    fireEvent.click(screen.getByText('сменить и стереть строки'));
    expect(useWorld.getState().system.tables!.типы!.key).toBe('range');
  });

  it('таблица как лист: у строки есть подпись, формула правится в строке формул, колонку можно растянуть', () => {
    useWorld.setState(state => ({
      ...state,
      system: {
        ...emptySystem(),
        tables: { лист: { shape: 'single', columns: [{ key: 'сила', label: 'Сила', kind: 'number' }] }, wield: {
          label: 'Способ атаки', key: 'word',
          columns: [{ key: 'attack', label: 'Бонус атаки', kind: 'number' }],
          rows: [{ value: 'ближний бой', cells: { attack: { expr: '@сила + 2' } } }],
        } },
      },
      activeEffectId: null,
    }));
    useFormulaBar.getState().dismiss();
    renderOpen(<><FormulaBar /><RulesTab /></>);
    открыть('Таблицы');
    fireEvent.click(screen.getAllByText('Способ атаки').at(-1)!);
    expect(screen.getByDisplayValue('ближний бой')).toBeTruthy();
    expect(document.querySelector('.formula-bar')).toBeNull();

    fireEvent.click(screen.getByTitle('@сила + 2'));
    const bar = document.querySelector('.formula-bar')!;
    expect(bar.textContent).toContain('Способ атаки · «ближний бой» · Бонус атаки');
    expect(document.querySelector('.formula-field--spot')).not.toBeNull();
    const tail = [...bar.querySelectorAll('input.chips__text')].at(-1) as HTMLInputElement;
    fireEvent.change(tail, { target: { value: ' + 3' } });
    expect(useWorld.getState().system.tables!.wield!.rows![0]!.cells!.attack).toEqual({ expr: '@сила + 2' });
    fireEvent.click(screen.getByText('готово'));
    expect(useWorld.getState().system.tables!.wield!.rows![0]!.cells!.attack).toEqual({ expr: '@сила + 3' });

    const grid = screen.getByLabelText('ширина колонки «Бонус атаки»').closest('.sheet-grid') as HTMLElement;
    const before = grid.style.gridTemplateColumns;
    act(() => {
      screen.getByLabelText('ширина колонки «Бонус атаки»').dispatchEvent(new MouseEvent('pointerdown', { bubbles: true, clientX: 100 }));
      window.dispatchEvent(new MouseEvent('pointermove', { clientX: 180 }));
      window.dispatchEvent(new MouseEvent('pointerup'));
    });
    expect(grid.style.gridTemplateColumns).not.toBe(before);
  });

});

describe('Быстрые настройки: крит и броня пишутся данными', () => {
  beforeEach(() => {
    useWorld.setState(state => ({
      ...state,
      system: {
        ...emptySystem(),
        tables: { лист: { shape: 'single', columns: [
          { key: 'хиты', label: 'Хиты', kind: 'number', default: 20 },
          { key: 'броня', label: 'Броня', kind: 'number', default: 5 },
        ] } },
        effects: { урон: { label: 'Урон', params: [{ key: 'сколько', label: 'Сколько', kind: 'number', role: 'amount' }], steps: [] } },
      },
      activeEffectId: null,
    }));
  });

  it('«взрывная кость» заводит правку и правило комнаты, «нет» убирает', () => {
    renderOpen(<RulesTab />);
    открыть('Быстрые настройки');
    fireEvent.click(screen.getByText('взрывная кость'));
    expect(useWorld.getState().system.grants).toContain('crit_explode_rule');
    expect(useWorld.getState().system.roll_edits?.crit_explode).toBeTruthy();
    fireEvent.click(screen.getByText('нет'));
    expect(useWorld.getState().system.grants ?? []).not.toContain('crit_explode_rule');
  });

  it('броня без входа-листа у эффекта урона ничего не пишет и говорит почему', () => {
    renderOpen(<RulesTab />);
    открыть('Быстрые настройки');
    fireEvent.click(screen.getByText('порог'));
    expect(screen.getByText(/нет входа-листа/)).toBeTruthy();
    expect(screen.queryByText('Записать')).toBeNull();
  });

  it('броня «порог» ложится в вызываемый эффект урона после подтверждения', () => {
    useWorld.getState().editSystem(draft => { draft.effects.урон!.params = [...(draft.effects.урон!.params ?? []), { key: 'лист', kind: 'sheet' } as never]; });
    renderOpen(<RulesTab />);
    открыть('Быстрые настройки');
    pickCombo(comboWith('броня').at(-1)!, 'броня');
    pickCombo(comboWith('хиты')[0]!, 'хиты');
    fireEvent.click(screen.getByText('порог'));
    fireEvent.click(screen.getByText('Записать'));
    const tail = useWorld.getState().system.effects?.урон?.steps ?? [];
    expect(tail.map(s => s.type)).toEqual(['check', 'branch', 'stop', 'end', 'apply']);
    expect((tail[0] as { successWhen?: string }).successWhen).toBe('over');
    expect((tail[0] as { versus?: { expr?: string } }).versus?.expr).toBe('@лист.броня');
    expect(tail[1]).toEqual({ type: 'branch', if: { expr: `not @${String(tail[0]!.id)}.success` } });
    expect(tail[2]).toEqual({ type: 'stop', note: { expr: '"броня выдержала"' } });
  });
});
