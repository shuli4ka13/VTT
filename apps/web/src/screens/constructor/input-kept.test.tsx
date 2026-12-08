// @vitest-environment jsdom
import { StrictMode } from 'react';
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { render, cleanup, act, fireEvent } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { useWorld, emptySystem } from '../../store/world.ts';
import { useOpened } from '../../store/opened.ts';
import { ConstructorScreen } from './constructor.tsx';
import { findAnchor } from '../../guide/anchor.ts';
import { fieldsOf } from '@vtt/engine';
import type { Table } from '@vtt/schema';

const TAKES_FOCUS = 'button, input, textarea, select, summary, [tabindex]';

const mount = () => render(<StrictMode><MemoryRouter><ConstructorScreen /></MemoryRouter></StrictMode>);

const click = (el: HTMLElement) => {
  act(() => {
    fireEvent.mouseDown(el);
    const taker = el.closest<HTMLElement>(TAKES_FOCUS);
    if (taker) taker.focus(); else (document.activeElement as HTMLElement | null)?.blur();
  });
  if (!el.isConnected) return;
  act(() => { fireEvent.mouseUp(el); fireEvent.click(el); });
};

const press = (text: string, within?: string) => {
  const el = findAnchor({ text, ...(within ? { in: within } : {}) });
  expect(el, `нет «${text}»`).not.toBeNull();
  click(el!);
};

const focused = (): HTMLElement => document.activeElement as HTMLElement;

const type = (text: string) => {
  for (const char of text) {
    const el = focused();
    if (el instanceof HTMLInputElement) {
      const from = el.selectionStart ?? el.value.length;
      const to = el.selectionEnd ?? el.value.length;
      act(() => { fireEvent.change(el, { target: { value: el.value.slice(0, from) + char + el.value.slice(to) } }); });
    } else if (char === ' ' && el instanceof HTMLButtonElement) {
      act(() => { fireEvent.click(el); });
    }
  }
};

const enter = () => {
  const el = focused();
  act(() => { fireEvent.keyDown(el, { key: 'Enter' }); });
  if (el instanceof HTMLButtonElement && focused() === el) act(() => { fireEvent.click(el); });
};

const expectTyping = (placeholder: string) => {
  const el = focused() as HTMLInputElement;
  const seen = el.tagName === 'INPUT' ? `поле «${el.getAttribute('placeholder') ?? ''}»` : `${el.tagName} «${(el.textContent ?? '').trim().slice(0, 24)}»`;
  expect(seen, 'куда пойдёт набор с клавиатуры').toBe(`поле «${placeholder}»`);
  expect([el.selectionStart, el.selectionEnd], 'прежнее имя выделено целиком').toEqual([0, el.value.length]);
};

const inputs = (placeholder: string) => [...document.querySelectorAll<HTMLInputElement>(`input[placeholder="${placeholder}"]`)];
const system = () => useWorld.getState().system;
const labels = () => fieldsOf(system()).map(field => field.label);
const tables = (): Table[] => Object.values(system().tables ?? {}).filter(table => table.shape !== 'single');
const rowsOf = (table: Table | undefined) => (table?.rows ?? []).map(row => row.label ?? row.value);
const SETTINGS = 'Настройка на листе';
const addIn = (item: string, within: string = SETTINGS) => {
  press('+ в блок', within);
  press(item);
};
const openBlock = (name: string) => {
  press(name, 'Блоки');
  const more = document.querySelector<HTMLElement>('button[aria-label="Все настройки"]');
  if (more) click(more);
  expect(findAnchor({ text: '+ в блок', in: SETTINGS }), `окно блока «${name}» открыто`).not.toBeNull();
};

const start = (tab: 'sheet' | 'dictionaries' = 'sheet') => {
  useWorld.setState({ activeTab: tab });
  mount();
  if (tab === 'sheet') press('Блоки');
};

const block = (name: string) => {
  press('+ блок', 'Блоки');
  expectTyping('как зовётся блок');
  type(name);
  enter();
};

