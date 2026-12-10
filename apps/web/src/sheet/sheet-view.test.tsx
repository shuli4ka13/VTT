// @vitest-environment jsdom
import { describe, it, expect, afterEach } from 'vitest';
import { render, screen, fireEvent, cleanup } from '@testing-library/react';
import { SheetView } from './sheet-view.tsx';
import type { System, Sheet } from '@vtt/schema';
import type { Reader } from '../engine/use-calc.ts';

const system = {
  tables: { лист: { shape: 'single', columns: [
    { key: 'ловкость', label: 'Ловкость', kind: 'number', default: 14 },
    { key: 'хиты', label: 'Хиты', kind: 'number', default: 20 },
    { key: 'броня', label: 'Броня', expr: { expr: '10' } },
  ] } },
  rolls: { проверка: { die: 'к20', fields: [{ table: 'лист', column: 'ловкость' }] } },
} as unknown as System;

const sheet = { id: 'а', name: 'Арвен', values: { ловкость: 14, хиты: 17 } } as unknown as Sheet;

const reader: Reader = {
  valueOf: () => ({ ok: true, value: 12 }),
  rollOf: () => null,
};


const underTitles = (): Record<string, string> => {
  const out: Record<string, string> = {};
  let title = '';
  for (const node of document.querySelectorAll('.sheet-table__section, .sheet-table__row')) {
    if (node.classList.contains('sheet-table__section')) title = node.textContent ?? '';
    else out[node.textContent ?? ''] = title;
  }
  return out;
};

