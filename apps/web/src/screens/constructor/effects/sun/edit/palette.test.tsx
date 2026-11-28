// @vitest-environment jsdom
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { render, cleanup, fireEvent } from '@testing-library/react';
import { SAMPLE_WORLDS } from '@vtt/engine/samples';
import { sunOf } from '@vtt/engine';
import type { Effect } from '@vtt/schema';
import { useLocale } from '../../../../../store/locale.ts';
import { load } from '../../../../../testing/round-trip.tsx';
import { Palette } from './palette.tsx';
import type { SunEdit } from './use-sun-edit.ts';

const dnd = SAMPLE_WORLDS.find(world => world.system.name === 'D&D 5e')!;

const press = (id: string, effect: Effect): { onSelect: ReturnType<typeof vi.fn>; after: Effect } => {
  load(structuredClone(dnd), {});
  const system = { ...dnd.system, effects: { ...dnd.system.effects, [id]: effect } };
  const sun = sunOf(system, id)!;
  const onSelect = vi.fn();
  let after = effect;
  const edit: SunEdit = change => { after = structuredClone(after); change(after); };
  const view = render(
    <Palette system={system} sun={sun} effectId={id} effect={effect} ray={null} mode="whole" edit={edit} onSelect={onSelect} collapsed={false} onToggle={() => {}} />,
  );
  fireEvent.click(view.container.querySelector('[data-palette="lasts"]')!);
  return { onSelect, after };
};

describe('палитра: срок', () => {
  beforeEach(() => { localStorage.clear(); useLocale.getState().setLang('ru'); });
  afterEach(() => cleanup());

  it('у эффекта без срока нажатие заводит бессрочный срок и выбирает центр', () => {
    const effect = structuredClone(dnd.system.effects!.blessed) as Effect;
    delete effect.duration;
    const { onSelect, after } = press('blessed', effect);
    expect(after.duration).toEqual({ kind: 'permanent' });
    expect(onSelect).toHaveBeenCalledWith(null);
  });

  it('у эффекта со сроком данные не меняются, выбирается луч срока', () => {
    const effect = structuredClone(dnd.system.effects!.raging) as Effect;
    const { onSelect, after } = press('raging', effect);
    expect(after).toEqual(effect);
    expect(onSelect).toHaveBeenCalledWith('lasts');
  });
});
