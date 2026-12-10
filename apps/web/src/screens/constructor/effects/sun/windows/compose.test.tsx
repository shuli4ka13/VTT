// @vitest-environment jsdom
import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, within, cleanup } from '@testing-library/react';
import { PLAYABLE_WORLDS } from '@vtt/engine/samples';
import { sunOf } from '@vtt/engine';
import type { System } from '@vtt/schema';
import { layoutOf } from '../layout.ts';
import type { Placed } from '../layout.ts';
import { BubbleWindow } from './index.tsx';
import { useLocale } from '../../../../../store/locale.ts';

const dnd = PLAYABLE_WORLDS[0]!.system as unknown as System;

const placedOf = (effect: string, pick: (one: Placed) => boolean): Placed => {
  const found = layoutOf(sunOf(dnd, effect)!).placed.find(pick);
  if (!found) throw new Error('нет пузыря');
  return found;
};

function show(effectId: string, placed: Placed): void {
  render(<BubbleWindow system={dnd} effectId={effectId} sun={sunOf(dnd, effectId)!} placed={placed} onClose={vi.fn()} onOpenEffect={vi.fn()} onOpenForm={vi.fn()} />);
}

const dialog = (): HTMLElement => screen.getByRole('dialog');
const sectionTitles = (): string[] => [...dialog().querySelectorAll('.sunw__section-title')].map(one => one.textContent ?? '');
const seamBlock = (by: string): HTMLElement => dialog().querySelector<HTMLElement>(`[data-seam="${by}"]`)!;

afterEach(() => { cleanup(); useLocale.getState().setLang('ru'); });

describe('окно шва: состав', () => {
  const placed = (): Placed => placedOf('strike', one => one.what === 'group' && one.group?.role === 'seam' && one.group.items.some(item => item.seam?.by === 'shield'));

  it('заголовок называет привязки, в окне по блоку на каждую, у каждого есть чей, когда, по чему', () => {
    show('strike', placed());
    expect(within(dialog()).getByRole('heading', { level: 2 }).textContent).toMatch(/^Привязка · /);
    const blocks = [...dialog().querySelectorAll<HTMLElement>('[data-seam]')];
    expect(blocks.map(one => one.dataset.seam)).toEqual(expect.arrayContaining(['shield', 'sneak_attack', 'flame_blade', 'attack_show']));
    for (const block of blocks) {
      const text = block.textContent ?? '';
      expect(text).toContain('Чей эффект');
      expect(text).toContain('Когда');
      expect(text).toContain('По чему');
      expect(text).toMatch(/нашла место|места не нашла/);
    }
  });

  it('«до» у «Щита» и «после» у «Показа атаки»', () => {
    show('strike', placed());
    expect(seamBlock('shield').textContent).toContain('Когдадо');
    expect(seamBlock('attack_show').textContent).toContain('Когдапосле');
  });

  it('«решает игрок» только у привязок со спросом: «Щит» и «Скрытая атака» да, «Пламя клинка» и «Показ атаки» нет', () => {
    show('strike', placed());
    expect(seamBlock('shield').textContent).toContain('решает игрок');
    expect(seamBlock('sneak_attack').textContent).toContain('решает игрок');
    expect(seamBlock('flame_blade').textContent).not.toContain('решает игрок');
    expect(seamBlock('attack_show').textContent).not.toContain('решает игрок');
  });

  it('«можно кнопкой» только у «Щита», условие у всех записано словами без знака @', () => {
    show('strike', placed());
    expect(seamBlock('shield').textContent).toContain('можно кнопкой');
    expect(seamBlock('sneak_attack').textContent).not.toContain('можно кнопкой');
    for (const block of dialog().querySelectorAll<HTMLElement>('[data-seam]')) {
      expect(block.textContent).toContain('Условие');
      expect(block.textContent).not.toMatch(/@/);
    }
  });
});

describe('окно «спросить стол»: состав', () => {
  const asked = (): Placed => placedOf('strike', one => one.what === 'ray' && one.ray?.label === 'в дальности');

  it('шаг-вопрос называет вид «спросить стол» и стадию, показывает «Спросить» и вход, который читает', () => {
    show('strike', asked());
    expect(within(dialog()).getByRole('heading', { level: 2 }).textContent).toBe('Шаг 5 · в дальности');
    expect(dialog().textContent).toContain('спросить стол');
    expect(sectionTitles()).toEqual(expect.arrayContaining(['Что делает', 'Из чего состоит']));
    expect(dialog().textContent).toContain('Спросить');
    expect(dialog().textContent).toContain('Кто действует');
  });

  it('у вопроса нет условия, а у следующего шага-остановки по ответу условие есть', () => {
    show('strike', asked());
    expect(dialog().textContent).not.toContain('Условие');
    cleanup();
    show('strike', placedOf('strike', one => one.what === 'ray' && one.ray?.label === 'цель вне дальности'));
    expect(dialog().textContent).toContain('Условие: не «в дальности»');
  });

  it('вопрос не обещает вмешательств и не содержит латинских ключей', () => {
    show('strike', asked());
    expect(sectionTitles()).not.toContain('Кто вмешается');
    expect(dialog().textContent).not.toMatch(/v_dalnosti|deystvuyuschiy|@/);
  });
});
