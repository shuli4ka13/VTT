// @vitest-environment jsdom
import { describe, it, expect, afterEach } from 'vitest';
import { render, cleanup, fireEvent } from '@testing-library/react';
import { SAMPLE_WORLDS } from '@vtt/engine/samples';
import type { System } from '@vtt/schema';
import { useWorld } from '../../../store/world.ts';
import { openAll } from '../../../testing/render-open.tsx';
import { EffectsTab } from './effects-tab.tsx';

const open = (systemId: string, effect: string, tune?: (system: System) => void) => {
  const world = structuredClone(SAMPLE_WORLDS.find(one => one.system.id === systemId)!);
  tune?.(world.system as System);
  useWorld.setState(state => ({
    ...state, system: world.system as System, compendium: world.compendium,
    activeEffectId: effect, activeFieldTag: null, activeRecordKind: null, activeSheetKind: null,
  }));
  render(<EffectsTab />);
  openAll();
};

const text = (el: Element) => (el.textContent ?? '').replace(/\s+/g, ' ');

const heads = (): string[] => [...document.querySelectorAll<HTMLElement>('.flow-block > .flow-block__part > .flow-head')]
  .map(head => text(head.querySelector('.flow-head__word') ?? head) + ' ' + text(head.querySelector('.step-row__title') ?? head));

describe('«Если» по значениям — обычные строки «Если» и «Иначе, если»', () => {
  afterEach(cleanup);

  it('ступени проверки: каждая рука — строка с условием словами, шапки «По …» нет', () => {
    open('blades', 'risky_action');
    const all = heads();
    expect(all.some(one => /^Если «бросок»: ступень = «успех с последствием»/.test(one))).toBe(true);
    expect(all.some(one => /^Иначе иначе если: «бросок»: ступень = «провал»/.test(one))).toBe(true);
    expect(document.body.textContent).not.toContain('ступени «бросок»');
    expect([...document.querySelectorAll('.flow-head__word')].some(word => /(^|· )По$/.test(word.textContent ?? ''))).toBe(false);
    expect(document.querySelector('.flow-block__foot')).toBeNull();
  });

  it('вход-выбор: «Призвать духа» — руки по видам духов строками «Иначе, если»', () => {
    open('shadowrun6', 'summon_spirit', system => {
      const steps = system.effects.summon_spirit!.steps!;
      const kinds = ['воздуха', 'земли', 'предков'];
      steps.splice(10, 0, ...kinds.flatMap((kind, i) => [
        { type: i === 0 ? 'branch' : 'orElse', if: { expr: `@kind == "${kind}"` } },
        { type: 'apply', target: { expr: '@цель.services' }, direction: 'set', value: { expr: '1' } },
      ] as never[]), { type: 'end' } as never);
    });
    const spirits = heads().join(' | ');
    expect(spirits).toContain('«воздуха»');
    expect(spirits).toContain('Иначе иначе если: ');
    expect(spirits).toContain('«предков»');
  }, 60_000);

  it('поле листа: «Удар льда» — руки по типам льда', () => {
    open('shadowrun6', 'ic_attack', system => {
      const steps = system.effects.ic_attack!.steps!;
      const kinds = ['взрывной', 'искрящий', 'чёрный'];
      steps.splice(6, steps.length - 6, ...kinds.flatMap((kind, i) => [
        { type: i === 0 ? 'branch' : 'orElse', if: { expr: `@deystvuyuschiy.ic_kind == "${kind}"` } },
        { type: 'status', effect: 'link_lock', to: { expr: '@cel' } },
      ] as never[]), { type: 'end' } as never);
    });
    expect(heads().join(' | ')).toContain('«чёрный»');
  }, 60_000);

  it('итог вызова-выбора: фишка «кто ведёт» ставит «Если» по «сам» и остальные значения доступны как «+ иначе, если»', () => {
    open('shadowrun6', 'drive_check');
    const before = heads().length;
    const chip = [...document.querySelectorAll<HTMLElement>('.result-chip')].find(one => one.querySelector('.result-chip__label')?.textContent === 'кто ведёт')!;
    fireEvent.click(chip.querySelector<HTMLElement>('.result-chip__face')!);
    fireEvent.click([...chip.querySelectorAll<HTMLElement>('.result-table__fork')].find(one => (one.textContent ?? '').includes('сам · водитель · захват'))!);
    const steps = useWorld.getState().system.effects.drive_check!.steps!;
    expect(steps.some(step => (step as { if?: { expr?: string } }).if?.expr === '@rezhim.kto == "zahvat"')).toBe(true);
    expect(heads().length - before).toBe(3);
    expect(heads().filter(one => one.startsWith('Иначе иначе если')).length).toBeGreaterThanOrEqual(2);
  }, 60_000);
});