describe('лист за столом', () => {
  afterEach(() => { cleanup(); });

  describe('поле «текст»', () => {
    const noted = {
      tables: { лист: { shape: 'single', columns: [
        { key: 'имя', label: 'Имя', kind: 'text' },
        { key: 'заметки', label: 'Заметки', kind: 'note' },
      ] } },
    } as unknown as System;
    const written = { id: 'а', name: 'Арвен', values: { заметки: 'долг трактирщику\n3 золотых' } } as unknown as Sheet;

    it('вписывается в несколько строк и уходит целиком, когда поле покинуто', () => {
      const sent: [string, unknown][] = [];
      render(<SheetView system={noted} sheet={written} reader={reader} onChange={(tag, value) => sent.push([tag, value])} />);
      const area = screen.getByLabelText('Заметки') as HTMLTextAreaElement;
      expect(area.tagName).toBe('TEXTAREA');
      expect(area.value).toBe('долг трактирщику\n3 золотых');
      fireEvent.change(area, { target: { value: 'долг отдан\nищу проводника' } });
      expect(sent).toEqual([]);
      fireEvent.blur(area);
      expect(sent).toEqual([['заметки', 'долг отдан\nищу проводника']]);
    });

    it('без правки ничего не уходит', () => {
      const sent: unknown[] = [];
      render(<SheetView system={noted} sheet={written} reader={reader} onChange={(tag, value) => sent.push([tag, value])} />);
      const area = screen.getByLabelText('Заметки');
      fireEvent.focus(area);
      fireEvent.blur(area);
      expect(sent).toEqual([]);
    });

    it('тому, кто не правит, показывается текстом с переносами, во всю ширину блока', () => {
      render(<SheetView system={noted} sheet={written} reader={reader} />);
      expect(document.querySelector('textarea')).toBeNull();
      const shown = document.querySelector('.note-text')!;
      expect(shown.textContent).toBe('долг трактирщику\n3 золотых');
      expect(shown.closest('.field--wide')).not.toBeNull();
    });
  });

  it('кнопка «бросить» есть только у поля с броском и зовёт его по тегу', () => {
    const rolled: string[] = [];
    render(<SheetView system={system} sheet={sheet} reader={reader} onChange={() => {}} onRoll={tag => rolled.push(tag)} />);

    const buttons = screen.getAllByText('бросить');
    expect(buttons).toHaveLength(1);
    fireEvent.click(buttons[0]!);
    expect(rolled).toEqual(['ловкость']);
  });

  it('переключатель — только у «да/нет»: на числе он не рисуется, поле остаётся обычным', () => {
    const toggled = { tables: { лист: { shape: 'single', columns: [{ key: 'бой', label: 'Идёт бой', kind: 'number', control: { kind: 'toggle' } }] } } } as unknown as System;
    render(<SheetView system={toggled} sheet={{ ...sheet, values: { бой: 0 } } as Sheet} reader={reader} onChange={() => {}} />);
    expect(screen.queryByRole('switch')).toBeNull();
  });

  it('вычисляемое поле не редактируется, а показывается', () => {
    render(<SheetView system={system} sheet={sheet} reader={reader} onChange={() => {}} />);
    const shown = [...document.querySelectorAll('.input--shown')].map(node => node.textContent);
    expect(shown).toEqual(['12']);
  });

  it('без onChange лист только читается', () => {
    render(<SheetView system={system} sheet={sheet} reader={reader} />);
    expect(document.querySelectorAll('input')).toHaveLength(0);
    expect(document.body.textContent).toContain('Арвен');
  });

  it('поля с одной подписью раздела выводятся подразделом с заголовком', () => {
    const grouped = {
      tables: {
        abilities: { shape: 'rows', columns: [{ key: 'name', label: 'Название', kind: 'text' }], rows: [
          { value: 'str', label: 'Сила' },
          { value: 'dex', label: 'Ловкость' },
        ] },
        навыки: { shape: 'rows', owner: 'sheet', columns: [
          { key: 'ability', label: 'Характеристика', kind: 'choice', from: 'abilities' },
          { key: 'prof', label: 'Мастерство', kind: 'number' },
        ], rows: [
          { value: 'athletics', label: 'Атлетика', cells: { ability: 'str' } },
          { value: 'acrobatics', label: 'Акробатика', cells: { ability: 'dex' } },
          { value: 'stealth', label: 'Скрытность', cells: { ability: 'dex' } },
        ] },
      },
      blocks: [{ key: 'Навыки', parts: [{ table: 'навыки', by: 'ability' }] }],
    } as unknown as System;
    render(<SheetView system={grouped} sheet={{ id: 'б', name: 'Бор', values: {} } as unknown as Sheet} reader={reader} onChange={() => {}} />);
    const titles = [...document.querySelectorAll('.sheet-section__title')].map(node => node.textContent);
    expect(titles).toEqual(['Сила', 'Ловкость']);
    expect(underTitles()).toEqual({ Атлетика: 'Сила', Акробатика: 'Ловкость', Скрытность: 'Ловкость' });
  });

  it('группировка по колонке, которую вписывает игрок, — по значениям этого листа, в порядке вариантов', () => {
    const grouped = {
      tables: {
        ступени: { key: 'number', rows: [{ value: 0, label: 'нет' }, { value: 1, label: 'владение' }, { value: 2, label: 'мастерство' }] },
        навыки: { owner: 'sheet', key: 'word', columns: [
          { key: 'prof', label: 'Владение', kind: 'choice', from: 'ступени', default: 0 },
        ], rows: [
          { value: 'athletics', label: 'Атлетика' },
          { value: 'acrobatics', label: 'Акробатика' },
          { value: 'stealth', label: 'Скрытность' },
        ] },
      },
      blocks: [{ key: 'Навыки', parts: [{ table: 'навыки', by: 'prof' }] }],
    } as unknown as System;
    const values: Record<string, unknown> = { 'навыки.athletics.prof': 2, 'навыки.stealth.prof': 1 };
    const own: Reader = { valueOf: tag => ({ ok: true, value: values[tag] ?? 0 }), rollOf: () => null, storedOf: tag => values[tag] ?? 0 };
    render(<SheetView system={grouped} sheet={{ id: 'в', name: 'Вера', values } as unknown as Sheet} reader={own} onChange={() => {}} />);
    const titles = [...document.querySelectorAll('.sheet-section__title')].map(node => node.textContent);
    expect(titles).toEqual(['нет', 'владение', 'мастерство']);
    expect(underTitles()).toEqual({ Акробатика: 'нет', Скрытность: 'владение', Атлетика: 'мастерство' });
  });
});

