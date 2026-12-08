// @vitest-environment jsdom
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { render, screen, fireEvent, cleanup, within } from '@testing-library/react';
import { useWorld, emptySystem, undoEdit } from '../../store/world.ts';
import { SheetSample } from './sheet-sample.tsx';
import { putFieldIn, removeFieldFrom, hintOf, nearField } from './loose-fields.tsx';
import { pickCombo } from '../../testing/cards.ts';
import { BlockOutline, moveInOutline } from './block-outline.tsx';
import { BlockPanel } from './block-panel.tsx';
import type { System } from '@vtt/schema';
import { SAMPLE_WORLDS } from '@vtt/engine/samples';
import { fieldsOf } from '@vtt/engine';

const opened = vi.fn();

function Outline() {
  const system = useWorld(s => s.system);
  const shown = useWorld(s => s.activeBlock);
  const pick = useWorld(s => s.pick);
  return <BlockOutline system={system} shown={shown} onPick={name => pick({ activeBlock: name })} onOpen={opened} />;
}

function Panel({ name }: { name: string }) {
  const system = useWorld(s => s.system);
  return <BlockPanel name={name} system={system} />;
}

const system = (): System => ({
  ...emptySystem(),
  tables: {
    лист: { shape: 'single', columns: [
      { key: 'hp', label: 'Хиты', kind: 'number' },
      { key: 'gold', label: 'Золото', kind: 'number' },
      { key: 'loose', label: 'Ничьё', kind: 'number' },
    ] },
    навыки: {
      label: 'Навыки', owner: 'sheet',
      columns: [{ key: 'ability', label: 'Характеристика', kind: 'number' }, { key: 'bonus', label: 'Бонус', kind: 'number' }],
      rows: [{ value: 'воля', label: 'Воля', cells: { ability: 'мудрость' } }],
    },
  },
  blocks: [
    { key: 'Здоровье', parts: [{ table: 'лист', columns: ['hp'] }] },
    { key: 'Богатство', parts: [{ table: 'лист', columns: ['gold'] }] },
  ],
} as System);

const addFromTable = (label: string) => {
  fireEvent.click(screen.getByRole('button', { name: /^\+ в блок/ }));
  fireEvent.click(screen.getByRole('button', { name: /^Поля из готовой таблицы/ }));
  fireEvent.click(screen.getByRole('button', { name: new RegExp(`^${label}`) }));
};

const blocksNow = () => useWorld.getState().system.blocks!;
const rowBoxes = () => [...document.querySelectorAll<HTMLInputElement>('.outline__row input[type="checkbox"]')];

