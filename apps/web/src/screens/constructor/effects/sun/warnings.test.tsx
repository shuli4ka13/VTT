// @vitest-environment jsdom
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { render, screen, fireEvent, cleanup } from '@testing-library/react';
import { SAMPLE_WORLDS } from '@vtt/engine/samples';
import type { System } from '@vtt/schema';
import { EffectsTab } from '../effects-tab.tsx';
import { callMap } from '../call-map.ts';
import { useEffectView } from '../../../../store/effect-view.ts';
import { useLocale } from '../../../../store/locale.ts';
import { load } from '../../../../testing/round-trip.tsx';
import { englishWorld, russianIn } from '../../../../testing/english.tsx';
import { shownText } from '../../../../testing/no-keys.tsx';

vi.setConfig({ testTimeout: 30_000 });

const dnd = SAMPLE_WORLDS.find(world => world.system.name === 'D&D 5e')!;
const system = dnd.system as unknown as System;

const note = (): HTMLElement | null => document.querySelector<HTMLElement>('.sun-shared');

function open(effect: string, world = structuredClone(dnd), trail: string[] = []): void {
  load(world, { activeTab: 'effects', activeEffectId: effect });
  useEffectView.setState({ view: 'sun', trail });
  render(<EffectsTab />);
}

describe('предупреждение: правка меняет эффект везде, где он вызван', () => {
  beforeEach(() => { localStorage.clear(); useLocale.getState().setLang('ru'); });
  afterEach(() => { cleanup(); useEffectView.setState({ view: 'form', trail: [] }); });

  it('у эффекта, который вызывают другие, названо число эффектов, где он вызван', () => {
    const count = callMap(system, 'attack_roll').usedBy.length;
    expect(count).toBeGreaterThan(0);
    open('attack_roll');
    expect(note()!.textContent).toMatch(/Правка здесь меняет эффект везде, где он вызван: сейчас в \d+ эффект/);
    expect(note()!.textContent).toContain(String(count));
  });

  it('у эффекта, который никто не вызывает и в который не заходили, предупреждения нет', () => {
    const lonely = Object.keys(system.effects!).find(key => callMap(system, key).usedBy.length === 0)!;
    open(lonely);
    expect(note()).toBeNull();
  });

  it('если зашли в эффект из другого, предупреждение есть даже без счёта', () => {
    const lonely = Object.keys(system.effects!).find(key => callMap(system, key).usedBy.length === 0)!;
    open(lonely, structuredClone(dnd), ['strike']);
    expect(note()!.textContent).toBe('Правка здесь меняет эффект везде, где он вызван.');
  });

  it('при английском интерфейсе предупреждение не русское', () => {
    load(englishWorld(structuredClone(dnd)), { activeTab: 'effects', activeEffectId: 'attack_roll' });
    useLocale.getState().setLang('en');
    useEffectView.setState({ view: 'sun', trail: [] });
    render(<EffectsTab />);
    expect(note()!.textContent).toMatch(/everywhere it is called/);
    expect(russianIn(shownText(note()!))).toEqual([]);
  });
});

describe('луч читает результат из более позднего луча', () => {
  beforeEach(() => { localStorage.clear(); useLocale.getState().setLang('ru'); });
  afterEach(() => { cleanup(); useEffectView.setState({ view: 'form', trail: [] }); });

  const lowered = () => {
    const world = structuredClone(dnd);
    const steps = world.system.effects!.strike!.steps!;
    const at = steps.findIndex(step => (step as { id?: string }).id === 'brosok');
    steps.push(...steps.splice(at, 1));
    return world;
  };

  it('в образце «Атака» ни один луч не помечен', () => {
    open('strike');
    expect(document.querySelector('.sun-bubble--late')).toBeNull();
  });

  it('когда бросок опущен вниз, лучи, читающие «попал», помечены, подпись и подсказка говорят словами, что и откуда', () => {
    open('strike', lowered());
    const marked = [...document.querySelectorAll<HTMLElement>('.sun-bubble--late')];
    expect(marked.length).toBeGreaterThan(0);
    for (const one of marked) {
      expect(one.getAttribute('aria-label')).toContain('читает раньше времени');
      expect(one.title).toMatch(/Читает «бросок» раньше времени: его считает луч \d+ «бросок», он ниже/);
    }
  });

  it('в боковой справке выбранного луча то же предупреждение', () => {
    open('strike', lowered());
    fireEvent.click(document.querySelector<HTMLElement>('.sun-bubble--late')!);
    expect(document.querySelector('.sun-late')!.textContent).toMatch(/Читает «бросок» раньше времени/);
  });

  it('на английском пометка не русская', () => {
    const world = englishWorld(lowered());
    load(world, { activeTab: 'effects', activeEffectId: 'strike' });
    useLocale.getState().setLang('en');
    useEffectView.setState({ view: 'sun', trail: [] });
    render(<EffectsTab />);
    const marked = document.querySelector<HTMLElement>('.sun-bubble--late');
    expect(marked).toBeTruthy();
    expect(marked!.getAttribute('aria-label')).toContain('reads too early');
  });
});
