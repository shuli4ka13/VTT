// @vitest-environment jsdom
import { describe, it, expect, beforeEach } from 'vitest';
import { render, cleanup } from '@testing-library/react';
import type { System, Step } from '@vtt/schema';
import { useWorld, emptySystem } from '../../../store/world.ts';
import { within, stepCard } from '../../../testing/cards.ts';
import { shownText } from '../../../testing/no-keys.tsx';
import { openAll } from '../../../testing/render-open.tsx';
import { showReadback } from '../readback.ts';
import { EffectEditor } from './effect-editor.tsx';

const params = [
  { key: 'deystvuyuschiy', label: 'Действующий', kind: 'sheet' },
  { key: 'cel', label: 'Цель', kind: 'sheet' },
];

const start = (steps: unknown[] = []) => {
  useWorld.setState(state => ({
    ...state,
    system: {
      ...emptySystem(),
      effects: { удар: { label: 'Удар', activation: 'manual', params, steps } },
    } as unknown as System,
  }));
  function Live() {
    const system = useWorld(st => st.system);
    return <EffectEditor id="удар" effect={system.effects.удар!} system={system} />;
  }
  render(<Live />);
  openAll();
};
const steps = (): Step[] => useWorld.getState().system.effects.удар!.steps ?? [];

describe('шаг «Показать» в конструкторе', () => {
  beforeEach(() => { cleanup(); try { localStorage.clear(); } catch { return; } });

  it('из палитры: «попадание» от действующего к цели', () => {
    start();
    within().click('+ показать');
    expect(steps()).toEqual([{ type: 'show', fx: 'hit', from: { expr: '@deystvuyuschiy' }, to: { expr: '@cel' } }]);
    const card = stepCard(/^1 · Показать/);
    expect(card.textContent).toContain('Анимация');
    expect(card.textContent).toContain('Откуда');
    expect(card.textContent).toContain('Куда');
    expect(shownText(card).join(' ')).toContain('попадание');
  });

  it('анимация меняется подписью, «Откуда» и «Куда» — формулой; пустое поле снимает ключ', () => {
    start([{ type: 'show', fx: 'hit', from: { expr: '@deystvuyuschiy' }, to: { expr: '@cel' } }]);
    within(stepCard(/^1 · Показать/)).select('Анимация', 'miss');
    expect(steps()[0]).toMatchObject({ fx: 'miss' });
    within(stepCard(/^1 · Показать/)).formula('Куда', '@deystvuyuschiy');
    expect(steps()[0]).toMatchObject({ to: { expr: '@deystvuyuschiy' } });
    within(stepCard(/^1 · Показать/)).formula('Откуда', '');
    expect(steps()[0]).toEqual({ type: 'show', fx: 'miss', to: { expr: '@deystvuyuschiy' } });
  });

  it('«Анимация модуля» — под «ещё», пустая строка снимает ключ', () => {
    start([{ type: 'show', fx: 'bolt', to: { expr: '@cel' } }]);
    within(stepCard(/^1 · Показать/)).type('Анимация модуля', 'автор/имя:ключ');
    expect(steps()[0]).toMatchObject({ own: 'автор/имя:ключ' });
    within(stepCard(/^1 · Показать/)).type('Анимация модуля', '');
    expect(steps()[0]).toEqual({ type: 'show', fx: 'bolt', to: { expr: '@cel' } });
  });

  it('ключей анимаций на шаге нет, только подписи', () => {
    start([{ type: 'show', fx: 'crit', from: { expr: '@deystvuyuschiy' }, to: { expr: '@cel' } }]);
    const text = shownText(stepCard(/^1 · Показать/)).join(' ');
    expect(text).toContain('крит');
    expect(text).not.toMatch(/\b(hit|miss|crit|heal|bolt|burst|aura|spell)\b/);
  });
});

describe('пересказ шага «Показать»', () => {
  const effect = { label: 'Удар', params } as never;
  const text = (step: object) => showReadback(step as Step, effect).map(part => ('text' in part ? part.text : part.hole)).join(' ');

  it('словами: анимация, откуда и куда', () => {
    expect(text({ type: 'show', fx: 'bolt', from: { expr: '@deystvuyuschiy' }, to: { expr: '@cel' } })).toBe('показать «снаряд» «Действующий» → «Цель».');
    expect(text({ type: 'show', fx: 'heal', to: { expr: '@cel' } })).toBe('показать «лечение» у «Цель».');
  });
});
