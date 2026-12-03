// @vitest-environment jsdom
import { describe, it, expect, afterEach, beforeEach } from 'vitest';
import { render, screen, fireEvent, cleanup } from '@testing-library/react';
import type { System, Effect, Step } from '@vtt/schema';
import { StepGives, insertGiven } from './step-gives.tsx';
import { useFormulaBar } from '../../../../store/formula-bar.ts';

const system = { tables: {}, constants: {}, effects: {} } as unknown as System;
const effect = { steps: [] } as unknown as Effect;
const apply = { id: 'по_временным', type: 'apply' } as unknown as Step;

describe('строка «даёт:» у шага', () => {
  beforeEach(() => { useFormulaBar.getState().dismiss(); });
  afterEach(() => { cleanup(); });

  it('показывает итоги шага «Изменение»', () => {
    render(<StepGives step={apply} effect={effect} system={system} />);
    expect(screen.getByText('даёт:')).toBeTruthy();
    expect(screen.getByText('сколько применилось')).toBeTruthy();
    expect(screen.getByText('сколько не влезло')).toBeTruthy();
  });

  it('при открытом поле вставляет итог в формулу', () => {
    useFormulaBar.getState().open({ id: 'x', where: 'x', value: '@хиты -', system });
    render(<StepGives step={apply} effect={effect} system={system} />);
    fireEvent.click(screen.getByText('сколько не влезло'));
    expect(useFormulaBar.getState().target?.value).toBe('@хиты - @по_временным.overkill');
  });

  it('без открытого поля подсказывает, как набрать', () => {
    render(<StepGives step={apply} effect={effect} system={system} />);
    fireEvent.click(screen.getByText('сколько не влезло'));
    expect(screen.getByRole('status').textContent).toContain('наберите имя шага и точку');
  });

  it('шаг без итогов — ничего', () => {
    const { container } = render(<StepGives step={{ id: 'a', type: 'show' } as unknown as Step} effect={effect} system={system} />);
    expect(container.textContent).toBe('');
  });

  it('вставка не слепляет с предыдущим', () => {
    expect(insertGiven('', '@a.b')).toBe('@a.b');
    expect(insertGiven('(', '@a.b')).toBe('(@a.b');
  });
});
