import { describe, it, expect } from 'vitest';
import { perform } from '../src/core/perform.ts';
import { authorize } from '../src/core/authorize.ts';
import { makeable, makerOf } from '../src/model/owned.ts';
import type { Room } from '../src/core/authorize.ts';
import type { System, Sheet, Compendium } from '../src/model/types.ts';
import { SAMPLE_SYSTEMS } from '../src/model/systems.ts';

const system = {
  id: 'с', name: 'с', tables: {}, effects: {},
  sheets: {
    герой: { label: 'Герой' },
    чужой: { label: 'Чужой', makes: 'gm' },
    слуга: { label: 'Слуга', extends: 'чужой' },
    спутник: { label: 'Спутник', extends: 'чужой', makes: 'all' },
    desk: { label: 'Стол' },
  },
} as unknown as System;
const bare = { id: 'б', name: 'б', tables: {}, effects: {} } as unknown as System;
const sheet = (id: string, of?: string): Sheet => ({ id, systemId: 'с', name: id, values: {}, has: [], effects: [], ...(of ? { of } : {}) } as Sheet);

const room = (sys: System = system): Room => ({
  system: sys,
  sheets: [sheet('арвен', 'герой'), sheet('desk')],
  members: [
    { userId: 'ведущий', role: 'gm', sheetId: null },
    { userId: 'игрок', role: 'player', sheetId: 'арвен' },
  ],
  clock: null,
});
const make = (of?: string) => ({ kind: 'world' as const, op: { op: 'sheet' as const, name: 'Новый', ...(of ? { of } : {}) } });
const retype = (of: string | null) => ({ kind: 'world' as const, op: { op: 'kind' as const, sheetId: 'арвен', of } });

describe('кто заводит лист типа', () => {
  it('Shadowrun: игрок сам заводит раннера и своих помощников — духа, спрайта, транспорт; остальное — ведущий', () => {
    const shadowrun = SAMPLE_SYSTEMS.find(one => Boolean(one.sheets?.runner))!;
    expect(makeable(shadowrun, false).map(([key]) => key).sort()).toEqual(['runner', 'spirit', 'sprite', 'vehicle']);
  });

  it('признак типа наследуется, наследник может его снять', () => {
    expect(['герой', 'чужой', 'слуга', 'спутник'].map(key => makerOf(system, key))).toEqual(['all', 'gm', 'gm', 'all']);
    expect(makeable(system, false).map(([key]) => key)).toEqual(['герой', 'спутник']);
    expect(makeable(system, true).map(([key]) => key)).toEqual(['герой', 'чужой', 'слуга', 'спутник']);
  });

  it('игрок заводит только разрешённые типы; ведущий — любые', () => {
    expect(authorize(room(), 'игрок', make('герой'))).toBeNull();
    expect(authorize(room(), 'игрок', make('спутник'))).toBeNull();
    expect(authorize(room(), 'игрок', make('чужой'))).toMatch(/заводит ведущий/);
    expect(authorize(room(), 'игрок', make('слуга'))).toMatch(/заводит ведущий/);
    expect(authorize(room(), 'ведущий', make('чужой'))).toBeNull();
  });

  it('лист без типа игрок заводит, только если у системы типов нет', () => {
    expect(authorize(room(), 'игрок', make())).toMatch(/выберите тип листа/);
    expect(authorize(room(bare), 'игрок', make())).toBeNull();
    expect(authorize(room(), 'ведущий', make())).toBeNull();
  });

  it('смена типа своего листа — по тому же правилу', () => {
    expect(authorize(room(), 'игрок', retype('спутник'))).toBeNull();
    expect(authorize(room(), 'игрок', retype('чужой'))).toMatch(/заводит ведущий/);
    expect(authorize(room(), 'игрок', retype(null))).toBeNull();
    expect(authorize(room(), 'ведущий', retype('чужой'))).toBeNull();
    expect(authorize({ ...room(), solo: true }, 'игрок', retype('чужой'))).toBeNull();
  });

  it('тип стола операцией не заводит никто', () => {
    const world = { system, compendium: { records: [] } as unknown as Compendium, clock: null, sheets: [sheet('арвен', 'герой')], die: () => 1, newId: () => 'н' };
    expect(() => perform(world, { op: 'sheet', name: 'Второй стол', of: 'desk' } as never)).toThrow('только у стола комнаты');
    const out = perform(world, { op: 'sheet', name: 'Чужак', of: 'чужой' } as never);
    expect(out.kind === 'done' && out.sheets.at(-1)).toMatchObject({ name: 'Чужак', of: 'чужой' });
  });
});
