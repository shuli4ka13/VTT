import { describe, it, expect } from 'vitest';
import { SAMPLE_WORLDS } from '@vtt/engine/samples';
import { availableActions } from '@vtt/engine';
import type { Compendium, Sheet, System } from '@vtt/schema';
import { groupActions } from './action-groups.ts';

const wanted = ['D&D 5e', 'Shadowrun', 'Blades'];

describe('группы действий: по происхождению, не больше трёх', () => {
  for (const world of SAMPLE_WORLDS) {
    const name = world.system.name;
    if (!wanted.some(part => name.includes(part))) continue;
    it(`${name}: у каждого листа не больше трёх групп, действие ровно в одной`, () => {
      const system = world.system as unknown as System;
      const compendium = world.compendium as unknown as Compendium;
      const sheets = ((world as unknown as { sheets?: Sheet[] }).sheets ?? []);
      expect(sheets.length).toBeGreaterThan(0);
      let seen = 0;
      for (const sheet of sheets) {
        const all = availableActions(sheet, { system, compendium });
        const groups = groupActions(system, all);
        expect(groups.length).toBeLessThanOrEqual(3);
        expect(groups.map(group => group.key)).toEqual(['gear', 'skills', 'common'].filter(key => groups.some(group => group.key === key)));
        const ids = groups.flatMap(group => group.actions.map(action => action.id));
        expect(ids.sort()).toEqual(all.map(action => action.id).sort());
        expect(new Set(ids).size).toBe(ids.length);
        for (const group of groups) expect(group.actions.length).toBeGreaterThan(0);
        seen += all.length;
      }
      expect(seen).toBeGreaterThan(0);
    });
  }

  it('выданное — «Общие», кнопка висящего эффекта — «Умения»', () => {
    const system = { id: 'x', name: 'x', tables: {}, effects: {} } as unknown as System;
    const groups = groupActions(system, [
      { id: '+ход', label: 'Ход' },
      { id: '!щит', label: 'Щит', manual: 'щит' },
    ] as unknown as Parameters<typeof groupActions>[1]);
    expect(groups.map(group => [group.key, group.actions.map(action => action.id)])).toEqual([['skills', ['!щит']], ['common', ['+ход']]]);
  });
});
