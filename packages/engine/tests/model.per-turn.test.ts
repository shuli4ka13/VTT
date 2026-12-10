import { describe, it, expect } from 'vitest';
import { SAMPLE_WORLDS } from '../src/model/systems.ts';
import { flattenSystem } from '../src/model/inherit.ts';
import { withLibrary } from '../src/model/owned.ts';
import { turnMarks, turnSpent } from '../src/model/per-turn.ts';
import { lintSystem } from '../src/model/lint.ts';
import { renameLayoutColumn, renameLayoutRow, renameLayoutTable } from '../src/model/layout.ts';
import { calc, newPass } from '../src/engine/calc.ts';
import { exchange } from './play.ts';
import { authorize } from '../src/core/authorize.ts';
import type { System, Sheet, Compendium } from '../src/model/types.ts';

const dnd = (SAMPLE_WORLDS as { system: System; compendium: Compendium; sheets: Sheet[] }[])[0]!;
const system = flattenSystem(dnd.system);
const book = withLibrary(system, dnd.compendium);

const leftOf = (sheets: readonly Sheet[], id: string) => {
  const sheet = sheets.find(one => one.id === id)!;
  const pass = newPass(system, sheet, { compendium: book, shared: sheets });
  return turnSpent(system, tag => calc(system, sheet, tag, pass));
};

describe('полоса хода: что потрачено', () => {
  it('образец D&D объявляет четыре строки в порядке таблицы — стол не знает их слов', () => {
    expect(turnMarks(system)).toEqual([
      { key: 'deystvie', label: 'Действие', tag: 'turn.deystvie.left' },
      { key: 'bonusnoe', label: 'Бонусное действие', tag: 'turn.bonusnoe.left' },
      { key: 'reakciya', label: 'Реакция', tag: 'turn.reakciya.left' },
      { key: 'peremeschenie', label: 'Перемещение', tag: 'turn.peremeschenie.left' },
    ]);
    expect(turnMarks({ ...system, perTurn: undefined } as System)).toEqual([]);
  });

  it('в бою после атаки «Действие» потрачено, остальное — нет; до атаки не потрачено ничего', () => {
    const clock = { round: 1, order: ['arven', 'ogre'], active: 'arven' };
    expect(leftOf(dnd.sheets, 'arven').map(one => one.spent)).toEqual([false, false, false, false]);
    const out = exchange({ system, compendium: book, sheets: dnd.sheets, clock, die: (sides: number) => (sides === 20 ? 17 : 4), actionId: 'longsword:0', fromId: 'arven', toId: 'ogre' } as never);
    const after = leftOf(out.sheets, 'arven');
    expect(after.map(one => [one.label, one.spent])).toEqual([['Действие', true], ['Бонусное действие', false], ['Реакция', false], ['Перемещение', false]]);
    expect(after[3]!.left, 'перемещение — скорость листа').toBe(30);
    expect(after[0]!.left).toBe(0);
  });

  it('отметку вручную ставит ведущий всегда, игрок — только при плате «на доверии»; обычные поля листа этим не задеты', () => {
    const members = [{ userId: 'gm', role: 'gm' as const, sheetId: null }, { userId: 'a', role: 'player' as const, sheetId: 'arven' }];
    const mark = { kind: 'world' as const, op: { op: 'shift' as const, sheetId: 'arven', tag: 'turn.deystvie.left', by: -1 } };
    const room = (payment?: 'trust' | 'strict') => ({ system, sheets: dnd.sheets, members, ...(payment ? { payment } : {}) });
    expect(authorize(room(), 'gm', mark)).toBeNull();
    expect(authorize(room('strict'), 'gm', mark)).toBeNull();
    expect(authorize(room('trust'), 'a', mark)).toBeNull();
    expect(authorize(room('strict'), 'a', mark)).toMatch(/отмечает ведущий/);
    expect(authorize(room(), 'a', mark)).toMatch(/отмечает ведущий/);
    expect(authorize(room('strict'), 'a', { kind: 'world', op: { op: 'shift', sheetId: 'arven', tag: 'hp_current', by: -1 } })).toBeNull();
    expect(authorize({ ...room(), solo: true, members: [members[1]!] }, 'a', mark), 'на листе без стола владелец отмечает сам').toBeNull();
  });

  it('«Проблемы» ловят неверное объявление; переименование таблицы, колонки и строки объявление не рвёт', () => {
    const errors = (perTurn: unknown) => lintSystem({ ...system, perTurn } as System).filter(p => p.level === 'error' && /полоса хода/.test(p.text)).map(p => p.text);
    expect(errors(system.perTurn)).toEqual([]);
    expect(errors({ table: 'nope', left: 'left', rows: ['deystvie'] })).toEqual([expect.stringMatching(/таблицы «nope»/)]);
    expect(errors({ table: 'turn', left: 'nope', rows: ['deystvie'] })).toEqual([expect.stringMatching(/нет колонки «nope»/)]);
    expect(errors({ table: 'turn', left: 'none', rows: ['deystvie'] })).toEqual([expect.stringMatching(/не число/)]);
    expect(errors({ table: 'turn', left: 'left', rows: ['deystvie', 'ghost'] })).toEqual([expect.stringMatching(/нет строки «ghost»/)]);
    expect(errors({ table: 'list', left: 'level', rows: ['x'] })).toEqual([expect.stringMatching(/таблицей листа со строками/)]);
    const draft = { perTurn: { table: 'turn', left: 'left', rows: ['deystvie', 'reakciya'] }, blocks: [], tables: {} } as unknown as System;
    renameLayoutColumn(draft, 'turn', 'left', 'rest');
    renameLayoutRow(draft, 'turn', 'reakciya', 'otvet');
    renameLayoutTable(draft, 'turn', 'per_turn');
    expect(draft.perTurn).toEqual({ table: 'per_turn', left: 'rest', rows: ['deystvie', 'otvet'] });
  });
});
