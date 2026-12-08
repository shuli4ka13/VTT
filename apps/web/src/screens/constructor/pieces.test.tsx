// @vitest-environment jsdom
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { screen, fireEvent, cleanup, within } from '@testing-library/react';
import { renderOpen } from '../../testing/render-open.tsx';
import { pickCombo, comboOptions } from '../../testing/cards.ts';
import { useWorld, emptySystem } from '../../store/world.ts';
import { SheetTab } from './sheet-tab.tsx';
import { useDonorSide } from './donor-side.ts';
import { world as W } from '@vtt/schema';
import { PIECES } from '@vtt/engine/samples';
import { lintSystem, errorsOf, fieldsOf, blockLabel } from '@vtt/engine';

const openPieces = () => {
  fireEvent.click(screen.getByRole('button', { name: /^\+ блок/ }));
  fireEvent.click(screen.getByRole('button', { name: /^Из образцов/ }));
};
const allSettings = () => {
  const more = screen.queryByRole('button', { name: 'Свойства поля →' }) ?? screen.queryByRole('button', { name: 'Все настройки' });
  if (more) fireEvent.click(more);
};

describe('куски на пустом листе', () => {
  beforeEach(() => {
    useWorld.setState(state => ({ ...state, system: emptySystem(), activeFieldTag: null, activeGroupName: null }));
  });
  afterEach(() => { cleanup(); useDonorSide.getState().setOpen(false); });

  it('пустой лист предлагает все куски систем', () => {
    renderOpen(<SheetTab />);
    openPieces();
    const donors = screen.getAllByRole('combobox').find(node => comboOptions(node).some(option => option.value === PIECES[0]!.donor))!;
    for (const id of new Set(PIECES.map(piece => piece.donor))) {
      pickCombo(donors, id);
      const titles = [...document.querySelectorAll('.card--pick .card__title')].map(node => node.textContent ?? '');
      for (const piece of PIECES.filter(one => one.donor === id)) expect(titles, piece.label).toContain(piece.label);
    }
  });

  it('после вставки видно, что пришло, и вставку можно отменить', () => {
    renderOpen(<SheetTab />);
    openPieces();
    fireEvent.click(screen.getAllByText('Характеристики к20')[0]!);
    expect(screen.getByText('что пришло')).toBeTruthy();
    expect(screen.getAllByText('Сила').length).toBeGreaterThan(0);

    fireEvent.click(screen.getByText('отменить'));
    expect(fieldsOf(useWorld.getState().system)).toEqual([]);
    expect(screen.queryByText('что пришло')).toBeNull();
  });

  it('клик по куску кладёт его со всем, от чего он зависит, и система остаётся без ошибок', () => {
    renderOpen(<SheetTab />);
    openPieces();
    fireEvent.click(screen.getAllByText('Характеристики к20')[0]!);

    const system = useWorld.getState().system;
    expect(fieldsOf(system).some(f => blockLabel(system, f.group ?? '') === 'Характеристики')).toBe(true);
    expect(W.system.safeParse(system).success).toBe(true);
    expect(errorsOf(lintSystem(system)).map(p => p.text)).toEqual([]);
  });

  it('образец показывает посчитанное, а не формулы', () => {
    renderOpen(<SheetTab />);
    openPieces();
    const head = [...document.querySelectorAll('.sheet-lift')].find(node => node.textContent === 'Защита')!;
    const dataTransfer = { setData: () => {}, getData: () => '', effectAllowed: '', dropEffect: '' };
    fireEvent.dragStart(head, { dataTransfer });
    fireEvent.drop(screen.getByRole('button', { name: /^\+ блок/ }), { dataTransfer });
    expect(fieldsOf(useWorld.getState().system).some(f => f.value.kind === 'formula')).toBe(true);
    expect(screen.getAllByText('Класс брони').length).toBeGreaterThan(0);
    expect(document.body.textContent).not.toContain('@');
  });
});

