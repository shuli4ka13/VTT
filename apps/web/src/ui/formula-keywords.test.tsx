// @vitest-environment jsdom
import { describe, it, expect, afterEach, beforeEach } from 'vitest';
import { useState } from 'react';
import { render, fireEvent, cleanup } from '@testing-library/react';
import type { System } from '@vtt/schema';
import { FormulaChips } from './formula-chips.tsx';
import { namesOf, factsOf } from '../screens/constructor/slots.tsx';
import { useFormulaBar } from '../store/formula-bar.ts';

const system = { tables: {}, constants: {}, effects: {} } as unknown as System;

function Host({ extra }: { extra?: Map<string, string> }) {
  const [value, setValue] = useState('');
  return <FormulaChips value={value} system={system} {...(extra ? { extraNames: extra } : {})} onChange={setValue} />;
}

const typeIn = (text: string) => {
  const input = document.querySelector('input.chips__text') as HTMLInputElement;
  input.focus();
  fireEvent.focus(input);
  let shown = '';
  for (const ch of text) {
    shown += ch;
    fireEvent.change(input, { target: { value: shown, selectionStart: shown.length } });
  }
};

const menu = () => [...document.querySelectorAll('.slot__option')].map(o => (o.textContent ?? '').trim());

describe('подсказка формулы: слова языка и итоги шагов', () => {
  beforeEach(() => { useFormulaBar.getState().dismiss(); });
  afterEach(() => { cleanup(); });

  it('«пус» предлагает «пусто» с кратким пояснением', () => {
    render(<Host />);
    typeIn('пус');
    expect(menu().some(line => line.includes('пусто') && line.includes('да, если значение не задано'))).toBe(true);
  });

  it('«не » предлагает «не пусто», «изв» — «известно»', () => {
    render(<Host />);
    typeIn('не');
    expect(menu().some(line => line.includes('не пусто'))).toBe(true);
    cleanup();
    render(<Host />);
    typeIn('изв');
    expect(menu().some(line => line.includes('известно'))).toBe(true);
  });

  it('после имени шага «Изменение» и точки предлагаются его итоги', () => {
    const step = { id: 'по_временным', type: 'apply' };
    const effect = { steps: [step] };
    const names = namesOf({ system, effect: effect as never, earlier: [{ ...step, ...factsOf(system, [], step, [step]) }] });
    render(<Host extra={names} />);
    typeIn('@по_временным.');
    const lines = menu();
    expect(lines.some(line => line.includes('сколько не влезло'))).toBe(true);
    expect(lines.some(line => line.includes('сколько применилось'))).toBe(true);
    cleanup();
    render(<Host extra={names} />);
    typeIn('по_временным.');
    expect(menu().some(line => line.includes('сколько не влезло'))).toBe(true);
  });
});