describe('ввод не пропадает: редактор живёт у сущности, а не у её ключа и не у места на экране', () => {
  beforeEach(() => {
    localStorage.clear();
    useOpened.setState({ opened: {} });
    useWorld.getState().replaceWorld({ system: emptySystem(), compendium: { records: [] }, sheets: [] });
  });
  afterEach(cleanup);

  it('«+ в блок» → «Новое поле» при открытом поле: набор идёт в название нового поля, пробел не заводит ещё одно', () => {
    start();
    block('Бой');
    addIn('Новое поле');
    expectTyping('как зовётся поле');
    type('Хиты');
    enter();
    expect(labels()).toEqual(['Хиты']);

    openBlock('Бой');
    addIn('Новое поле');
    expectTyping('как зовётся поле');
    type('Класс брони');
    enter();
    expect(labels()).toEqual(['Хиты', 'Класс брони']);

    openBlock('Бой');
    addIn('Новое поле');
    type('Скорость');
    press('Завести', SETTINGS);
    expect(labels()).toEqual(['Хиты', 'Класс брони', 'Скорость']);
    press('Бой', 'Блоки');
    addIn('Новое поле', 'блок «Бой»');
    expectTyping('как зовётся поле');
    expect(labels()).toEqual(['Хиты', 'Класс брони', 'Скорость']);
  });

  it('название таблицы переименовано в открытом редакторе щелчком в её первую строку: набранное «Сила» остаётся после Enter', () => {
    start();
    block('Характеристики');
    addIn('Новая таблица');
    expectTyping('как зовётся таблица');
    type('Характеристики');
    enter();
    expect(tables()[0]!.label).toBe('Характеристики');
    click(inputs('как зовётся таблица')[0]!);
    type('Статы');
    click(inputs('как зовётся строка')[0]!);
    expect(tables()[0]!.label).toBe('Статы');
    expect(focused().getAttribute('placeholder'), 'щелчок в строку не потерян').toBe('как зовётся строка');
    type('Сила');
    enter();
    expect(rowsOf(tables()[0])).toEqual(['Сила']);
    expect(inputs('как зовётся строка').map(el => el.value)).toEqual(['Сила']);
  });

  it('название таблицы переименовано нажатием «+ строка»: строка добавлена, набор идёт в неё', () => {
    start();
    block('Характеристики');
    addIn('Новая таблица');
    type('Характеристики');
    enter();
    click(inputs('как зовётся таблица')[0]!);
    type('Статы');
    press('+ строка');
    expect(tables()[0]!.label).toBe('Статы');
    expect(tables()[0]!.rows).toHaveLength(2);
    expect(focused(), 'набор идёт в новую строку').toBe(inputs('как зовётся строка')[1]);
    type('Ловкость');
    enter();
    expect(rowsOf(tables()[0])).toEqual(['', 'Ловкость']);
  });

  it('Enter сохраняет название таблицы и строк; после «+ строка» набор идёт в новую строку', () => {
    start();
    block('Характеристики');
    addIn('Новая таблица');
    type('Характеристики');
    enter();
    expect(tables()[0]!.label).toBe('Характеристики');
    click(inputs('как зовётся строка')[0]!);
    type('Сила');
    enter();
    expect(rowsOf(tables()[0])).toEqual(['Сила']);
    press('+ строка');
    expect(focused()).toBe(inputs('как зовётся строка')[1]);
    type('Ловкость');
    enter();
    expect(rowsOf(tables()[0])).toEqual(['Сила', 'Ловкость']);
    expect(inputs('как зовётся строка').map(el => el.value)).toEqual(['Сила', 'Ловкость']);
  });

  it('переименование по Enter не пересоздаёт редактор таблицы: поле строки остаётся тем же', () => {
    start();
    block('Характеристики');
    addIn('Новая таблица');
    type('Характеристики');
    enter();
    const row = inputs('как зовётся строка')[0]!;
    click(inputs('как зовётся таблица')[0]!);
    type('Статы');
    enter();
    expect(tables()[0]!.label).toBe('Статы');
    expect(row.isConnected, 'поле строки то же, что до переименования').toBe(true);
    click(row);
    type('Сила');
    enter();
    expect(rowsOf(tables()[0])).toEqual(['Сила']);
  });

  it('название блока подтверждено нажатием «+ в блок» в нём: блок назван, набор идёт в название черновика поля', () => {
    start();
    press('+ блок', 'Блоки');
    type('Бой');
    addIn('Новое поле');
    expect((system().blocks ?? []).map(one => one.label)).toEqual(['Бой']);
    expect(labels(), 'черновик поля в систему не попал').toEqual([]);
    expectTyping('как зовётся поле');
    type('Хиты');
    enter();
    expect(labels()).toEqual(['Хиты']);
  });

  it('название блока подтверждено щелчком по кнопке того же редактора — щелчок срабатывает', () => {
    start();
    press('+ блок', 'Блоки');
    type('Бой');
    click([...focused().closest('.card')!.querySelectorAll<HTMLElement>('button')].find(one => one.textContent === 'Готово')!);
    expect((system().blocks ?? []).map(one => one.label)).toEqual(['Бой']);
    expect(inputs('как зовётся блок'), 'панель блока закрыта своей кнопкой').toHaveLength(0);
  });

  it('название поля подтверждено щелчком по кнопке того же редактора — щелчок срабатывает', () => {
    start();
    block('Бой');
    addIn('Новое поле');
    type('Хиты');
    press('Завести', SETTINGS);
    expect(labels()).toEqual(['Хиты']);
    click(inputs('как зовётся поле')[0]!);
    type('Здоровье');
    press('Готово', SETTINGS);
    expect(labels()).toEqual(['Здоровье']);
    expect(inputs('как зовётся поле'), 'панель поля закрыта своей кнопкой').toHaveLength(0);
  });

  it('название колонки таблицы подтверждено щелчком по кнопке того же редактора — щелчок срабатывает', () => {
    start();
    block('Бой');
    addIn('Новая таблица');
    type('Умения');
    enter();
    click(findAnchor({ guide: 'add-column' })!.querySelector('button')!);
    expectTyping('как зовётся колонка');
    type('Модификатор');
    click(focused().closest('.dock')!.querySelector<HTMLElement>('.dock__x')!);
    expect((tables()[0]!.columns ?? []).map(column => column.label)).toContain('Модификатор');
    expect(inputs('как зовётся колонка'), 'панель колонки закрыта своей кнопкой').toHaveLength(0);
  });

  it('взведённое «Удалить» не переходит на другое поле', () => {
    start();
    block('Бой');
    addIn('Новое поле');
    type('Хиты');
    enter();
    openBlock('Бой');
    addIn('Новое поле');
    type('Броня');
    enter();
    expect(labels()).toEqual(['Хиты', 'Броня']);
    press('Хиты', 'Бой');
    press('Свойства поля →');
    press('Удалить', SETTINGS);
    expect(findAnchor({ text: 'точно убрать' }), 'удаление «Хитов» взведено').not.toBeNull();
    press('Броня', 'Бой');
    press('Свойства поля →');
    expect(inputs('как зовётся поле').map(el => el.value)).toEqual(['Броня']);
    expect(findAnchor({ text: 'точно убрать' }), 'у «Брони» удаление не взведено').toBeNull();
    expect(labels()).toEqual(['Хиты', 'Броня']);
  });

  it('вторая подряд новая сущность того же вида: набор идёт в её название — блок, таблица, тип листа, страница', () => {
    start();
    press('+ блок', 'Блоки');
    expectTyping('как зовётся блок');
    press('+ блок', 'Блоки');
    expectTyping('как зовётся блок');
    expect(focused()).toHaveProperty('value', 'Новый блок 2');

    addIn('Новая таблица');
    expectTyping('как зовётся таблица');
    type('Первая');
    enter();
    expect(tables()).toHaveLength(1);
    openBlock('Новый блок 2');
    addIn('Новая таблица');
    expectTyping('как зовётся таблица');
    type('Вторая');
    enter();
    expect(tables()).toHaveLength(2);

    press('+ тип', 'Блоки');
    expectTyping('как зовётся тип листа');
    press('+ тип', 'Блоки');
    expectTyping('как зовётся тип листа');
    expect(Object.keys(system().sheets ?? {})).toHaveLength(2);

    press('+ Страница');
    expectTyping('как зовётся страница');
    press('+ Страница');
    expectTyping('как зовётся страница');
    expect(focused()).toHaveProperty('value', 'Страница 2');
  });

  it('«Правила» → «Таблицы»: название подтверждено щелчком в строку — и у таблицы, которая от названия переезжает в списке', () => {
    start('dictionaries');
    press('+ таблица');
    expectTyping('как зовётся таблица');
    type('Характеристики');
    click(inputs('как зовётся строка')[0]!);
    expect(focused().getAttribute('placeholder'), 'щелчок в строку не потерян').toBe('как зовётся строка');
    type('Сила');
    enter();
    expect(rowsOf(tables()[0])).toEqual(['Сила']);

    press('+ таблица');
    expectTyping('как зовётся таблица');
    expect(inputs('как зовётся таблица').map(el => el.value)).toEqual(['Характеристики', '']);
    type('Атаки');
    const row = focused().closest('details')!.querySelector<HTMLInputElement>('input[placeholder="как зовётся строка"]')!;
    click(row);
    expect(inputs('как зовётся таблица').map(el => el.value), 'таблица переехала по названию').toEqual(['Атаки', 'Характеристики']);
    expect(focused(), 'щелчок в строку переехавшей таблицы не потерян').toBe(row);
    type('Меч');
    enter();
    expect(tables().map(table => `${table.label}: ${rowsOf(table).join(', ')}`)).toEqual(['Характеристики: Сила', 'Атаки: Меч']);
  });
});
