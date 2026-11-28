// @vitest-environment jsdom
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { render, screen, fireEvent, cleanup, within } from '@testing-library/react';
import { SAMPLE_WORLDS, SAMPLE_SYSTEMS } from '@vtt/engine/samples';
import { sunOf } from '@vtt/engine';
import type { Effect } from '@vtt/schema';
import { useLocale } from '../../store/locale.ts';
import { useWorld, emptySystem } from '../../store/world.ts';
import { load } from '../../testing/round-trip.tsx';
import { forbiddenKeys, leaks, shownText } from '../../testing/no-keys.tsx';
import { CoreSet } from './core-set.tsx';
import { DonorPalette } from './donors.tsx';
import { Palette } from './effects/sun/edit/palette.tsx';
import type { SunEdit } from './effects/sun/edit/use-sun-edit.ts';

const dnd = SAMPLE_WORLDS.find(world => world.system.name === 'D&D 5e')!;
const donorSystem = SAMPLE_SYSTEMS.find(system => system.id === 'dnd5e')!;

const rowOf = (label: string): HTMLElement => {
  const row = [...document.querySelectorAll<HTMLElement>('.core-set__row')].find(node => node.textContent?.includes(`◆ ${label}`));
  if (!row) throw new Error(label);
  return row;
};

const confirm = (label: string, word: string): void => {
  fireEvent.click(within(rowOf(label)).getByText(word));
  fireEvent.click(rowOf(label).querySelector<HTMLElement>('.danger-confirm .btn--danger')!);
};

const openSet = (): void => {
  render(<CoreSet open onClose={() => {}} />);
};

const labelOfEffect = (key: string): string => dnd.system.effects![key]!.label!;

describe('окно «Набор ядра»', () => {
  beforeEach(() => { localStorage.clear(); useLocale.getState().setLang('ru'); load(structuredClone(dnd), {}); });
  afterEach(() => cleanup());

  it('куски D&D включены, остальные в «Ещё не взято», латинских ключей нет', () => {
    openSet();
    for (const label of ['Характеристики к20', 'Урон и сопротивления', 'Спасброски от смерти']) {
      expect(within(rowOf(label)).getByText('включён')).toBeTruthy();
    }
    const rest = rowOf('Навыки RED');
    expect(rest.closest('details')?.textContent).toContain('Ещё не взято');
    expect(within(rest).getByText('взять')).toBeTruthy();
    expect(leaks(shownText(document.body), forbiddenKeys(dnd))).toEqual([]);
  });

  it('выключение показывает план, подтверждается и возвращается', () => {
    openSet();
    const row = rowOf('Спасброски от смерти');
    fireEvent.click(within(row).getByText('выключить'));
    expect(within(rowOf('Спасброски от смерти')).getByText('Уйдёт:')).toBeTruthy();
    expect(rowOf('Спасброски от смерти').textContent).toContain('Подъём');
    expect(rowOf('Спасброски от смерти').textContent).toContain('В системе ничего не сломается');
    expect(rowOf('Спасброски от смерти').textContent).toContain('Состояния D&D');

    confirm('Спасброски от смерти', 'Выключить');
    expect(useWorld.getState().system.effects.wake).toBeUndefined();
    expect(within(rowOf('Спасброски от смерти')).getByText('выключен')).toBeTruthy();

    fireEvent.click(within(rowOf('Спасброски от смерти')).getByText('вернуть'));
    expect(useWorld.getState().system.effects.wake).toBeTruthy();
  });

  it('изменённый автором эффект делает кусок «изменён», и его можно вернуть к исходному', () => {
    const system = structuredClone(useWorld.getState().system);
    system.effects.damage = { ...system.effects.damage!, description: 'моё описание' } as Effect;
    useWorld.setState({ system });
    openSet();
    const row = rowOf('Урон и сопротивления');
    expect(within(row).getByText('изменён')).toBeTruthy();
    expect(row).toBeTruthy();
    confirm('Урон и сопротивления', 'вернуть к исходному');
    expect(useWorld.getState().system.effects.damage!.description).toBe(donorSystem.effects.damage!.description);
  });
});

describe('палитра пузырей: значок набора', () => {
  const press = (system: typeof dnd.system) => {
    useWorld.setState({ system });
    const effect = system.effects!.mine as Effect;
    const sun = sunOf(system, 'mine')!;
    const edit: SunEdit = () => {};
    return render(
      <Palette system={system} sun={sun} effectId="mine" effect={effect} ray={null} mode="whole" edit={edit} onSelect={vi.fn()} collapsed={false} onToggle={() => {}} />,
    );
  };
  const withMine = () => {
    const system = structuredClone(dnd.system);
    system.effects.mine = { label: 'Мой удар', activation: 'manual', steps: [] } as unknown as Effect;
    system.effects.myself = { label: 'Моё состояние', activation: 'passive', steps: [] } as unknown as Effect;
    return system;
  };

  beforeEach(() => { localStorage.clear(); useLocale.getState().setLang('ru'); load(structuredClone(dnd), {}); });
  afterEach(() => cleanup());

  it('у эффекта набора есть ромб, у своего нет, после выключения куска эффекта нет', () => {
    const view = press(withMine());
    const chips = [...view.container.querySelectorAll<HTMLElement>('.sun-pill')].map(node => node.textContent ?? '');
    expect(chips).toContain(`◆ ${labelOfEffect('damage')}`);
    expect(chips).toContain('Моё состояние');
    expect(chips.some(text => text === 'Мой удар' || text.includes('◆ Мой'))).toBe(false);
    fireEvent.change(view.container.querySelector('input[type="search"]')!, { target: { value: labelOfEffect('damage').slice(0, 3).toLowerCase() } });
    expect([...view.container.querySelectorAll('.sun-pill')].some(node => node.textContent?.startsWith('◆'))).toBe(true);
    cleanup();

    const after = withMine();
    const dropped = structuredClone(after);
    delete dropped.effects.damage;
    const view2 = press(dropped);
    expect([...view2.container.querySelectorAll('.sun-pill')].some(node => node.textContent === `◆ ${labelOfEffect('damage')}`)).toBe(false);
  });
});

describe('«Готовое» записывает кусок', () => {
  beforeEach(() => { localStorage.clear(); useLocale.getState().setLang('ru'); useWorld.setState(state => ({ ...state, system: emptySystem() })); });
  afterEach(() => cleanup());

  it('нажатие куска заводит system.pieces', () => {
    render(<DonorPalette kind="effects" />);
    fireEvent.click(screen.getAllByText('Характеристики к20')[0]!);
    expect(useWorld.getState().system.pieces?.some(entry => entry.id === 'd20-abilities')).toBe(true);
  });
});
