// @vitest-environment jsdom
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { SheetTab } from './sheet-tab.tsx';
import { useWorld } from '../../store/world.ts';
import { fieldsOf } from '@vtt/engine';

describe('колонка персонажа: человеческие теги', () => {
  beforeEach(() => {
    useWorld.setState(state => ({
      ...state,
      system: {
        ...state.system,
        tables: { лист: { shape: 'single', columns: [{ key: 'field', label: 'Новое поле', kind: 'number' }] } },
        effects: {},
      },
      compendium: { ...state.compendium, records: [] },
      sheets: [],
      activeFieldTag: 'field',
    }));
  });

  it('пока поле девственно, тег следует за названием', () => {
    render(<SheetTab />);
    const name = screen.getByPlaceholderText('как зовётся поле');
    fireEvent.change(name, { target: { value: 'Урон' } });
    fireEvent.blur(name);
    const field = fieldsOf(useWorld.getState().system)[0]!;
    expect(field.label).toBe('Урон');
    expect(field.tag).toBe('uron');
  });

  it('на тег с живой ссылкой название больше не влияет', () => {
    useWorld.setState(state => ({
      ...state,
      system: {
        ...state.system,
        tables: { лист: { shape: 'single', columns: [
          { key: 'урон', label: 'Урон', kind: 'number' },
          { key: 'field_2', label: 'Итог', expr: { expr: '#урон + 1' } },
        ] } },
      },
      activeFieldTag: 'урон',
    }));
    render(<SheetTab />);
    const name = screen.getByPlaceholderText('как зовётся поле');
    fireEvent.change(name, { target: { value: 'Повреждения' } });
    fireEvent.blur(name);
    const field = fieldsOf(useWorld.getState().system)[0]!;
    expect(field.label).toBe('Повреждения');
    expect(field.tag).toBe('урон');
  });
});

describe('пустой лист: у пустого состояния есть действие', () => {
  it('«+ блок» в пустом состоянии заводит блок', () => {
    useWorld.setState(state => ({
      ...state,
      system: { ...state.system, blocks: [], tables: {}, effects: {} },
      activeFieldTag: null, activeBlock: null,
    }));
    render(<SheetTab />);
    const fold = document.querySelector('.column--side.column--folded .column__fold');
    if (fold) fireEvent.click(fold);
    expect(screen.getByText(/Лист пока пуст/)).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: /^\+ блок/ }));
    fireEvent.click(screen.getByText('Пустой').closest('button')!);
    expect(useWorld.getState().system.blocks).toHaveLength(1);
    expect(useWorld.getState().activeBlock).toBe(useWorld.getState().system.blocks![0]!.key);
  });
});

describe('узкий экран: открытое поле остаётся на виду', () => {
  const scrolled: Element[] = [];
  beforeEach(() => {
    scrolled.length = 0;
    Object.defineProperty(window, 'matchMedia', {
      configurable: true,
      writable: true,
      value: (query: string) => ({ matches: true, media: query, addEventListener() {}, removeEventListener() {} }),
    });
    Object.defineProperty(Element.prototype, 'scrollIntoView', {
      configurable: true,
      writable: true,
      value: vi.fn(function (this: Element) { scrolled.push(this); }),
    });
  });
  afterEach(() => {
    Reflect.deleteProperty(window, 'matchMedia');
    Reflect.deleteProperty(Element.prototype, 'scrollIntoView');
  });

  it('выбранное поле листа прокручивается в видимую область', () => {
    useWorld.setState(state => ({
      ...state,
      system: {
        ...state.system,
        blocks: [{ key: 'Здоровье', parts: [{ table: 'лист' }] }],
        tables: { лист: { shape: 'single', columns: [{ key: 'хиты', label: 'Хиты', kind: 'number' }] } },
        effects: {},
      },
      activeFieldTag: 'хиты',
    }));
    render(<SheetTab />);
    const on = document.querySelector('.sheet-pick--on');
    expect(on).not.toBeNull();
    expect(scrolled).toContain(on);
  });
});

describe('выбранный блок: панель над листом у любого блока', () => {
  it('блок-список без полей открывает ту же панель, что блок с полями, а не окно', () => {
    useWorld.setState(state => ({
      ...state,
      system: { ...state.system, blocks: [{ key: 'Висит', list: 'hanging', parts: [] }], tables: {}, effects: {} },
      activeFieldTag: null, activeBlock: 'Висит',
    }));
    render(<SheetTab />);
    expect(screen.getByRole('toolbar')).toBeTruthy();
    expect(screen.queryByRole('dialog')).toBeNull();
  });
});
