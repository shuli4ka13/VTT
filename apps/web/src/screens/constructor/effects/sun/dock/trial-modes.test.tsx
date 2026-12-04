// @vitest-environment jsdom
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { render, screen, fireEvent, cleanup } from '@testing-library/react';
import { SAMPLE_WORLDS } from '@vtt/engine/samples';
import { EffectsTab } from '../../effects-tab.tsx';
import { useEffectView } from '../../../../../store/effect-view.ts';
import { useLocale } from '../../../../../store/locale.ts';
import { load } from '../../../../../testing/round-trip.tsx';
import { pickCombo, comboOptions } from '../../../../../testing/cards.ts';

vi.setConfig({ testTimeout: 30_000 });

const dnd = SAMPLE_WORLDS.find(world => world.system.name === 'D&D 5e')!;

const canvas = (): HTMLElement => document.querySelector<HTMLElement>('.sun-canvas')!;
const combo = (value: string): HTMLElement =>
  [...document.querySelectorAll<HTMLElement>('[role="combobox"]')].find(one => comboOptions(one).some(option => option.value === value))!;
const lines = (): string => (document.querySelector('.sundock__body')!.textContent ?? '').split('Показ атаки')[0]!;
const attackRoll = (): { die: number; total: number } => {
  const found = /Бросок \(Атака[^)]*\): \[(\d+)\] \+ Бонус атаки: 1 = (\d+)/.exec(lines());
  if (!found) throw new Error('в пробе нет броска атаки');
  return { die: Number(found[1]), total: Number(found[2]) };
};
const seamBubbles = (): HTMLElement[] => [...canvas().querySelectorAll<HTMLElement>('.sun-bubble--seamlit')];

function run(mode: string): void {
  cleanup();
  load(structuredClone(dnd), { activeTab: 'effects', activeEffectId: 'strike' });
  useEffectView.setState({ view: 'sun', trail: [] });
  render(<EffectsTab />);
  fireEvent.click(screen.getByRole('tab', { name: 'Проба' }));
  pickCombo(combo('max'), mode);
}

describe('«Проба» пузырей: режимы костей', () => {
  beforeEach(() => { localStorage.clear(); useLocale.getState().setLang('ru'); });
  afterEach(() => { cleanup(); useEffectView.setState({ view: 'form', trail: [] }); });

  it('«среднее»: на к20 выходит 11, это попадание, крита нет и урон считается без удвоения', () => {
    run('avg');
    expect(attackRoll()).toEqual({ die: 11, total: 12 });
    expect(lines()).toContain('попадание');
    expect(lines()).not.toContain('(Крит)');
    expect(canvas().querySelector('.sun-bubble--lit')).toBeTruthy();
  });

  it('«случайно»: на к20 выпало 1…20, итог равен костям плюс бонус, подсветка есть', () => {
    run('random');
    const { die, total } = attackRoll();
    expect(die).toBeGreaterThanOrEqual(1);
    expect(die).toBeLessThanOrEqual(20);
    expect(total).toBe(die + 1);
    expect(canvas().querySelector('.sun-bubble--lit')).toBeTruthy();
    expect(document.querySelector('.sun-lit-legend')).toBeTruthy();
  });

  it('«мин» даёт 1 и промах, «среднее» и «макс» дают разные кости', () => {
    run('min');
    expect(attackRoll().die).toBe(1);
    expect(lines()).toContain('промах');
    run('avg');
    const avg = attackRoll().die;
    run('max');
    expect(attackRoll().die).toBeGreaterThan(avg);
  });
});

describe('«Проба» Атаки на «макс»: крит и сработавшие привязки', () => {
  beforeEach(() => { localStorage.clear(); useLocale.getState().setLang('ru'); });
  afterEach(() => { cleanup(); useEffectView.setState({ view: 'form', trail: [] }); });

  it('на «макс» выпадает 20, урон помечен критом и кости урона удвоены', () => {
    run('max');
    expect(attackRoll().die).toBe(20);
    expect(lines()).toContain('(Крит)');
    expect(lines()).toMatch(/крит\): \[6, 6\]/);
  });

  it('на «макс» горят лучи урона, сработавшая привязка «Показ атаки» подсвечена и названа в легенде', () => {
    run('max');
    const legend = document.querySelector('.sun-lit-legend')!.textContent ?? '';
    expect(legend).toContain('привязка сработала');
    const seams = seamBubbles();
    expect(seams.length).toBeGreaterThan(0);
    expect(seams.some(one => (one.getAttribute('aria-label') ?? '').includes('Показ атаки'))).toBe(true);
    expect(canvas().querySelectorAll('.sun-bubble--lit').length).toBeGreaterThan(4);
  });

  it('на «мин» крита нет, а привязка «Показ атаки» всё равно сработала', () => {
    run('min');
    expect(lines()).not.toContain('(Крит)');
    expect(seamBubbles().some(one => (one.getAttribute('aria-label') ?? '').includes('Показ атаки'))).toBe(true);
  });
});
