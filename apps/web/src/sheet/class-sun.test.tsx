// @vitest-environment jsdom
import { describe, it, expect, afterEach } from 'vitest';
import { render, cleanup, within } from '@testing-library/react';
import { SAMPLE_WORLDS } from '@vtt/engine/samples';
import { ClassSun } from './class-sun.tsx';

const world = SAMPLE_WORLDS.find(one => one.system.name === 'D&D 5e')!;
const row = world.system.tables!.classes!.rows!.find(one => one.value === 'plut')!;

describe('солнце класса', () => {
  afterEach(cleanup);

  it('двадцать лучей; на третьем у плута — выбор подклассов', () => {
    render(<ClassSun system={world.system} compendium={world.compendium} row={row} onClose={() => undefined} />);
    const rays = document.querySelectorAll<HTMLElement>('.class-sun__ray');
    expect(rays).toHaveLength(20);
    expect(within(rays[2]!).getByText('выбор: Подкласс плута')).toBeTruthy();
    expect(within(rays[0]!).getByText('Скрытая атака')).toBeTruthy();
    expect(document.querySelectorAll('.class-sun__ray.is-on')).toHaveLength(0);
  });

  it('с листа пройденные уровни подсвечены', () => {
    render(<ClassSun system={world.system} compendium={world.compendium} row={row} reached={3} onClose={() => undefined} />);
    const lit = [...document.querySelectorAll<HTMLElement>('.class-sun__ray.is-on')].map(node => node.dataset.level);
    expect(lit).toEqual(['1', '2', '3']);
  });
});