const single = (key: string, label: string) => ({ shape: 'single', columns: [{ key, label, kind: 'number', default: 1 }] });

const pagedSystem = (extra: Record<string, unknown> = {}) => ({
  tables: { а: single('а1', 'Сила'), б: single('б1', 'Хиты'), в: single('в1', 'Монеты'), г: single('г1', 'Заметка') },
  pages: [{ key: 'Шапка', top: true }, { key: 'Бой' }, { key: 'Вещи' }, { key: 'Пустая' }],
  blocks: [
    { key: 'Главное', page: 'Шапка', parts: [{ table: 'а' }] },
    { key: 'Здоровье', page: 'Бой', parts: [{ table: 'б' }] },
    { key: 'Деньги', page: 'Вещи', parts: [{ table: 'в' }] },
    { key: 'Скрытое', page: 'Пустая', parts: [{ table: 'г' }] },
  ],
  ...extra,
}) as unknown as System;

describe('страницы листа', () => {
  afterEach(cleanup);
  const base = { sheet, reader, onChange: () => {} };

  it('без pages закладок нет и все блоки подряд', () => {
    render(<SheetView system={pagedSystem()} {...base} />);
    expect(screen.queryByRole('tablist')).toBeNull();
    expect(document.body.textContent).toContain('Здоровье');
    expect(document.body.textContent).toContain('Деньги');
  });

  it('шапка видна всегда, закладки по страницам, переключение меняет блоки', () => {
    const chosen: string[] = [];
    const view = (at: string | null) => (
      <SheetView system={pagedSystem()} {...base} only={['а1', 'б1', 'в1']} pages={{ at, onAt: name => chosen.push(name) }} />
    );
    const { rerender } = render(view(null));
    expect(screen.getAllByRole('tab').map(tab => tab.textContent)).toEqual(['Бой', 'Вещи']);
    expect(document.body.textContent).toContain('Главное');
    expect(document.body.textContent).toContain('Здоровье');
    expect(document.body.textContent).not.toContain('Деньги');
    fireEvent.click(screen.getByText('Вещи'));
    expect(chosen).toEqual(['Вещи']);
    rerender(view('Вещи'));
    expect(document.body.textContent).toContain('Главное');
    expect(document.body.textContent).toContain('Деньги');
    expect(document.body.textContent).not.toContain('Здоровье');
  });

  it('блок со списком без полей виден, только если список передан; список рисуется внутри блока', () => {
    const system = pagedSystem({
      pages: [{ key: 'Шапка', top: true }, { key: 'Бой' }, { key: 'Сумка' }],
      blocks: [{ key: 'Здоровье', page: 'Бой', parts: [{ table: 'б' }] }, { key: 'Вещи', page: 'Сумка', list: 'things', parts: [] }],
    });
    const { rerender } = render(<SheetView system={system} {...base} pages={{ at: 'Сумка', onAt: () => {} }} />);
    expect(screen.getAllByRole('tab').map(tab => tab.textContent)).toEqual(['Бой']);
    rerender(<SheetView system={system} {...base} pages={{ at: 'Сумка', onAt: () => {} }} lists={{ things: <p>Снаряжение тут</p> }} />);
    expect(screen.getAllByRole('tab').map(tab => tab.textContent)).toEqual(['Бой', 'Сумка']);
    expect(screen.getByText('Снаряжение тут').closest('.card')!.textContent).toContain('Вещи');
  });

  it('сетка: ячейка шириной блока, «под» — в той же ячейке, скрытый первый блок держит ячейку, пустая ячейка уходит', () => {
    const system = pagedSystem({
      pages: [{ key: 'Главная' }],
      blocks: [
        { key: 'Один', width: 4, parts: [{ table: 'а' }] },
        { key: 'Два', under: true, parts: [{ table: 'б' }] },
        { key: 'Три', width: 8, parts: [{ table: 'в' }] },
        { key: 'Четыре', parts: [{ table: 'г' }] },
      ],
    });
    const cells = () => [...document.querySelectorAll('.sheet-page .sheet-cell')].map(cell => [(cell as HTMLElement).style.getPropertyValue('--w'), [...cell.querySelectorAll('.sheet-slot')].map(slot => (slot as HTMLElement).dataset.slot)]);
    const { rerender } = render(<SheetView system={system} {...base} pages={{ at: null, onAt: () => {} }} />);
    expect(cells()).toEqual([['4', ['Один', 'Два']], ['8', ['Три']], ['12', ['Четыре']]]);
    rerender(<SheetView system={system} {...base} only={['б1', 'г1']} pages={{ at: null, onAt: () => {} }} />);
    expect(cells()).toEqual([['4', ['Два']], ['12', ['Четыре']]]);
  });

  it('заданная высота ставится блоку; без высоты — по содержимому', () => {
    const system = pagedSystem({ pages: [{ key: 'Главная' }], blocks: [{ key: 'Один', height: 300, parts: [{ table: 'а' }] }, { key: 'Два', parts: [{ table: 'б' }] }] });
    render(<SheetView system={system} {...base} pages={{ at: null, onAt: () => {} }} />);
    const one = document.querySelector('[data-slot="Один"]') as HTMLElement;
    expect(one.className).toContain('sheet-slot--sized');
    expect(one.style.getPropertyValue('--h')).toBe('300px');
    expect((document.querySelector('[data-slot="Два"]') as HTMLElement).className).not.toContain('sheet-slot--sized');
  });

  it('без правки на листе нет ручек переноса и растягивания', () => {
    render(<SheetView system={pagedSystem()} {...base} pages={{ at: null, onAt: () => {} }} />);
    expect(document.querySelector('.sheet-grip, .sheet-resize')).toBeNull();
  });

  it('«по два в строку» ставит полям блока два столбца', () => {
    const system = pagedSystem({ blocks: [{ key: 'Главное', per: 2, parts: [{ table: 'а' }] }] });
    render(<SheetView system={system} {...base} />);
    expect((document.querySelector('.row--per') as HTMLElement).style.gridTemplateColumns).toBe('repeat(2, minmax(0, 1fr))');
  });

  it('с all закладка есть и у пустой страницы, на ней — подсказка', () => {
    render(<SheetView system={pagedSystem()} {...base} only={['а1', 'б1']} pages={{ at: 'Вещи', onAt: () => {}, all: true }} />);
    expect(screen.getAllByRole('tab').map(tab => tab.textContent)).toEqual(['Бой', 'Вещи', 'Пустая']);
    expect(document.body.textContent).toContain('На этой странице пока пусто');
  });
});

