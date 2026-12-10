// @vitest-environment jsdom
import { describe, it, expect, afterEach, beforeEach } from 'vitest';
import { useState } from 'react';
import { render, fireEvent, cleanup, act, waitFor } from '@testing-library/react';
import type { System } from '@vtt/schema';
import { FormulaChips } from './formula-chips.tsx';
import { FormulaField } from './formula-field.tsx';
import { FormulaBar } from './formula-bar.tsx';
import { useFormulaBar } from '../store/formula-bar.ts';
import { withTables } from './formula-words.ts';

const system = {
  tables: {
    aim_places: { label: 'Места', columns: [], rows: [
      { value: 'po_telo', label: 'по телу' },
      { value: 'po_golove', label: 'по голове' },
      { value: 'skvoz_bronyu', label: 'через броню' },
    ] },
  },
  constants: {}, effects: {},
} as unknown as System;

const names = withTables(new Map([['aim', 'Куда целишь']]), new Map([['aim', 'aim_places']]));

const inputs = (): HTMLInputElement[] => [...document.querySelectorAll<HTMLInputElement>('input.chips__text')];
const menu = () => [...document.querySelectorAll('.slot__option')].map(o => (o.textContent ?? '').trim());
const note = () => document.querySelector('.chips__note')?.textContent ?? '';

const goTo = (input: HTMLInputElement, at: number) => {
  input.focus();
  fireEvent.focus(input);
  input.setSelectionRange(at, at);
  fireEvent.click(input);
};

const typeIn = (input: HTMLInputElement, text: string) => {
  for (const ch of text) {
    const at = input.selectionStart ?? input.value.length;
    const next = input.value.slice(0, at) + ch + input.value.slice(at);
    fireEvent.change(input, { target: { value: next, selectionStart: at + 1 } });
    input = document.activeElement instanceof HTMLInputElement ? document.activeElement : inputs().at(-1)!;
  }
};

function Host({ start, seen, final }: { start: string; seen: (value: string) => void; final?: (value: string) => void }) {
  const [value, setValue] = useState(start);
  seen(value);
  return <FormulaChips value={value} system={system} extraNames={names} onChange={setValue} {...(final ? { onFinal: final } : {})} />;
}

const open = (start: string) => {
  const box = { value: start, final: '' };
  render(<Host start={start} seen={v => { box.value = v; }} final={v => { box.final = v; }} />);
  return box;
};