describe('оглавление блоков: блоки и типы листов', () => {
  beforeEach(() => {
    opened.mockClear();
    useWorld.setState(state => ({ ...state, system: system(), activeFieldTag: null, activeBlock: null, activeColumn: null, activePage: null, activeSheetKind: null }));
  });
  afterEach(() => { cleanup(); });

  it('«+ тип» заводит тип, снятая отметка убирает блок с этого типа', () => {
    render(<Outline />);
    fireEvent.click(screen.getByText('+ тип'));
    const [key, kind] = Object.entries(useWorld.getState().system.sheets ?? {})[0]!;
    expect(kind.label).toBe('Новый тип листа');
    expect(useWorld.getState().activeSheetKind).toBe(key);
    const boxes = rowBoxes();
    expect(boxes).toHaveLength(2);
    fireEvent.click(boxes[1]!);
    expect(useWorld.getState().system.sheets?.[key]?.blocks).toEqual(['Здоровье']);
    fireEvent.click(rowBoxes()[1]!);
    expect(useWorld.getState().system.sheets?.[key]?.blocks).toBeUndefined();
  });

  it('щелчок по типу открывает окно типа с названием и «Удалить тип»; раздела «Что даёт всем листам» в нём нет', () => {
    useWorld.setState(state => ({ ...state, system: { ...system(), grants: ['удар'], sheets: { враг: { label: 'Противник' } }, effects: { удар: { label: 'Удар', activation: 'manual', params: [], steps: [] } } } as System }));
    render(<Outline />);
    expect(screen.queryByText('Удалить тип')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Противник' }));
    expect(useWorld.getState().activeSheetKind).toBe('враг');
    expect(screen.getByText('Удалить тип')).toBeTruthy();
    expect(screen.getAllByDisplayValue('Противник').length).toBeGreaterThan(0);
    expect(document.querySelector('[data-field="Что даёт всем листам"]')).toBeNull();
  });

  it('«+ блок» заводит пустой блок, выбирает его и открывает', () => {
    render(<Outline />);
    fireEvent.click(screen.getByText('+ блок'));
    expect(blocksNow().map(b => b.key)).toContain('novyy_blok');
    expect(blocksNow().find(b => b.key === 'novyy_blok')!.parts).toEqual([]);
    expect(useWorld.getState().activeBlock).toBe('novyy_blok');
    expect(opened).toHaveBeenCalledWith('novyy_blok');
  });

  it('«+ блок» кладёт блок на открытую страницу; на первой вкладке страницу в блок не пишет', () => {
    const paged = { ...system(), pages: [{ key: 'main', label: 'Главная' }, { key: 'gear', label: 'Снаряжение' }] } as System;
    useWorld.setState(state => ({ ...state, system: paged, activePage: 'gear' }));
    render(<Outline />);
    fireEvent.click(screen.getByText('+ блок'));
    expect(blocksNow().find(b => b.key === 'novyy_blok')!.page).toBe('gear');
    fireEvent.click(screen.getByText('+ блок'));
    expect(blocksNow().at(-1)!.page).toBe('gear');
    useWorld.setState(state => ({ ...state, activeBlock: null, activePage: 'main' }));
    fireEvent.click(screen.getByText('+ блок'));
    expect('page' in blocksNow().at(-1)!).toBe(false);
  });

  it('поле без блока показано внизу; щелчок открывает «… — в блок», выбор дописывает колонку в часть', () => {
    useWorld.setState(state => ({ ...state, system: { ...system(), blocks: [{ key: 'Пустой', parts: [] }, ...system().blocks!] } as System }));
    useWorld.setState(state => ({ ...state, system: { ...state.system, tables: { ...state.system.tables, лист: { ...state.system.tables!['лист']!, label: 'Характеристики' } } } as System }));
    render(<Outline />);
    expect(screen.getByText('Без блока')).toBeTruthy();
    expect(screen.getByText('не видны на листе, но считаются')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Ничьё' }));
    const dialog = screen.getByRole('dialog', { name: '«Ничьё» — в блок' });
    const rows = [...dialog.querySelectorAll('.outline-put__row')].map(el => el.textContent);
    expect(rows).toEqual(['Пустой', 'Здоровье', 'Богатство']);
    fireEvent.click(within(dialog).getByText('Здоровье'));
    expect(blocksNow().find(b => b.key === 'Здоровье')!.parts).toEqual([{ table: 'лист', columns: ['hp', 'loose'] }]);
    expect(screen.queryByRole('button', { name: 'Ничьё' })).toBeNull();
  });

  it('в окошке «в блок» ссылка «Свойства поля →» открывает поле', () => {
    render(<Outline />);
    fireEvent.click(screen.getByRole('button', { name: 'Ничьё' }));
    fireEvent.click(screen.getByText('Свойства поля →'));
    expect(useWorld.getState().activeFieldTag).toBe('loose');
    expect(screen.queryByRole('dialog', { name: '«Ничьё» — в блок' })).toBeNull();
  });

  it('брошенная таблица листа без колонок видна в «Без блока» и открывает свой редактор', () => {
    useWorld.setState(state => ({ ...state, system: { ...system(), tables: { ...system().tables, ресурсы: { label: 'Ресурсы', owner: 'sheet', columns: [], rows: [] } } } as unknown as System }));
    render(<Outline />);
    const row = screen.getByRole('button', { name: 'Ресурсы' }).closest('.outline__row')!;
    expect(row.textContent).toContain('таблица · 0 строк');
    fireEvent.click(screen.getByRole('button', { name: 'Ресурсы' }));
    expect(useWorld.getState().activeSheetTable).toBe('ресурсы');
  });

  it('пустой блок листа виден, а группа эффектов без полей — нет', () => {
    useWorld.setState(state => ({
      ...state,
      system: {
        ...state.system,
        groups: { Механика: {}, Черты: { parent: 'Механика' } },
        blocks: [{ key: 'Здоровье', parts: [{ table: 'лист' }] }, { key: 'Новый блок', parts: [] }],
        tables: { лист: { shape: 'single', columns: [{ key: 'хиты', label: 'Хиты', kind: 'number' }] } },
        effects: { крепкий: { label: 'Крепкий', group: 'Черты', activation: 'passive' } },
      },
    }));
    render(<Outline />);
    const text = document.body.textContent ?? '';
    expect(text).toContain('Здоровье');
    expect(text).toContain('Новый блок');
    expect(text).not.toContain('Механика');
    expect(text).not.toContain('Черты');
  });
});

describe('блоки листа перетаскиваются, как слои', () => {
  afterEach(() => { cleanup(); });

  it('схватил «Магию» и бросил над «Здоровьем» — на листе она выше', () => {
    useWorld.setState(state => ({ ...state, system: { ...emptySystem(), blocks: [
      { key: 'Здоровье', parts: [] }, { key: 'Навыки', parts: [] }, { key: 'Магия', parts: [] },
    ] } as unknown as System, activeBlock: null, activeSheetKind: null }));
    render(<Outline />);
    const row = (name: string) => [...document.querySelectorAll('.outline__row')].find(el => el.textContent?.includes(name))! as HTMLElement;
    const dataTransfer = { setData: () => {}, effectAllowed: '' };
    fireEvent.dragStart(row('Магия'), { dataTransfer });
    fireEvent.dragOver(row('Здоровье'), { dataTransfer, clientY: -10 });
    fireEvent.drop(row('Здоровье'), { dataTransfer });
    expect(useWorld.getState().system.blocks!.map(b => b.key)).toEqual(['Магия', 'Здоровье', 'Навыки']);
  });

  it('бросок блока в группу другой страницы переносит его на страницу', () => {
    const paged = {
      ...emptySystem(),
      pages: [{ key: 'main', label: 'Главная' }, { key: 'gear', label: 'Снаряжение' }],
      blocks: [{ key: 'Здоровье', parts: [] }, { key: 'Сумка', parts: [], page: 'gear' }, { key: 'Магия', parts: [] }],
    } as unknown as System;
    useWorld.setState(state => ({ ...state, system: paged, activeBlock: null, activeSheetKind: null }));
    render(<Outline />);
    const row = (name: string) => [...document.querySelectorAll('.outline__row')].find(el => el.textContent?.includes(name))! as HTMLElement;
    const head = [...document.querySelectorAll('.outline__head')].find(el => el.textContent?.includes('Снаряжение'))! as HTMLElement;
    const dataTransfer = { setData: () => {}, getData: () => 'Здоровье', effectAllowed: '' };
    fireEvent.dragStart(row('Здоровье'), { dataTransfer });
    fireEvent.dragOver(head, { dataTransfer });
    fireEvent.drop(head, { dataTransfer });
    const now = useWorld.getState().system;
    expect(now.blocks!.find(b => b.key === 'Здоровье')!.page).toBe('gear');
    expect(now.blocks!.at(-1)!.key).toBe('Здоровье');
  });

  it('moveInOutline: на страницу — блок уходит в конец и получает страницу; на первую вкладку — страница снимается', () => {
    const draft = {
      ...emptySystem(),
      pages: [{ key: 'main', label: 'Главная' }, { key: 'gear', label: 'Снаряжение' }],
      blocks: [{ key: 'A', parts: [] }, { key: 'B', parts: [], page: 'gear' }],
    } as unknown as System;
    moveInOutline(draft, 'A', 'page:gear', true);
    expect(draft.blocks!.map(b => b.key)).toEqual(['B', 'A']);
    expect(draft.blocks!.find(b => b.key === 'A')!.page).toBe('gear');
    moveInOutline(draft, 'A', 'page:main', true);
    expect('page' in draft.blocks!.find(b => b.key === 'A')!).toBe(false);
    moveInOutline(draft, 'B', 'page:нет', true);
    expect(draft.blocks!.find(b => b.key === 'B')!.page).toBe('gear');
  });
});

describe('окно блока: части и свойства', () => {
  beforeEach(() => {
    useWorld.setState(state => ({ ...state, system: system(), activeFieldTag: null, activeBlock: null, activeColumn: null, activePage: null, activeSheetKind: null }));
  });
  afterEach(() => { cleanup(); });

  it('часть убирает «Убрать поля этой таблицы», сама таблица остаётся', () => {
    useWorld.setState(state => ({ ...state, system: { ...system(), blocks: [
      { key: 'Здоровье', parts: [{ table: 'лист', columns: ['hp'] }, { table: 'навыки' }] },
      { key: 'Богатство', parts: [{ table: 'лист', columns: ['gold'] }] },
    ] } }));
    render(<Panel name="Здоровье" />);
    const drop = screen.getAllByText('×');
    expect(drop).toHaveLength(2);
    fireEvent.click(drop[1]!);
    fireEvent.click(screen.getByText('точно убрать'));
    expect(blocksNow().find(b => b.key === 'Здоровье')!.parts).toEqual([{ table: 'лист', columns: ['hp'] }]);
    expect(useWorld.getState().system.tables?.навыки).toBeDefined();
  });

  it('часть «таблица навыки, группировать по характеристике»', () => {
    useWorld.setState(state => ({ ...state, system: { ...system(), blocks: [{ key: 'novyy_blok', parts: [] }] } }));
    render(<Panel name="novyy_blok" />);
    addFromTable('Навыки');
    fireEvent.click(screen.getByText('Изменить'));
    pickCombo(screen.getByLabelText('группировать по'), 'ability');
    const block = blocksNow().find(b => b.key === 'novyy_blok')!;
    expect(block.parts[0]!.table).toBe('навыки');
    expect(block.parts[0]!.by).toBe('ability');
    const field = fieldsOf(useWorld.getState().system).find(f => f.cell?.column === 'bonus')!;
    expect(field.group).toBe('novyy_blok');
    expect(field.section).toBe('мудрость');
  });

  it('справочник в блок — только после согласия: станет своим у каждого листа', () => {
    const id = 'классы';
    useWorld.getState().editSystem(draft => {
      (draft.tables ??= {})[id] = { label: 'Классы', key: 'word', rows: [{ value: 'воин' }, { value: 'маг' }] } as never;
      draft.blocks = [...(draft.blocks ?? []), { key: 'novyy_blok', parts: [] }];
    });
    render(<Panel name="novyy_blok" />);
    addFromTable('Классы');
    expect(useWorld.getState().system.tables![id]!.owner).toBeUndefined();
    expect(blocksNow().find(b => b.key === 'novyy_blok')!.parts).toEqual([]);
    fireEvent.click(screen.getByText('Нет'));
    expect(screen.queryByText('Да, своими у каждого листа')).toBeNull();
    addFromTable('Классы');
    fireEvent.click(screen.getByText('Да, своими у каждого листа'));
    expect(useWorld.getState().system.tables![id]!.owner).toBe('sheet');
    expect(blocksNow().find(b => b.key === 'novyy_blok')!.parts.map(p => p.table)).toEqual([id]);
  });

  it('переименование блока меняет только подпись: ключ, типы листов и вложенные блоки прежние', () => {
    useWorld.setState(state => ({
      ...state,
      system: {
        ...state.system,
        blocks: [...state.system.blocks!, { key: 'Запас', parent: 'Богатство', parts: [] }],
        sheets: { hero: { label: 'Герой', blocks: ['Богатство', 'Запас'] } },
      },
      activeBlock: 'Богатство',
    }));
    render(<Panel name="Богатство" />);
    const name = screen.getByPlaceholderText('как зовётся блок');
    fireEvent.change(name, { target: { value: 'Казна' } });
    fireEvent.blur(name);
    const system = useWorld.getState().system;
    expect(system.blocks!.map(b => b.key)).toEqual(['Здоровье', 'Богатство', 'Запас']);
    expect(system.blocks!.map(b => b.label)).toEqual([undefined, 'Казна', undefined]);
    expect(system.blocks![2]!.parent).toBe('Богатство');
    expect(system.sheets!.hero!.blocks).toEqual(['Богатство', 'Запас']);
    expect(useWorld.getState().activeBlock).toBe('Богатство');
  });
});

describe('«Даёт всем листам» в оглавлении', () => {
  afterEach(() => { cleanup(); });

  const give = () => {
    useWorld.setState(state => ({ ...state, system: { ...system(), effects: { удар: { label: 'Удар', activation: 'manual', params: [], steps: [] } } } as System, activeFieldTag: null, activeBlock: null, activeColumn: null, activeSheetKind: null }));
    render(<Outline />);
    fireEvent.click(document.querySelector<HTMLElement>('[data-guide="grants"]')!);
  };

  it('пишет system.grants и снимает ключ, когда список пуст', () => {
    give();
    expect(screen.getByText('Действует на любой лист, какого бы типа он ни был, и на лист без типа')).toBeTruthy();
    const box = document.querySelector<HTMLElement>('[data-field="Что даёт всем листам"]')!;
    pickCombo(box.querySelector<HTMLElement>('[role="combobox"]')!, 'удар');
    expect(useWorld.getState().system.grants).toEqual(['удар']);
    pickCombo(box.querySelector<HTMLElement>('[role="combobox"]')!, 'удар');
    expect('grants' in useWorld.getState().system).toBe(false);
  });

  it('счётчик в оглавлении считает выданное', () => {
    useWorld.setState(state => ({ ...state, system: { ...system(), grants: ['удар'], effects: { удар: { label: 'Удар', activation: 'manual', params: [], steps: [] } } } as System, activeSheetKind: null }));
    render(<Outline />);
    expect(screen.getByText('1 правило')).toBeTruthy();
  });

  it('«+ новое правило» заводит висящий эффект, выдаёт всем листам и открывает на вкладке «Эффекты»', () => {
    useWorld.setState(state => ({ ...state, system: { ...system(), effects: {} } as System, activeTab: 'sheet' as never, activeEffectId: null, activeSheetKind: null }));
    render(<Outline />);
    fireEvent.click(document.querySelector<HTMLElement>('[data-guide="grants"]')!);
    const box = document.querySelector<HTMLElement>('[data-field="Что даёт всем листам"]')!;
    expect(within(box).getByText('Выдавать пока нечего.')).toBeTruthy();
    fireEvent.click(within(box).getByText('+ новое правило'));
    const now = useWorld.getState();
    const [key, effect] = Object.entries(now.system.effects)[0]!;
    expect(effect.activation).toBe('passive');
    expect(now.system.grants).toEqual([key]);
    expect(now.activeTab).toBe('effects');
    expect(now.activeEffectId).toBe(key);
  });

  it('доступна в системе без типов листов: Киберпанк и Blades', () => {
    for (const name of ['Киберпанк RED', 'Blades in the Dark']) {
      const world = SAMPLE_WORLDS.find(one => one.system.name === name);
      expect(world, name).toBeTruthy();
      expect(Object.keys(world!.system.sheets ?? {})).toEqual([]);
      useWorld.setState(state => ({ ...state, system: world!.system, activeSheetKind: null }));
      const view = render(<Outline />);
      fireEvent.click(document.querySelector<HTMLElement>('[data-guide="grants"]')!);
      expect(screen.getByText('Что даёт всем листам'), name).toBeTruthy();
      view.unmount();
    }
  });
});


describe('поля без блока перетаскиваются', () => {
  const dataTransfer = { setData: () => {}, getData: () => '', effectAllowed: '', dropEffect: '' };
  const laid = (): System => ({
    ...system(),
    blocks: [
      { key: 'Здоровье', parts: [{ table: 'лист', columns: ['hp', 'gold'] }] },
      { key: 'Пусто', parts: [] },
    ],
  } as System);
  const row = (name: string) => [...document.querySelectorAll('.outline__row')].find(el => el.textContent?.includes(name))! as HTMLElement;

  beforeEach(() => {
    useWorld.setState(state => ({ ...state, system: laid(), activeFieldTag: null, activeBlock: null, activeColumn: null, activePage: null, activeSheetTable: null, activeSheetKind: null }));
  });
  afterEach(() => { cleanup(); });

  it('бросок строки на блок оглавления — поле в конце блока, одна правка, «Отменить» возвращает как было', () => {
    render(<Outline />);
    const before = useWorld.getState().system;
    fireEvent.dragStart(row('Ничьё'), { dataTransfer });
    fireEvent.dragOver(row('Пусто'), { dataTransfer });
    expect(document.querySelector('.outline__row--into')?.textContent).toContain('Пусто');
    expect(document.querySelector('.drag-hint')?.textContent).toBe('в «Пусто», в конец');
    fireEvent.drop(row('Пусто'), { dataTransfer });
    expect(blocksNow().find(b => b.key === 'Пусто')!.parts).toEqual([{ table: 'лист', columns: ['loose'] }]);
    expect(screen.queryByRole('button', { name: 'Ничьё' })).toBeNull();
    expect(undoEdit()).toBe(true);
    expect(useWorld.getState().system).toEqual(before);
  });

  it('putFieldIn: «после» целевого поля, чужая таблица — в конец, removeFieldFrom без columns записывает остальные, пустая часть уходит', () => {
    const draft = laid();
    putFieldIn(draft, 'Здоровье', 'лист', 'loose', 'hp', true);
    expect(draft.blocks![0]!.parts[0]!.columns).toEqual(['hp', 'loose', 'gold']);
    const whole = { ...laid(), blocks: [{ key: 'Все', parts: [{ table: 'лист' }] }] } as System;
    removeFieldFrom(whole, 'Все', 'лист', 'hp');
    expect(whole.blocks![0]!.parts).toEqual([{ table: 'лист', columns: ['gold', 'loose'] }]);
    const one = laid();
    removeFieldFrom(one, 'Здоровье', 'лист', 'hp');
    removeFieldFrom(one, 'Здоровье', 'лист', 'gold');
    expect(one.blocks![0]!.parts).toEqual([]);
  });

  it('бросок на поле листа ставит после него, подпись говорит куда; поле листа можно бросить в «Без блока»', () => {
    render(<><Outline /><SheetSample system={useWorld.getState().system} author={{ block: null }} onPick={() => {}} /></>);
    const pick = (label: string) => screen.getAllByText(label).map(el => el.closest('.sheet-pick')).find(Boolean) as HTMLElement;
    fireEvent.dragStart(row('Ничьё'), { dataTransfer });
    fireEvent.dragOver(pick('Золото'), { dataTransfer });
    expect(pick('Золото').className).toContain('drag--before');
    expect(document.querySelector('.drag-hint')?.textContent).toBe('в «Здоровье», перед «Золото»');
    fireEvent.drop(pick('Золото'), { dataTransfer });
    expect(blocksNow()[0]!.parts).toEqual([{ table: 'лист', columns: ['hp', 'loose', 'gold'] }]);
    expect(screen.queryByRole('button', { name: 'Ничьё' })).toBeNull();

    const before = useWorld.getState().system;
    fireEvent.dragStart(pick('Золото'), { dataTransfer });
    const head = [...document.querySelectorAll('.outline__head')].find(el => el.textContent?.includes('Без блока'))!;
    fireEvent.dragOver(head, { dataTransfer });
    expect(document.querySelector('.drag-hint')?.textContent).toBe('убрать с листа');
    fireEvent.drop(head, { dataTransfer });
    expect(blocksNow()[0]!.parts).toEqual([{ table: 'лист', columns: ['hp', 'loose'] }]);
    expect(useWorld.getState().system.tables!['лист']!.columns!.map(c => c.key)).toEqual(['hp', 'gold', 'loose']);
    expect(screen.getByRole('button', { name: 'Золото' })).toBeTruthy();
    expect(undoEdit()).toBe(true);
    expect(useWorld.getState().system).toEqual(before);
  });

  it('подпись у курсора: в блок с той же таблицей строк поле встаёт колонкой таблицы', () => {
    const now = { ...system(), blocks: [{ key: 'Умения', parts: [{ table: 'навыки' }] }, ...system().blocks!] } as System;
    expect(hintOf(now, 'Умения', undefined, true, 'навыки')).toBe('в «Умения» — колонкой таблицы');
    expect(hintOf(now, 'Здоровье', undefined, true, 'лист')).toBe('в «Здоровье», в конец');
    expect(hintOf(now, 'Умения', undefined, true, 'лист')).toBe('в «Умения», в конец');
  });

  it('похожий блок для окна «в блок»: общее слово в названии, у таблицы строк — поле той же таблицы', () => {
    const now = {
      ...system(),
      tables: { ...system().tables, лист: { shape: 'single', columns: [
        { key: 'hp', label: 'Хиты', kind: 'number' },
        { key: 'gold', label: 'Крит на костях от', kind: 'number' },
        { key: 'loose', label: 'Крит при попадании вплотную', kind: 'number' },
      ] }, навыки: { ...system().tables!['навыки']!, rows: [{ value: 'воля', label: 'Воля' }] } },
      blocks: [...system().blocks!, { key: 'Умения', parts: [{ table: 'навыки', columns: ['ability'] }] }],
    } as System;
    const fields = fieldsOf(now);
    const crit = { table: 'лист', column: 'loose', label: 'Крит при попадании вплотную', single: true };
    expect(nearField(now, fields, crit, 'Богатство')).toBe('Крит на костях от');
    expect(nearField(now, fields, crit, 'Здоровье')).toBeUndefined();
    expect(nearField(now, fields, { table: 'навыки', column: 'bonus', label: 'Бонус', single: false }, 'Умения')).toBe('Характеристика');
  });
});