describe('таблица блока в несколько столбцов', () => {
  afterEach(cleanup);
  const table = {
    abilities: { shape: 'rows', columns: [{ key: 'name', label: 'Название', kind: 'text' }], rows: [
      { value: 'str', label: 'Сила' }, { value: 'dex', label: 'Ловкость' },
    ] },
    навыки: { shape: 'rows', owner: 'sheet', columns: [
      { key: 'ability', label: 'Характеристика', kind: 'choice', from: 'abilities' },
      { key: 'prof', label: 'Мастерство', kind: 'number' },
    ], rows: [
      { value: 'a1', label: 'Атлетика', cells: { ability: 'str' } },
      { value: 'a2', label: 'Борьба', cells: { ability: 'str' } },
      { value: 'b1', label: 'Акробатика', cells: { ability: 'dex' } },
      { value: 'b2', label: 'Скрытность', cells: { ability: 'dex' } },
    ] },
  };
  const make = (part: Record<string, unknown>, split?: number) => ({
    tables: table,
    blocks: [{ key: 'Навыки', ...(split ? { split } : {}), parts: [{ table: 'навыки', ...part }] }],
  }) as unknown as System;

  it('split 2: две сетки, у каждой свои шапки колонок', () => {
    render(<SheetView system={make({}, 2)} sheet={sheet} reader={reader} onChange={() => {}} />);
    const grids = document.querySelectorAll('.sheet-table');
    expect(grids).toHaveLength(2);
    for (const grid of grids) expect(grid.querySelector('.field__label')?.textContent).toBeTruthy();
    expect([...grids[0]!.querySelectorAll('.sheet-table__row')].map(n => n.textContent)).toEqual(['Атлетика', 'Борьба']);
    expect([...grids[1]!.querySelectorAll('.sheet-table__row')].map(n => n.textContent)).toEqual(['Акробатика', 'Скрытность']);
  });

  it('подзаголовок не остаётся последним в столбце: уходит вместе со строками', () => {
    render(<SheetView system={make({ by: 'ability' }, 2)} sheet={sheet} reader={reader} onChange={() => {}} />);
    const grids = document.querySelectorAll('.sheet-table');
    expect(grids).toHaveLength(2);
    expect([...grids[0]!.querySelectorAll('.sheet-table__section')].map(n => n.textContent)).toEqual(['Сила']);
    expect([...grids[1]!.querySelectorAll('.sheet-table__section')].map(n => n.textContent)).toEqual(['Ловкость']);
    expect(grids[0]!.lastElementChild!.classList.contains('sheet-table__section')).toBe(false);
  });

  it('без split — одна сетка', () => {
    render(<SheetView system={make({})} sheet={sheet} reader={reader} onChange={() => {}} />);
    expect(document.querySelectorAll('.sheet-table')).toHaveLength(1);
  });

  it('ширины колонок задаёт вёрстка: сетка несёт только число колонок, жёсткой ширины в разметке нет', () => {
    render(<SheetView system={make({}, 2)} sheet={sheet} reader={reader} onChange={() => {}} />);
    for (const grid of document.querySelectorAll<HTMLElement>('.sheet-table')) {
      const columns = grid.querySelectorAll(':scope > .field__label').length;
      expect(columns).toBeGreaterThan(0);
      expect(grid.style.getPropertyValue('--cols')).toBe(String(columns));
      expect(grid.style.gridTemplateColumns).toBe('');
    }
  });
});


