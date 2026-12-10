// @vitest-environment jsdom
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { render, cleanup, fireEvent, act, screen } from '@testing-library/react';
import { SAMPLE_WORLDS } from '@vtt/engine/samples';
import type { System } from '@vtt/schema';
import { useWorld } from '../../../../store/world.ts';
import { useOpened } from '../../../../store/opened.ts';
import { useEffectView } from '../../../../store/effect-view.ts';
import { useLocale } from '../../../../store/locale.ts';
import { useTrialStore } from '../../../../engine/trial.ts';
import { EffectsTab } from '../effects-tab.tsx';
import { stepNumbers } from '../numbering.ts';

vi.setConfig({ testTimeout: 30_000 });

const world = () => structuredClone(SAMPLE_WORLDS.find(one => one.system.name === 'Киберпанк RED')!);

const text = (el: Element | null): string => (el?.textContent ?? '').replace(/\s+/g, ' ').trim();

const listNumbers = (): number[] => [...document.querySelectorAll<HTMLElement>('.step-row, .step-frame')]
  .map(el => /^(\d+)/.exec(text(el.querySelector('.step-row__title')))?.[1])
  .filter((one): one is string => Boolean(one))
  .map(Number);

const bubbleMarks = (): string[] => [...document.querySelectorAll<HTMLElement>('.sun-canvas .sun-bubble--ray .sun-bubble__num')].map(el => /\d+(–\d+)?|если|иначе/u.exec(text(el))?.[0] ?? '');

const spread = (mark: string): number[] => {
  const [low, high] = mark.split('–').map(Number);
  if (low === undefined || Number.isNaN(low)) return [];
  return Array.from({ length: (high ?? low) - low + 1 }, (_, at) => low + at);
};

const show = (view: 'form' | 'sun'): void => { act(() => { useEffectView.setState({ view }); }); };

const again = (): void => { act(() => { fireEvent.click(screen.getByRole('button', { name: 'Прогнать ещё' })); }); };

const values = (selector: string): string[] => [...document.querySelectorAll<HTMLElement>(selector)].map(el => text(el.querySelector('.trial-value')));

describe('пузыри и список шагов «Выстрела» держатся вместе', () => {
  beforeEach(() => {
    cleanup();
    localStorage.clear();
    useLocale.getState().setLang('ru');
    useOpened.setState({ opened: {} });
    useTrialStore.setState({ of: {} });
    const one = world();
    useWorld.setState(state => ({
      ...state, system: one.system as System, compendium: one.compendium, sheets: one.sheets,
      activeEffectId: 'shoot', activeFieldTag: null, activeRecordKind: null, activeSheetKind: null,
    }));
    useEffectView.setState({ view: 'form', trail: [] });
    render(<EffectsTab />);
  });
  afterEach(() => { cleanup(); useEffectView.setState({ view: 'form', trail: [] }); useTrialStore.setState({ of: {} }); });

  it('номера в пузырях те же, что в списке; плата одним кругом «1–2», «Если» без номера', () => {
    const list = listNumbers();
    expect(list.slice(0, 3)).toEqual([1, 2, 3]);
    show('sun');
    const marks = bubbleMarks();
    expect(marks).toContain('1–2');
    expect(marks).toContain('если');
    const shown = marks.flatMap(spread);
    const numbers = stepNumbers(useWorld.getState().system.effects.shoot!);
    const all = [...numbers.cost, ...numbers.steps].filter((one): one is number => one !== null);
    expect(new Set(shown)).toEqual(new Set(all));
    for (const one of list) expect(shown).toContain(one);
    expect(shown).not.toContain(0);
  });

  it('значения пробы в нижней полосе пузырей равны списку после «Прогнать ещё» и переживают переключение', () => {
    again();
    const inForm = [...values('.trial-block .trial-chip'), ...values('.trial-fields .trial-chip')];
    expect(inForm.length).toBeGreaterThan(0);
    show('sun');
    fireEvent.click(screen.getByTitle('Показать все входы и поля пробы'));
    const inBar = values('.sun-bar .trial-chip');
    for (const one of inForm) expect(inBar).toContain(one);
    again();
    const next = values('.sun-bar .trial-chip');
    show('form');
    for (const one of [...values('.trial-block .trial-chip'), ...values('.trial-fields .trial-chip')]) expect(next).toContain(one);
  });

  it('шаг, открытый в пузырях, открыт и в форме, и наоборот', () => {
    show('sun');
    const third = [...document.querySelectorAll<HTMLElement>('.sun-canvas .sun-bubble--ray')].find(el => text(el.querySelector('.sun-bubble__num')) === '3')!;
    act(() => { fireEvent.click(third); });
    expect(document.querySelector('.sun-panel .step-frame')).not.toBeNull();
    expect(text(document.querySelector('.sun-step__count'))).toMatch(/^шаг 3 из \d+/);
    show('form');
    const frames = [...document.querySelectorAll<HTMLElement>('.step-frame')];
    expect(frames).toHaveLength(1);
    expect(text(frames[0]!.querySelector('.step-row__title'))).toMatch(/^3/);
    act(() => { fireEvent.click([...document.querySelectorAll<HTMLElement>('.step-row')].find(el => /^5/.test(text(el.querySelector('.step-row__title'))))!); });
    show('sun');
    expect(text(document.querySelector('.sun-step__count'))).toMatch(/^шаг 5 из/);
    const selected = document.querySelector<HTMLElement>('.sun-bubble--ray[aria-pressed="true"]')!;
    expect(text(selected.querySelector('.sun-bubble__num'))).toBe('5');
  });

  it('после «Прогнать ещё» лучи подсвечены, а итог называет исход и перемену Б', () => {
    show('sun');
    let seen = '';
    for (let n = 0; n < 12 && !/Б · /.test(seen); n += 1) {
      again();
      seen = text(document.querySelector('.sun-bar__result'));
    }
    expect(document.querySelector('.sun-lit-legend')).not.toBeNull();
    expect(document.querySelectorAll('.sun-bubble--lit, .sun-bubble--skipped, .sun-bubble--on').length).toBeGreaterThan(0);
    expect(seen).toMatch(/^итог: (попал|промах) — \d+ против \d+/);
    expect(seen).toMatch(/Б · .+ \d+ → \d+/);
    act(() => { fireEvent.click(screen.getByRole('button', { name: 'снять подсветку' })); });
    expect(document.querySelector('.sun-lit-legend')).toBeNull();
  });
});