describe('вид поля на листе выбирается в конструкторе', () => {
  beforeEach(() => {
    useWorld.setState(state => ({
      ...state,
      system: {
        ...emptySystem(),
        tables: { лист: { shape: 'single', columns: [{ key: 'хиты', label: 'Хиты', kind: 'number', default: 10 }] } },
        blocks: [{ key: 'Здоровье', parts: [{ table: 'лист' }] }],
      },
      activeFieldTag: 'хиты',
      activeGroupName: null,
    }));
  });

  const pop = () => document.querySelector<HTMLElement>('.view-pop')!;
  const gallery = (name = 'Вид') => screen.getByRole('radiogroup', { name });
  const tile = (name: string) => within(pop()).getByRole('radio', { name });
  const part = () => useWorld.getState().system.blocks![0]!.parts[0]!;

  it('плитка «Крупно» ложится в блок, а не в таблицу; «Как есть» убирает вид', () => {
    renderOpen(<SheetTab />);
    fireEvent.click(tile('Крупно'));
    expect(fieldsOf(useWorld.getState().system)[0]!.control).toEqual({ kind: 'big' });
    expect(part().views).toEqual({ хиты: { kind: 'big' } });
    expect('control' in useWorld.getState().system.tables!.лист!.columns![0]!).toBe(false);
    expect(tile('Крупно').getAttribute('aria-checked')).toBe('true');

    fireEvent.click(tile('Как есть'));
    expect(part().views).toBeUndefined();
  });

  it('«Точки» без верха: окно у поля и панель говорят, чего не хватает; «+ колонка для максимума» заводит колонку и ссылку', () => {
    renderOpen(<SheetTab />);
    expect(pop().textContent).toContain('«Точки»');
    expect(pop().textContent).toContain('когда у поля будет максимум');
    allSettings();
    expect(within(gallery()).getByRole('radio', { name: 'Точки' }).textContent).toContain('нужен максимум');
    fireEvent.click(within(gallery()).getByRole('radio', { name: 'Точки' }));
    expect(screen.getByText(/не хватает: максимум/)).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: '+ колонка для максимума' }));
    const columns = useWorld.getState().system.tables!.лист!.columns!;
    expect(columns.map(c => c.key)).toEqual(['hity_max', 'хиты']);
    expect(columns[1]!.max).toEqual({ expr: '@hity_max' });
    expect(screen.queryByText(/не хватает: максимум/)).toBeNull();
  });

  it('поле на образце листа открывается окном, а не встраивается в лист: короткое «Вид поля», по «Свойства поля →» — полное', () => {
    renderOpen(<SheetTab />);
    const outside = () => [...document.querySelectorAll('[role="radiogroup"]')].filter(el => !el.closest('[role="dialog"]'));
    expect(within(pop()).getByRole('radio', { name: 'Крупно' })).toBeTruthy();
    expect(pop().closest('[role="dialog"]')).toBeTruthy();
    expect(outside()).toEqual([]);
    fireEvent.click(screen.getByRole('button', { name: 'Свойства поля →' }));
    const full = screen.getByRole('radiogroup', { name: 'Вид' });
    expect(full.closest('[role="dialog"]')).toBeTruthy();
    expect(outside()).toEqual([]);
  });

  it('посчитанному полю предлагают только виды показа', () => {
    useWorld.setState(state => ({
      ...state,
      system: {
        ...emptySystem(),
        tables: { лист: { shape: 'single', columns: [{ key: 'мод', label: 'Мод', expr: { expr: '1' } }] } },
        blocks: [{ key: 'Здоровье', parts: [{ table: 'лист' }] }],
      },
      activeFieldTag: 'мод',
    }));
    renderOpen(<SheetTab />);
    expect(within(pop()).queryByRole('radio', { name: 'Минус и плюс' })).toBeNull();
    fireEvent.click(tile('Со знаком'));
    expect(part().views).toEqual({ мод: { kind: 'signed' } });
  });

  it('у одной строки в блоке свой вид, «Для всей колонки» снимает его', () => {
    useWorld.setState(state => ({
      ...state,
      system: {
        ...emptySystem(),
        tables: { навыки: { owner: 'sheet', key: 'word', columns: [{ key: 'ранг', label: 'Ранг', kind: 'number' }],
          rows: [{ value: 'атлетика', label: 'Атлетика' }, { value: 'скрытность', label: 'Скрытность' }] } },
        blocks: [{ key: 'Навыки', parts: [{ table: 'навыки', views: { ранг: { kind: 'stepper', step: 2 } } }] }],
      } as never,
      activeFieldTag: 'навыки.атлетика.ранг',
    }));
    renderOpen(<SheetTab />);
    allSettings();
    expect(screen.queryAllByRole('radiogroup').some(el => /^Вид «/.test(el.getAttribute('aria-label') ?? ''))).toBe(false);
    fireEvent.click(screen.getByText('Для этой строки'));
    expect(part().views).toEqual({ ранг: { kind: 'stepper', step: 2 }, 'атлетика.ранг': { kind: 'stepper', step: 2 } });
    const group = screen.getAllByRole('radiogroup').find(el => /^Вид «/.test(el.getAttribute('aria-label') ?? ''))!;
    fireEvent.click(within(group).getByRole('radio', { name: 'Точки' }));
    expect(part().views).toEqual({ ранг: { kind: 'stepper', step: 2 }, 'атлетика.ранг': { kind: 'pips' } });
    fireEvent.click(screen.getByText('Для всей колонки'));
    expect(part().views).toEqual({ ранг: { kind: 'stepper', step: 2 } });
  });

  it('вид колонки ложится в ту часть блока, через которую выбрана строка', () => {
    useWorld.setState(state => ({
      ...state,
      system: {
        ...emptySystem(),
        tables: { навыки: { owner: 'sheet', key: 'word', columns: [{ key: 'ранг', label: 'Ранг', kind: 'number' }],
          rows: [{ value: 'атлетика', label: 'Атлетика' }, { value: 'скрытность', label: 'Скрытность' }] } },
        blocks: [{ key: 'Навыки', parts: [{ table: 'навыки', rows: ['атлетика'] }, { table: 'навыки', rows: ['скрытность'] }] }],
      } as never,
      activeFieldTag: 'навыки.скрытность.ранг',
      activeIn: 'Навыки',
    }));
    renderOpen(<SheetTab />);
    fireEvent.click(tile('Крупно'));
    const parts = useWorld.getState().system.blocks![0]!.parts;
    expect(parts[0]!.views).toBeUndefined();
    expect(parts[1]!.views).toEqual({ ранг: { kind: 'big' } });
    expect(fieldsOf(useWorld.getState().system).find(f => f.tag === 'навыки.скрытность.ранг')!.control).toEqual({ kind: 'big' });
  });
});
