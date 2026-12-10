// @vitest-environment jsdom
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { render, cleanup, fireEvent } from '@testing-library/react';
import { EffectEditor } from './effect-editor.tsx';
import { useWorld, emptySystem } from '../../../store/world.ts';
import type { System, Step } from '@vtt/schema';
import { within, stepCard, block, headOf } from '../../../testing/cards.ts';
import { openAll } from '../../../testing/render-open.tsx';

const textOf = (el: Element): string => (el.textContent ?? '').replace(/\s+/g, ' ').trim();

const callee = {
  label: 'Бросок атаки', activation: 'manual', params: [],
  returns: [{ key: 'попал', label: 'попадание', kind: 'boolean', no: 'промах' }, { key: 'крит', label: 'крит', kind: 'boolean' }],
  steps: [],
};

const start = (steps: unknown[], plain = false) => {
  useWorld.setState(state => ({
    ...state,
    system: {
      ...emptySystem(),
      effects: {
        бросок: callee,
        простой: { label: 'Простой', activation: 'manual', params: [], steps: [] },
        удар: { label: 'Удар', activation: 'manual', params: [], steps },
      },
    } as unknown as System,
  }));
  function Live() {
    const system = useWorld(st => st.system);
    return <EffectEditor id={plain ? 'удар' : 'удар'} effect={system.effects.удар!} system={system} />;
  }
  render(<Live />);
  openAll();
};

const steps = (): Step[] => useWorld.getState().system.effects.удар!.steps ?? [];

const ifBy = (card: HTMLElement, option: string) => {
  const label = option.split(/ \/ |: /)[0]!;
  const chip = [...card.querySelectorAll<HTMLElement>('.result-chip')].find(one => one.querySelector('.result-chip__label')?.textContent === label);
  if (!chip) throw new Error(`нет фишки «${label}»`);
  fireEvent.click(chip.querySelector<HTMLElement>('.result-chip__face')!);
  fireEvent.click(chip.querySelector<HTMLElement>('.result-table__fork')!);
};

describe('развилка по итогу вызова — с фишки результата', () => {
  beforeEach(() => { cleanup(); try { localStorage.clear(); } catch { return; } });
  afterEach(() => { cleanup(); });

  it('у вызова с итогами: ставит блок сразу после вызова, даёт шагу имя по названию эффекта, «Если» отдельной строкой', () => {
    start([{ type: 'emit', effect: 'бросок' }]);
    const card = () => stepCard(/^1 · /);
    expect(within(card()).has('в «Если»')).toBe(false);
    ifBy(card(), 'попадание / промах');
    expect(steps()).toEqual([
      { type: 'emit', effect: 'бросок', id: 'brosok_ataki', label: 'бросок атаки' },
      { type: 'branch', if: { expr: '@brosok_ataki.попал' } },
      { type: 'end' },
    ]);
    expect(document.querySelectorAll('.flow-block')).toHaveLength(1);
    expect(block(0).querySelector('.step-plate--call')).toBeNull();
  });

  it('имя шага, если оно уже есть, не меняется; вставка идёт после вызова, а не в конец', () => {
    start([{ id: 'атака', type: 'emit', effect: 'бросок' }, { type: 'stop' }]);
    ifBy(stepCard(/^1 · /), 'попадание / промах');
    expect(steps().map(step => step.type)).toEqual(['emit', 'branch', 'end', 'stop']);
    expect(steps()[0]!.id).toBe('атака');
    expect(steps()[1]).toEqual({ type: 'branch', if: { expr: '@атака.попал' } });
  });

  it('итог на выбор — по любому из итогов: «крит / не крит» ставит «Если» по криту', () => {
    start([{ id: 'атака', type: 'emit', effect: 'бросок' }]);
    ifBy(stepCard(/^1 · /), 'крит / не крит');
    expect(steps()[1]).toEqual({ type: 'branch', if: { expr: '@атака.крит' } });
  });

  it('у проверки без ступеней — та же кнопка: «Если» по успеху, отдельной строкой', () => {
    start([{ type: 'check', value: { expr: '5' }, versus: { expr: '3' } }]);
    within(stepCard(/^1 · /)).click('+ по итогу');
    expect(steps()).toEqual([
      { type: 'check', value: { expr: '5' }, versus: { expr: '3' }, id: 'proverka', label: 'проверка' },
      { type: 'branch', if: { expr: '@proverka.success' } },
      { type: 'end' },
    ]);
    expect(headOf(block(0)).textContent).toContain('по итогу');
  });

  it('у вызова без итогов нет ни «+ по итогу», ни «в «Если»»', () => {
    start([{ type: 'emit', effect: 'простой' }]);
    expect(within(stepCard(/^1 · /)).has('+ по итогу')).toBe(false);
    expect(within(stepCard(/^1 · /)).has('в «Если»')).toBe(false);
  });
});

describe('строка «Если» по вызову', () => {
  beforeEach(() => { cleanup(); try { localStorage.clear(); } catch { return; } });
  afterEach(() => { cleanup(); });

  const called = () => [{ id: 'атака', type: 'emit', effect: 'бросок' }, { type: 'branch', if: { expr: '@атака.попал' } }, { type: 'end' }];

  it('вызов и «Если» после него — две строки, у «Если» условие словами по итогу вызова', () => {
    start(called());
    expect(document.querySelectorAll('.flow-block')).toHaveLength(1);
    expect(block(0).querySelector('.step-plate--call')).toBeNull();
    const head = headOf(block(0));
    expect(textOf(head.querySelector('.flow-head__word')!)).toBe('Если');
    expect(textOf(head.querySelector('.step-row__title')!)).toMatch(/^по итогу «[^»]+»/);
  });

  it('условие правится в самой строке «Если» и ложится в данные', () => {
    start(called());
    within(headOf(block(0))).when('=@атака.крит');
    expect(steps()[1]).toEqual({ type: 'branch', if: { expr: '@атака.крит' } });
  });
});
