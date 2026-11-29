// @vitest-environment jsdom
import { describe, it, expect, afterEach, beforeEach } from 'vitest';
import { render, screen, fireEvent, cleanup } from '@testing-library/react';
import { SAMPLE_WORLDS } from '@vtt/engine/samples';
import type { System } from '@vtt/schema';
import { useWorld } from '../../../store/world.ts';
import { openAll } from '../../../testing/render-open.tsx';
import { pickCombo } from '../../../testing/cards.ts';
import { GrowEditor } from './grow-editor.tsx';

const world = SAMPLE_WORLDS.find(one => one.system.name === 'D&D 5e')!;
const at = () => world.system.tables!.classes!.rows!.findIndex(row => row.value === 'plut');

function Live() {
  const system = useWorld(state => state.system) as System;
  const edit = (change: (draft: never) => void) => useWorld.getState().editSystem(draft => {
    const target = draft.tables?.classes;
    if (target) (change as (table: unknown) => void)(target);
  });
  const index = at();
  return <GrowEditor row={system.tables!.classes!.rows![index]!} at={index} system={system} edit={edit} />;
}

const grow = () => useWorld.getState().system.tables!.classes!.rows![at()]!.grow!;

describe('конструктор: «Развитие» строки класса', () => {
  beforeEach(() => {
    useWorld.setState(state => ({ ...state, system: structuredClone(world.system), compendium: structuredClone(world.compendium) }));
  });
  afterEach(cleanup);

  it('добавляет ступень и выдачу, лишнего не пишет', () => {
    render(<Live />);
    openAll();
    const before = grow().length;
    fireEvent.click(screen.getByText('+ ступень'));
    expect(grow()).toHaveLength(before + 1);
    expect(grow().at(-1)).toEqual({ at: 4 });
    const combos = [...document.querySelectorAll<HTMLElement>('.combo--add [role="combobox"]')];
    pickCombo(combos.at(-1)!, 'record:feature_sneak');
    expect(grow().at(-1)).toEqual({ at: 4, gives: [{ record: 'feature_sneak' }] });
  });

  it('выбор получает латинский ключ и не пишет «сколько: 1»', () => {
    render(<Live />);
    openAll();
    fireEvent.click(screen.getAllByText('+ выбор')[0]!);
    const made = grow()[0]!.picks!.at(-1)!;
    expect(made.key).toMatch(/^[a-z][a-z0-9_]*$/);
    expect(made.label).toBe('Выбор');
    expect('count' in made).toBe(false);
  });

  it('холостые правки образец не меняют', () => {
    render(<Live />);
    openAll();
    const was = structuredClone(world.system.tables!.classes!.rows![at()]);
    for (const input of document.querySelectorAll<HTMLInputElement>('input:not([role="combobox"])')) {
      fireEvent.change(input, { target: { value: input.value } });
      fireEvent.blur(input);
    }
    expect(useWorld.getState().system.tables!.classes!.rows![at()]).toEqual(was);
  });
});