const screenWidth = (narrow: boolean): void => {
  Object.defineProperty(window, 'matchMedia', {
    configurable: true,
    writable: true,
    value: (query: string) => ({ matches: narrow, media: query, addEventListener: () => undefined, removeEventListener: () => undefined }),
  });
};

describe('телефон: блоки и таблицы', () => {
  afterEach(() => { cleanup(); Reflect.deleteProperty(window, 'matchMedia'); });
  const base = { sheet, reader, onChange: () => {} };
  const phoned = () => pagedSystem({
    pages: [{ key: 'Шапка', top: true }, { key: 'Бой' }],
    blocks: [
      { key: 'Главное', page: 'Шапка', phone: 'hide', parts: [{ table: 'а' }] },
      { key: 'Здоровье', page: 'Бой', phone: 'fold', parts: [{ table: 'б' }] },
      { key: 'Деньги', page: 'Бой', phone: 'hide', parts: [{ table: 'в' }] },
      { key: 'Заметка', page: 'Бой', parts: [{ table: 'г' }] },
    ],
  });
  const at = { at: null, onAt: () => {} };

  it('на узком скрытый блок не рисуется, свёрнутый раскрывается касанием; шапка ключ игнорирует', () => {
    screenWidth(true);
    render(<SheetView system={phoned()} {...base} pages={at} />);
    expect(document.body.textContent).not.toContain('Деньги');
    expect(document.body.textContent, 'полная шапка на телефоне свёрнута — её открывают касанием').not.toContain('Сила');
    const whole = screen.getByRole('button', { name: /Шапка/ });
    expect(whole.getAttribute('aria-expanded')).toBe('false');
    fireEvent.click(whole);
    expect(document.body.textContent).toContain('Сила');
    expect(document.body.textContent).toContain('Заметка');
    const head = screen.getByRole('button', { name: /Здоровье/ });
    expect(head.getAttribute('aria-expanded')).toBe('false');
    expect(screen.queryByText('Хиты')).toBeNull();
    fireEvent.click(head);
    expect(head.getAttribute('aria-expanded')).toBe('true');
    expect(document.body.textContent).toContain('Хиты');
    fireEvent.click(head);
    expect(screen.queryByText('Хиты')).toBeNull();
  });

  it('на узком страницы листа — бейджики со свайпом, закреплённая строка под рядом; на широком — закладки', () => {
    const chosen: string[] = [];
    const view = (wide: boolean) => {
      screenWidth(!wide);
      return render(<SheetView system={pagedSystem()} {...base} only={['а1', 'б1', 'в1']} pages={{ at: 'Бой', onAt: name => chosen.push(name) }} />);
    };
    view(false);
    const row = document.querySelector('.badges__row')!;
    expect(row.getAttribute('role')).toBe('tablist');
    expect(document.querySelector('.tabs')).toBeNull();
    const badges = document.querySelector('.badges')!;
    expect(badges.children[1]!.className).toContain('sheet__stick');
    const body = document.querySelector('.badges__body')!;
    fireEvent.touchStart(body, { touches: [{ clientX: 220, clientY: 100 }] });
    fireEvent.touchEnd(body, { changedTouches: [{ clientX: 100, clientY: 100 }] });
    expect(chosen).toEqual(['Вещи']);
    cleanup();
    view(true);
    expect(document.querySelector('.badges')).toBeNull();
    expect(document.querySelector('.tabs')).toBeTruthy();
  });

  it('на широком оба блока как обычно', () => {
    screenWidth(false);
    render(<SheetView system={phoned()} {...base} pages={at} />);
    expect(screen.queryByRole('button', { name: /Здоровье/ })).toBeNull();
    expect(document.body.textContent).toContain('Здоровье');
    expect(document.body.textContent).toContain('Хиты');
    expect(document.body.textContent).toContain('Деньги');
  });

  it('в режиме правки блоки не скрываются и не сворачиваются, у них пометка', () => {
    screenWidth(true);
    const edit = { onPlace: () => {}, onWidth: () => {}, onHeight: () => {} };
    render(<SheetView system={phoned()} {...base} pages={at} edit={edit} />);
    expect(document.body.textContent).toContain('Деньги');
    expect(document.body.textContent).toContain('Хиты');
    expect(screen.getByText('на телефоне свёрнут')).toBeTruthy();
    expect(screen.getByText('на телефоне скрыт')).toBeTruthy();
  });

  it('закреплена только строка имени; страница-шапка листается вместе с листом', () => {
    render(<SheetView system={pagedSystem()} {...base} pages={at} />);
    const stick = document.querySelector('.sheet__stick')!;
    expect(stick.querySelector('.sheet__name')).toBeTruthy();
    expect(stick.querySelector('.card')).toBeNull();
    expect(stick.querySelector('.sheet__pins')).toBeNull();
    expect(document.body.textContent).toContain('Сила');
  });

  it('поля, отмеченные «на виду при прокрутке», стоят в закреплённой строке подписью и значением', () => {
    const system = pagedSystem();
    (system.blocks![0]!.parts[0] as { pin?: string[] }).pin = ['а1'];
    render(<SheetView system={system} {...base} pages={at} />);
    const pins = document.querySelector('.sheet__stick .sheet__pins')!;
    expect(pins.textContent).toContain('Сила');
    expect(pins.querySelector('input')).toBeNull();
  });

  it('на листе, который отмеченного поля не рисует, в закреплённой строке его нет', () => {
    const system = pagedSystem();
    (system.blocks![0]!.parts[0] as { pin?: string[] }).pin = ['а1'];
    render(<SheetView system={system} {...base} pages={at} only={['б1']} />);
    expect(document.querySelector('.sheet__stick .sheet__pins')).toBeNull();
  });

  const tabled = (minor: string[]) => ({
    tables: {
      навыки: { shape: 'rows', owner: 'sheet', columns: [
        { key: 'a', label: 'Первая', kind: 'number' },
        { key: 'b', label: 'Вторая', kind: 'number' },
      ], rows: [{ value: 'r1', label: 'Атлетика' }, { value: 'r2', label: 'Борьба' }] },
    },
    blocks: [{ key: 'Навыки', parts: [{ table: 'навыки', ...(minor.length ? { minor } : {}) }] }],
  }) as unknown as System;
  const heads = () => [...document.querySelectorAll('.sheet-table > .field__label')].map(n => n.textContent);

  it('на узком убранная колонка уходит из строки и показывается по кнопке строки', () => {
    screenWidth(true);
    render(<SheetView system={tabled(['b'])} {...base} />);
    expect(heads()).toEqual(['Первая']);
    expect((document.querySelector('.sheet-table') as HTMLElement).style.getPropertyValue('--cols')).toBe('2');
    const buttons = screen.getAllByRole('button', { name: 'ещё' });
    expect(buttons).toHaveLength(2);
    expect(document.querySelector('.sheet-table__more')).toBeNull();
    fireEvent.click(buttons[0]!);
    expect(buttons[0]!.getAttribute('aria-expanded')).toBe('true');
    const more = document.querySelector('.sheet-table__more')!;
    expect(more.textContent).toContain('Вторая');
    expect(more.querySelector('input')).toBeTruthy();
  });

  it('на узком строку раскрывает и касание по её названию, не только кнопка', () => {
    screenWidth(true);
    render(<SheetView system={tabled(['b'])} {...base} />);
    expect(document.querySelector('.sheet-table__more')).toBeNull();
    const row = () => document.querySelector('.sheet-table__row--tap')!;
    fireEvent.click(row());
    expect(document.querySelector('.sheet-table__more')!.textContent).toContain('Вторая');
    expect(screen.getAllByRole('button', { name: 'ещё' })[0]!.getAttribute('aria-expanded')).toBe('true');
    fireEvent.click(row());
    expect(document.querySelector('.sheet-table__more')).toBeNull();
  });

  it('на широком все колонки и нет кнопки; пустой minor ничего не меняет', () => {
    screenWidth(false);
    render(<SheetView system={tabled(['b'])} {...base} />);
    expect(heads()).toEqual(['Первая', 'Вторая']);
    expect(screen.queryByRole('button', { name: 'ещё' })).toBeNull();
    cleanup();
    screenWidth(true);
    render(<SheetView system={tabled([])} {...base} />);
    expect(heads()).toEqual(['Первая', 'Вторая']);
    expect(screen.queryByRole('button', { name: 'ещё' })).toBeNull();
  });
});

