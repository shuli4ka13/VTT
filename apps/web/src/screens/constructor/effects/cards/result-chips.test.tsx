// @vitest-environment jsdom
import { describe, it, expect, afterEach, beforeEach } from 'vitest';
import { render, screen, fireEvent, cleanup } from '@testing-library/react';
import type { System, Effect, Step } from '@vtt/schema';
import { GroupCard } from './group-card.tsx';
import { ResultChips, insertGiven } from './result-chips.tsx';
import { groupSteps } from '../../cards.ts';
import { useFormulaBar } from '../../../../store/formula-bar.ts';

const system = {
  tables: { лист: { shape: 'single', columns: [{ key: 'armor', label: 'Класс брони', kind: 'number', default: 10 }] } },
  constants: {}, effects: {},
} as unknown as System;
const effect = { params: [{ key: 'x', label: 'Число', kind: 'number' }], steps: [] } as unknown as Effect;
const sheets = new Map([['цель', 'цель']]);

const chipsOf = (check: Record<string, unknown>): string[] => {
  const chain = [check as unknown as Step];
  render(<GroupCard group={groupSteps(chain)[0]!} position={1} system={system} effect={effect} steps={chain} sheets={sheets}
    earlier={[]} problem={null} edit={() => {}} onDelete={() => {}} />);
  return [...document.querySelectorAll('.result-chip__label')].map(one => one.textContent ?? '');
};

const plain = { id: 'hit', type: 'check', successWhen: 'over', value: { expr: '@x' }, versus: { expr: '@цель.armor' } };

describe('итоги шага одним рядом', () => {
  beforeEach(() => { useFormulaBar.getState().dismiss(); });
  afterEach(() => { cleanup(); });

  it('проверка числа без ступеней — ровно четыре итога, без ступени и костей', () => {
    expect(chipsOf(plain)).toEqual(['пройдена', 'на сколько перебил порог', 'сколько вышло всего', 'порог']);
  });

  it('с заданными ступенями у проверки есть ступень', () => {
    const labels = chipsOf({ ...plain, degrees: [{ label: 'успех', if: { expr: '@success' } }] });
    expect(labels).toContain('какая ступень успеха');
    expect(labels).not.toContain('что выпало на костях, без прибавок');
  });

  it('рядом с именем шага; шаг без итогов — только кнопка имени', () => {
    chipsOf(plain);
    expect(document.querySelectorAll('.step-name .result-row')).toHaveLength(1);
    cleanup();
    render(<GroupCard group={groupSteps([{ id: 's', type: 'show' } as unknown as Step])[0]!} position={1} system={system} effect={effect} steps={[]} sheets={sheets}
      earlier={[]} problem={null} edit={() => {}} onDelete={() => {}} />);
    expect(document.querySelector('.result-chip')).toBeNull();
  });
});

describe('щелчок по фишке итога', () => {
  const outputs = [{ key: '.overkill', path: '.overkill', label: 'сколько не влезло', kind: 'number' }];
  beforeEach(() => { useFormulaBar.getState().dismiss(); });
  afterEach(() => { cleanup(); });

  it('при открытом поле вставляет итог в формулу', () => {
    useFormulaBar.getState().open({ id: 'x', where: 'x', value: '@хиты -', system, extraNames: new Map([['по_временным', 'по временным']]) });
    render(<ResultChips name="по временным" stepId="по_временным" outputs={outputs} system={system} />);
    fireEvent.click(screen.getByText('сколько не влезло'));
    expect(useFormulaBar.getState().target?.value).toBe('@хиты - @по_временным.overkill');
  });

  it('без открытого поля подсказывает открыть его', () => {
    render(<ResultChips name="по временным" stepId="по_временным" outputs={outputs} system={system} />);
    fireEvent.click(screen.getByText('сколько не влезло'));
    expect(screen.getByRole('status').textContent).toContain('откройте поле формулы');
  });

  it('открытое поле, которое шага не видит, итог не получает', () => {
    useFormulaBar.getState().open({ id: 'x', where: 'x', value: '@хиты -', system, extraNames: new Map([['другой', 'другой']]) });
    render(<ResultChips name="по временным" stepId="по_временным" outputs={outputs} system={system} />);
    fireEvent.click(screen.getByText('сколько не влезло'));
    expect(useFormulaBar.getState().target?.value).toBe('@хиты -');
    expect(screen.getByRole('status').textContent).toContain('этот шаг не видит');
  });

  it('у шага без имени — просит сначала назвать', () => {
    useFormulaBar.getState().open({ id: 'x', where: 'x', value: '', system });
    render(<ResultChips name="" outputs={outputs} system={system} />);
    fireEvent.click(screen.getByText('сколько не влезло'));
    expect(screen.getByRole('status').textContent).toContain('сначала назовите шаг');
    expect(useFormulaBar.getState().target?.value).toBe('');
  });

  it('вставка не слепляет с предыдущим', () => {
    expect(insertGiven('', '@a.b')).toBe('@a.b');
    expect(insertGiven('(', '@a.b')).toBe('(@a.b');
  });
});

describe('развилка по своему итогу шага', () => {
  const passed = [{ key: '.success', path: '.success', label: 'пройдена', kind: 'boolean' }, { key: '.margin', path: '.margin', label: 'запас', kind: 'number' }];
  beforeEach(() => { useFormulaBar.getState().dismiss(); });
  afterEach(() => { cleanup(); });

  it('да/нет с развилкой открывает окно с кнопкой развилки', () => {
    let forked = 0;
    render(<ResultChips name="попал" stepId="hit" outputs={passed} system={system} branches={{ '.success': () => { forked++; } }} />);
    fireEvent.click(screen.getByText('пройдена'));
    fireEvent.click(document.querySelector('.result-table__fork')!);
    expect(forked).toBe(1);
  });

  it('да/нет без развилки пустое окно не открывает', () => {
    render(<ResultChips name="попал" stepId="hit" outputs={passed} system={system} />);
    fireEvent.click(screen.getByText('пройдена'));
    expect(document.querySelector('.result-table')).toBeNull();
    expect(screen.getByRole('status').textContent).toContain('откройте поле формулы');
  });

  it('итог, по которому идёт развилка, подсвечен и назван подписью, а не ключом', () => {
    render(<ResultChips name="попал" stepId="hit" outputs={passed} system={system} active="success" />);
    const chips = [...document.querySelectorAll('.result-chip')];
    expect(chips[0]!.className).toContain('is-active');
    expect(chips[1]!.className).not.toContain('is-active');
    fireEvent.click(screen.getByText('пройдена'));
    expect(document.querySelector('.result-table')!.textContent).not.toContain('success');
  });
});
