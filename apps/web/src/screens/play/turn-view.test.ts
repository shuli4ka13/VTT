import { describe, it, expect } from 'vitest';
import type { RoomState } from '@vtt/schema';
import { turnAudience, inFight, flipBy, shortWord } from './turn-view.ts';

const room = (over: Partial<RoomState> = {}): RoomState => ({
  id: 'r', title: 'Стол',
  system: { id: 'x', name: 'x', effects: {}, perTurn: { table: 'turn', left: 'left', rows: ['a'] }, tables: {
    turn: { shape: 'rows', owner: 'sheet', columns: [{ key: 'left', kind: 'number' }], rows: [{ value: 'a', label: 'Первое', cells: {} }] },
  } },
  compendium: { records: [] },
  sheets: [{ id: 'a', name: 'А', values: {} }, { id: 'b', name: 'Б', values: {} }, { id: 'desk', name: 'Стол', values: {} }],
  members: [{ userId: 'gm', name: 'В', role: 'gm' }, { userId: 'p', name: 'И', role: 'player', sheetId: 'a' }, { userId: 'q', name: 'К', role: 'player', sheetId: 'b' }],
  log: [],
  clock: { round: 1, order: ['b', 'desk', 'a'], active: 'b' },
  ...over,
}) as unknown as RoomState;

describe('полоса хода: кому что показывать', () => {
  it('ведущему — таблица по порядку хода без стола; игроку — только свой лист', () => {
    expect(turnAudience(room(), 'gm')).toEqual({ table: ['b', 'a'], mine: null });
    expect(turnAudience(room(), 'p')).toEqual({ table: [], mine: 'a' });
  });

  it('вне боя, без объявления и для не участвующего в бою — ничего', () => {
    expect(turnAudience(room({ clock: { round: 0, order: ['a'], active: null } as never }), 'gm')).toEqual({ table: [], mine: null });
    expect(turnAudience(room({ clock: undefined }), 'p')).toEqual({ table: [], mine: null });
    const bare = room();
    delete (bare.system as { perTurn?: unknown }).perTurn;
    expect(turnAudience(bare, 'gm')).toEqual({ table: [], mine: null });
    expect(turnAudience(room({ clock: { round: 1, order: ['b'], active: 'b' } as never }), 'p')).toEqual({ table: [], mine: null });
  });

  it('лист в бою — только пока раунд идёт и лист в порядке хода', () => {
    expect(inFight(room(), 'a')).toBe(true);
    expect(inFight(room(), 'zz')).toBe(false);
    expect(inFight(room({ clock: { round: 0, order: ['a'], active: null } as never }), 'a')).toBe(false);
  });

  it('потраченное возвращают плюс единицей, свободное тратят минус единицей; без значения — не кнопка', () => {
    expect(flipBy({ left: 0, spent: true })).toBe(1);
    expect(flipBy({ left: 1, spent: false })).toBe(-1);
    expect(flipBy({ left: null, spent: false })).toBeNull();
  });

  it('короткая подпись — первое слово', () => {
    expect(shortWord('Бонусное действие')).toBe('Бонусное');
    expect(shortWord('Реакция')).toBe('Реакция');
  });
});
