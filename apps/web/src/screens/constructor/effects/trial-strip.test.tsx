// @vitest-environment jsdom
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { render, cleanup, fireEvent, act } from '@testing-library/react';
import { PLAYABLE_WORLDS, LITE_WORLDS } from '@vtt/engine/samples';
import type { System } from '@vtt/schema';
import { useWorld } from '../../../store/world.ts';
import { useTrialStore } from '../../../engine/trial.ts';
import { openAll } from '../../../testing/render-open.tsx';
import { EffectsTab } from './effects-tab.tsx';

const world = () => structuredClone([...PLAYABLE_WORLDS, ...LITE_WORLDS].find(one => one.system.id === 'cp-slice')!);

const chips = (): HTMLElement[] => [...document.querySelectorAll<HTMLElement>('.trial-fields .trial-chip')];
const nameOf = (chip: HTMLElement): string => chip.querySelector('.trial-chip__label')?.textContent ?? '';
const valueOf = (chip: HTMLElement): string => chip.querySelector('.trial-value')?.textContent ?? '';
const strip = (): string => document.querySelector('.trial-strip')?.textContent ?? '';
const again = () => {
  const button = [...document.querySelectorAll<HTMLElement>('.trial-strip button')].find(one => one.textContent === 'Прогнать ещё')!;
  act(() => { fireEvent.click(button); });
  openAll();
};

describe('полоса «Проверим»: закреплённое не меняется при «Прогнать ещё»', () => {
  beforeEach(() => {
    cleanup();
    useTrialStore.setState({ of: {} });
    const one = world();
    useWorld.setState(state => ({
      ...state, system: one.system as System, compendium: one.compendium, sheets: one.sheets,
      activeEffectId: 'shoot', activeFieldTag: null, activeRecordKind: null, activeSheetKind: null,
    }));
    render(<EffectsTab />);
    openAll();
  });
  afterEach(() => { cleanup(); useTrialStore.setState({ of: {} }); });

  it('замок на поле листа держит значение, «закреплено» его считает, остальные значения меняются', () => {
    expect(strip()).toContain('закреплено 0');
    const all = chips();
    expect(all.length).toBeGreaterThan(1);
    const locked = nameOf(all[0]!);
    const before = valueOf(all[0]!);
    act(() => { fireEvent.click(all[0]!.querySelector('.trial-lock')!); });
    openAll();
    expect(strip()).toContain('закреплено 1');

    const seen = new Map<string, Set<string>>();
    for (let press = 0; press < 8; press++) {
      again();
      expect(strip()).toContain('закреплено 1');
      const here = chips();
      expect(valueOf(here.find(chip => nameOf(chip) === locked)!)).toBe(before);
      for (const chip of here.filter(one => nameOf(one) !== locked)) {
        seen.set(nameOf(chip), (seen.get(nameOf(chip)) ?? new Set()).add(valueOf(chip)));
      }
    }
    expect([...seen.values()].some(values => values.size > 1)).toBe(true);
  });

  it('«скрыть пробу» убирает голубые поля и итог, «показать пробу» возвращает', () => {
    expect(chips().length).toBeGreaterThan(0);
    act(() => { fireEvent.click([...document.querySelectorAll<HTMLElement>('.trial-strip button')].find(one => one.textContent === 'скрыть пробу')!); });
    openAll();
    expect(chips().length).toBe(0);
    expect(document.querySelector('.trial-out')).toBeNull();
    expect(document.querySelector('.param-row__trial')).toBeNull();
    act(() => { fireEvent.click([...document.querySelectorAll<HTMLElement>('.trial-strip button')].find(one => one.textContent === 'показать пробу')!); });
    openAll();
    expect(chips().length).toBeGreaterThan(0);
  });

  it('значение, вписанное в поле, закрепляется само', () => {
    const chip = chips()[0]!;
    act(() => { fireEvent.click(chip.querySelector('.trial-value')!); });
    const input = chip.querySelector<HTMLInputElement>('input')!;
    act(() => { fireEvent.change(input, { target: { value: '9' } }); fireEvent.keyDown(input, { key: 'Enter' }); });
    openAll();
    expect(valueOf(chips()[0]!)).toBe('9');
    expect(strip()).toContain('закреплено 1');
    again();
    expect(valueOf(chips()[0]!)).toBe('9');
  });

  it('«Читают»: у входа-списка целей стоит «Для каждого из», а не прочерк', () => {
    const row = [...document.querySelectorAll<HTMLElement>('.param-row')].find(one => one.querySelector('.param-line__name')?.textContent === 'Цели')!;
    expect(row).toBeTruthy();
    expect(row.querySelector('.param-row__readers')?.textContent).toContain('Для каждого из');
  });
});
