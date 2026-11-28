// @vitest-environment jsdom
import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest';
import { render, screen, fireEvent, cleanup } from '@testing-library/react';
import { SAMPLE_WORLDS } from '@vtt/engine/samples';
import { sunOf } from '@vtt/engine';
import type { System } from '@vtt/schema';
import { SunDock } from './index.tsx';
import { RayBody } from '../windows/ray-body.tsx';
import { load } from '../../../../../testing/round-trip.tsx';
import { forbiddenKeys, leaks, shownText } from '../../../../../testing/no-keys.tsx';

const world = SAMPLE_WORLDS[0]!;
const dnd = world.system as unknown as System;

function says(effectId: string, system: System = dnd) {
  const calls = { onOpenEffect: vi.fn(), onOpenForm: vi.fn(), onSelect: vi.fn() };
  const sun = sunOf(system, effectId)!;
  render(<SunDock system={system} effectId={effectId} sun={sun} {...calls} />);
  fireEvent.click(screen.getByRole('tab', { name: 'Словами' }));
  return { calls, sun };
}

const lines = (): HTMLElement[] => [...document.querySelectorAll<HTMLElement>('.sundock__line')];

beforeEach(() => { load(structuredClone(world), {}); });
afterEach(() => { cleanup(); });

describe('вкладка «Словами»', () => {
  it('она между «Пробой» и «Проблемами»', () => {
    says('strike');
    const names = screen.getAllByRole('tab').map(one => one.textContent);
    expect(names[0]).toBe('Проба');
    expect(names[1]).toBe('Словами');
    expect(names[2]).toMatch(/^Проблемы/);
  });

  it('«Атака»: строка на каждый луч, слова шага те же, что в окне шага', () => {
    const { sun } = says('strike');
    expect(lines()).toHaveLength(sun.rays.length);
    for (const ray of sun.rays) {
      const line = document.querySelector<HTMLElement>(`[data-ray="${ray.key}"]`)!;
      expect(line.textContent).toContain(ray.label);
      const win = document.createElement('div');
      document.body.appendChild(win);
      const { container, unmount } = render(<RayBody system={dnd} effectId="strike" sun={sun} ray={ray} onOpenEffect={() => undefined} />, { container: win });
      const inWindow = container.querySelector('.sunw__words')?.textContent ?? null;
      const inLine = line.querySelector('.sunw__words')?.textContent ?? null;
      expect(inLine).toBe(inWindow);
      unmount();
      win.remove();
    }
  });

  it('вложенный луч сдвинут под своим «Если»', () => {
    const { sun } = says('strike');
    const inner = sun.rays.find(ray => ray.under)!;
    const outer = sun.rays.find(ray => !ray.under)!;
    const shift = (key: string) => document.querySelector<HTMLElement>(`[data-ray="${key}"]`)!.style.marginLeft;
    expect(shift(inner.key)).not.toBe(shift(outer.key));
  });

  it('«Щит»: есть «когда», «только если», «решает»; блоки «когда» разделены', () => {
    const { sun } = says('shield');
    const parts = sun.rays.map(ray => ray.span?.part);
    for (const part of ['handler-on', 'handler-if', 'handler-confirm']) expect(parts).toContain(part);
    const text = screen.getByRole('tabpanel').textContent ?? '';
    expect(text).toContain('только если');
    expect(text).toContain('решает игрок');
    expect(document.querySelectorAll('.sundock__line--apart').length).toBe(1);
  });

  it('у эффекта с правками «пока» — строка на каждую правку', () => {
    const { sun } = says('frightened');
    const ray = sun.rays.find(one => one.span?.part === 'modifiers')!;
    const count = dnd.effects.frightened!.modifiers!.length;
    expect(document.querySelector(`[data-ray="${ray.key}"]`)!.querySelectorAll('.sundock__mods li')).toHaveLength(count);
  });

  it('нажатие на строку зовёт onSelect с ключом луча', () => {
    const { calls, sun } = says('strike');
    const ray = sun.rays[2]!;
    fireEvent.click(document.querySelector(`[data-ray="${ray.key}"] button`)!);
    expect(calls.onSelect).toHaveBeenCalledWith(ray.key);
  });

  it('описание автора стоит сверху; у пустого эффекта — «Шагов пока нет»', () => {
    const next = structuredClone(dnd);
    next.effects.plain = { label: 'Пустой', activation: 'manual', steps: [], description: 'Просто так' } as never;
    says('plain', next);
    const text = screen.getByRole('tabpanel').textContent ?? '';
    expect(text).toContain('Просто так');
    expect(text).toContain('Шагов пока нет');
  });

  it('латинских ключей системы во вкладке нет', () => {
    const keys = forbiddenKeys(world);
    for (const id of ['strike', 'shield', 'blessed', 'mage_armored', 'frightened']) {
      says(id);
      expect(leaks(shownText(document.querySelector('.sundock')!), keys)).toEqual([]);
      cleanup();
    }
  });
});