describe('блок без заголовка', () => {
  afterEach(() => { cleanup(); Reflect.deleteProperty(window, 'matchMedia'); });
  const base = { sheet, reader, onChange: () => {} };
  const bared = () => pagedSystem({
    pages: [{ key: 'Шапка', top: true }, { key: 'Бой' }],
    blocks: [
      { key: 'Главное', page: 'Шапка', parts: [{ table: 'а' }] },
      { key: 'Здоровье', page: 'Бой', bare: true, phone: 'fold', parts: [{ table: 'б' }] },
      { key: 'Деньги', page: 'Бой', bare: true, parts: [{ table: 'в' }] },
    ],
  });
  const titles = () => [...document.querySelectorAll('.card__title')].map(node => node.textContent);

  it('на листе у блока с bare нет строки заголовка, содержимое на месте', () => {
    screenWidth(false);
    render(<SheetView system={bared()} {...base} pages={{ at: 'Бой', onAt: () => {} }} />);
    expect(titles()).not.toContain('Деньги');
    expect(document.body.textContent).toContain('Монеты');
  });

  it('в образце конструктора заголовок виден приглушённо', () => {
    screenWidth(false);
    const edit = { onPlace: () => {}, onWidth: () => {}, onHeight: () => {} };
    render(<SheetView system={bared()} {...base} pages={{ at: 'Бой', onAt: () => {} }} edit={edit} />);
    expect(titles()).toContain('Деньги');
    expect(screen.getByText('Деньги').closest('.sheet-bare-head')).toBeTruthy();
  });

  it('на телефоне у свёрнутого блока заголовок остаётся', () => {
    screenWidth(true);
    render(<SheetView system={bared()} {...base} pages={{ at: 'Бой', onAt: () => {} }} />);
    expect(screen.getByRole('button', { name: /Здоровье/ })).toBeTruthy();
    expect(titles()).not.toContain('Деньги');
  });
});
