// @vitest-environment jsdom
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { render, cleanup, fireEvent } from '@testing-library/react';
import { SAMPLE_WORLDS } from '@vtt/engine/samples';
import { sunOf } from '@vtt/engine';
import type { Effect } from '@vtt/schema';
import { useLocale } from '../../../../../store/locale.ts';
import { load } from '../../../../../testing/round-trip.tsx';
import { Palette } from './palette.tsx';

const dnd = SAMPLE_WORLDS.find(world => world.system.name === 'D&D 5e')!;

const zones = (): { core: HTMLElement; mine: HTMLElement } => {
  const all = [...document.querySelectorAll<HTMLElement>('.sun-palette__zone')];
  return { core: all[0]!, mine: all[1]! };
};
const labels = (zone: HTMLElement): string[] => [...zone.querySelectorAll<HTMLElement>('[data-palette]')].map(one => one.textContent ?? '');
const search = (text: string): void => {
  fireEvent.change(document.querySelector<HTMLInputElement>('input[type="search"]')!, { target: { value: text } });
};

function open(): void {
  load(structuredClone(dnd), {});
  const system = dnd.system as never as Parameters<typeof sunOf>[0];
  const effect = dnd.system.effects!.strike as Effect;
  render(
    <Palette
      system={system as never} sun={sunOf(system, 'strike')!} effectId="strike" effect={effect}
      ray={null} mode="whole" edit={() => {}} onSelect={() => {}} collapsed={false} onToggle={() => {}}
    />,
  );
}

describe('палитра: поиск по подписям в обеих зонах', () => {
  beforeEach(() => { localStorage.clear(); useLocale.getState().setLang('ru'); });
  afterEach(() => cleanup());

  it('без запроса заполнены и «Ядро движка», и «Моя система»', () => {
    open();
    const { core, mine } = zones();
    expect(labels(core).length).toBeGreaterThan(3);
    expect(labels(mine).length).toBeGreaterThan(0);
  });

  it('запрос оставляет только подходящие подписи в обеих зонах, регистр не важен', () => {
    open();
    const { core, mine } = zones();
    const own = labels(mine)[0]!;
    const word = own.replace(/^◆ /, '').slice(0, 3).toUpperCase();
    search(word);
    for (const zone of [core, mine]) {
      for (const text of labels(zone)) expect(text.toLowerCase()).toContain(word.toLowerCase());
    }
    expect(labels(mine)).toContain(own);
  });

  it('запрос по шагу ядра очищает «Мою систему», а запрос по своему эффекту — ядро', () => {
    open();
    const { core, mine } = zones();
    const step = labels(core)[0]!;
    const own = labels(mine).find(text => !labels(core).some(one => one.toLowerCase().includes(text.replace(/^◆ /, '').toLowerCase())))!;
    search(step);
    expect(labels(core)).toContain(step);
    expect(labels(mine).every(text => text.toLowerCase().includes(step.toLowerCase()))).toBe(true);
    search(own.replace(/^◆ /, ''));
    expect(labels(mine)).toContain(own);
    expect(labels(core).every(text => text.toLowerCase().includes(own.replace(/^◆ /, '').toLowerCase()))).toBe(true);
  });

  it('запрос, которого нет нигде, показывает «ничего не нашлось»', () => {
    open();
    search('ъъъъъ');
    expect(document.querySelectorAll('[data-palette]').length).toBe(0);
    expect(document.querySelector('.sun-palette > p.muted')).toBeTruthy();
  });
});
