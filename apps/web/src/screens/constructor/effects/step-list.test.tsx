// @vitest-environment jsdom
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { render, cleanup, fireEvent, act } from '@testing-library/react';
import { PLAYABLE_WORLDS, LITE_WORLDS } from '@vtt/engine/samples';
import type { System, Step } from '@vtt/schema';
import { useWorld } from '../../../store/world.ts';
import { useOpened } from '../../../store/opened.ts';
import { useTrialStore } from '../../../engine/trial.ts';
import { EffectsTab } from './effects-tab.tsx';

const world = () => structuredClone([...PLAYABLE_WORLDS, ...LITE_WORLDS].find(one => one.system.id === 'cp-slice')!);

const rows = (): HTMLElement[] => [...document.querySelectorAll<HTMLElement>('.step-row')];
const frames = (): HTMLElement[] => [...document.querySelectorAll<HTMLElement>('.step-frame')];
const numberOf = (el: HTMLElement): number | null => {
  const found = /^(\d+)/.exec(el.querySelector('.step-row__title')?.textContent ?? '');
  return found ? Number(found[1]) : null;
};
const rowAt = (n: number): HTMLElement => rows().find(row => numberOf(row) === n)!;
const steps = (): Step[] => useWorld.getState().system.effects.shoot!.steps ?? [];

describe('список шагов «Выстрела»: строки, один открытый, «+ шаг», проба справа', () => {
  beforeEach(() => {
    cleanup();
    localStorage.clear();
    useOpened.setState({ opened: {} });
    useTrialStore.setState({ of: {} });
    const one = world();
    useWorld.setState(state => ({
      ...state, system: one.system as System, compendium: one.compendium, sheets: one.sheets,
      activeEffectId: 'shoot', activeFieldTag: null, activeRecordKind: null, activeSheetKind: null,
    }));
    render(<EffectsTab />);
  });
  afterEach(() => { cleanup(); useTrialStore.setState({ of: {} }); });

  it('номера: плата 1, 2, дальше 3…, у «Если» номера нет', () => {
    const numbers = rows().map(numberOf);
    expect(numbers.slice(0, 4)).toEqual([1, 2, 3, 4]);
    expect(rows().filter(row => !row.closest('.flow-head')).map(numberOf).every(n => n !== null)).toBe(true);
    const heads = [...document.querySelectorAll<HTMLElement>('.flow-head__word')].map(el => el.textContent ?? '').filter(text => /^(Если|Иначе)/.test(text));
    expect(heads.length).toBeGreaterThan(0);
    for (const head of heads) expect(head).not.toMatch(/\d/);
  });

  it('щелчок раскрывает строку на месте, другой открытый шаг закрывается', () => {
    act(() => { fireEvent.click(rowAt(3)); });
    expect(frames()).toHaveLength(1);
    expect(frames()[0]!.querySelector('.step-row__title')!.textContent).toMatch(/^3/);
    act(() => { fireEvent.click(rowAt(4)); });
    expect(frames()).toHaveLength(1);
    expect(frames()[0]!.querySelector('.step-row__title')!.textContent).toMatch(/^4/);
    expect(rowAt(3)).toBeTruthy();
  });

  it('«+ шаг» между 3 и 4: «Число» встаёт на это место и открывается', () => {
    const before = steps().map(step => step.type);
    const gap = [...document.querySelectorAll<HTMLElement>('.step-gap')].find(one => one.nextElementSibling === rowAt(4) || one.nextElementSibling?.contains(rowAt(4)))!;
    act(() => { fireEvent.click(gap.querySelector('.step-gap__add')!); });
    expect(document.querySelector('.step-menu__sub')!.textContent).toBe('шаг встанет между 3 «попадание бросок» и 4 «бросок урона»');
    const item = [...document.querySelectorAll<HTMLElement>('.step-menu__item')].find(one => one.querySelector('.step-plate')!.textContent === 'Число')!;
    act(() => { fireEvent.click(item); });
    const after = steps();
    expect(after).toHaveLength(before.length + 1);
    expect(after[1]!.type).toBe('roll');
    expect((after[1] as unknown as { fixed?: unknown }).fixed).toBeTruthy();
    expect(after[2]!.type).toBe(before[1]);
    expect(frames()).toHaveLength(1);
    expect(frames()[0]!.querySelector('.step-plate')!.textContent).toBe('Число');
    expect(frames()[0]!.querySelector('.step-row__title')!.textContent).toMatch(/^4/);
  });

  it('«Проверка» между 3 и 4 сравнивает бросок выше, а не «урон» ниже', () => {
    const gap = [...document.querySelectorAll<HTMLElement>('.step-gap')].find(one => one.nextElementSibling === rowAt(4) || one.nextElementSibling?.contains(rowAt(4)))!;
    act(() => { fireEvent.click(gap.querySelector('.step-gap__add')!); });
    const item = [...document.querySelectorAll<HTMLElement>('.step-menu__item')].find(one => one.querySelector('.step-plate')!.textContent === 'Проверка')!;
    act(() => { fireEvent.click(item); });
    expect((steps()[1] as unknown as { value: { expr: string } }).value.expr).toBe('@popadanie_brosok');
  });

  it('справа у шага 3 — голубой текст пробы; «скрыть пробу» убирает колонку', () => {
    const trial = rowAt(3).querySelector('.step-row__trial');
    expect(trial).toBeTruthy();
    expect((trial!.textContent ?? '').trim()).not.toBe('');
    expect(trial!.textContent).not.toBe('—');
    const hide = [...document.querySelectorAll<HTMLElement>('.trial-strip button')].find(one => one.textContent === 'скрыть пробу')!;
    act(() => { fireEvent.click(hide); });
    expect(rowAt(3).querySelector('.step-row__trial')).toBeNull();
  });
});