describe('значения строк в поле формулы', () => {
  beforeEach(() => { useFormulaBar.getState().dismiss(); });
  afterEach(() => { cleanup(); });

  it.each(['@aim ==', '@aim == ', '@aim ==   '])('после «Куда целишь ==» (%j) открыт список строк без ключей', start => {
    open(start);
    const last = inputs().at(-1)!;
    goTo(last, last.value.length);
    expect(menu()).toEqual(expect.arrayContaining([expect.stringContaining('по телу'), expect.stringContaining('по голове'), expect.stringContaining('через броню')]));
    expect(menu().join('|')).not.toMatch(/po_|skvoz/u);
  });

  it('набор «по г» сужает список, выбор пишет значение в кавычках', () => {
    const box = open('@aim == ');
    const last = inputs().at(-1)!;
    goTo(last, last.value.length);
    typeIn(last, 'по г');
    expect(menu()).toHaveLength(1);
    expect(menu()[0]).toContain('по голове');
    fireEvent.mouseDown(document.querySelector('.slot__option')!);
    expect(box.value).toBe('@aim == "po_golove"');
    expect(document.querySelector('.chips__chip--lookup')?.textContent).toContain('по голове');
    expect(menu()).toEqual([]);
  });

  it('курсор ушёл и вернулся — список снова', () => {
    open('@aim == ');
    const last = inputs().at(-1)!;
    goTo(last, last.value.length);
    expect(menu().length).toBe(3);
    fireEvent.keyDown(last, { key: 'Escape' });
    expect(menu()).toEqual([]);
    goTo(last, 2);
    goTo(last, last.value.length);
    expect(menu().length).toBe(3);
  });

  it('щелчок по значению открывает список для замены', () => {
    const box = open('@aim == "po_telo"');
    const label = [...document.querySelectorAll('.chips__chip--lookup > span')].find(s => s.textContent === 'по телу')!;
    fireEvent.mouseDown(label);
    expect(menu().length).toBe(3);
    fireEvent.mouseDown([...document.querySelectorAll('.slot__option')].find(o => (o.textContent ?? '').includes('через броню'))!);
    expect(box.value).toBe('@aim == "skvoz_bronyu"');
  });

  it('обратный порядок: слово слева от «==»', () => {
    open(' == @aim');
    const first = inputs()[0]!;
    goTo(first, 0);
    typeIn(first, 'через');
    expect(menu().join('|')).toContain('через броню');
    expect(menu()).toHaveLength(1);
  });

  it('второй аргумент «есть в списке»', () => {
    open('has(@aim, ');
    const last = inputs().at(-1)!;
    goTo(last, last.value.length);
    expect(menu().length).toBe(3);
  });

  it('не на месте значения список как прежде — без строк', () => {
    open('@aim + ');
    const last = inputs().at(-1)!;
    goTo(last, last.value.length);
    expect(menu().join('|')).not.toContain('по голове');
  });

  it('слово без кавычек узнаётся по подписи при завершении', () => {
    const box = open('@aim == ');
    const last = inputs().at(-1)!;
    goTo(last, last.value.length);
    typeIn(last, 'По  голове');
    expect(box.final).toBe('@aim == "po_golove"');
    expect(note()).toBe('');
  });

  it('слово в кавычках узнаётся по подписи', () => {
    const box = open('@aim == ');
    const last = inputs().at(-1)!;
    goTo(last, last.value.length);
    typeIn(last, '"по телу"');
    expect(box.final).toBe('@aim == "po_telo"');
  });

  it('опечатка — ошибка словами и данные не портятся', async () => {
    const box = open('@aim == ');
    const last = inputs().at(-1)!;
    goTo(last, last.value.length);
    typeIn(last, 'по гловое');
    expect(note()).toBe('');
    act(() => { last.blur(); });
    await waitFor(() => expect(note()).toBe('у «Куда целишь» нет строки «по гловое»'));
    expect(box.final).toBe('@aim == по гловое');
    expect(box.value).not.toContain('po_golove');
  });

  it('кнопка «готово» в строке формул сохраняет значение строки', () => {
    const commits: string[] = [];
    render(<><FormulaBar /><FormulaField value="@aim == " system={system} where="Условие" extraNames={names} onCommit={t => commits.push(t)} /></>);
    fireEvent.click(document.querySelector('.formula-field')!);
    const last = inputs().at(-1)!;
    goTo(last, last.value.length);
    typeIn(last, 'по голове');
    useFormulaBar.getState().commit();
    expect(commits).toEqual(['@aim == "po_golove"']);
  });

  it('«готово» строки формул: слово без кавычек заменяется, опечатка держит строку открытой', () => {
    const commits: string[] = [];
    render(<><FormulaBar /><FormulaField value="@aim == " system={system} where="Условие" extraNames={names} onCommit={t => commits.push(t)} /></>);
    fireEvent.click(document.querySelector('.formula-field')!);
    const last = inputs().at(-1)!;
    goTo(last, last.value.length);
    typeIn(last, 'по гловое');
    const done = document.querySelector('[data-guide="formula-done"] button')!;
    fireEvent.click(done);
    expect(commits).toEqual([]);
    expect(document.querySelector('.formula-bar')).not.toBeNull();
    expect(note()).toBe('у «Куда целишь» нет строки «по гловое»');
    typeIn(inputs().at(-1)!, '');
    const field = inputs().at(-1)!;
    fireEvent.change(field, { target: { value: ' == по голове', selectionStart: 13 } });
    fireEvent.click(document.querySelector('[data-guide="formula-done"] button')!);
    expect(commits).toEqual(['@aim == "po_golove"']);
    expect(document.querySelector('.formula-bar')).toBeNull();
  });

  it('опечатка и переход к другому полю: остаёмся, заметка видна, данные не тронуты', () => {
    const commits: string[] = [];
    const live: string[] = [];
    render(<><FormulaBar />
      <FormulaField value="@aim == " system={system} where="Условие" extraNames={names} onChange={t => live.push(t)} onCommit={t => commits.push(t)} />
      <FormulaField value="1" system={system} where="Другое" onCommit={() => {}} /></>);
    fireEvent.click(document.querySelectorAll('.formula-field')[0]!);
    const last = inputs().at(-1)!;
    goTo(last, last.value.length);
    typeIn(last, 'по гловое');
    expect(live).toEqual([]);
    fireEvent.click(document.querySelectorAll('.formula-field')[1]!);
    expect(useFormulaBar.getState().target?.where).toBe('Условие');
    expect(note()).toBe('у «Куда целишь» нет строки «по гловое»');
    expect(live).toEqual([]);
    expect(commits).toEqual([]);
  });

  it('встроенное поле: опечатка при выходе не закрывает правку', () => {
    const commits: string[] = [];
    render(<FormulaField value="@aim == " system={system} where="Условие" extraNames={names} onCommit={t => commits.push(t)} />);
    const last = inputs().at(-1)!;
    goTo(last, last.value.length);
    typeIn(last, 'по гловое');
    act(() => { inputs().at(-1)!.blur(); });
    return waitFor(() => expect(note()).toBe('у «Куда целишь» нет строки «по гловое»')).then(() => expect(commits).toEqual([]));
  });
});
