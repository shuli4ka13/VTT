import { describe, it, expect } from 'vitest';
import { SAMPLE_WORLDS } from '../src/model/systems.ts';
import { rulesOf, RULE_DEFAULTS } from '../src/model/table-rules.ts';
import type { System } from '../src/model/types.ts';

describe('удобства стола выключены по умолчанию', () => {
  it('умолчания движка: ничего не включено, оплата не на доверии и не строго, состояния ставит сам держатель', () => {
    expect(RULE_DEFAULTS.reactionRolls).toBe(false);
    expect(RULE_DEFAULTS.reactionUseful).toBe(false);
    expect(RULE_DEFAULTS.secret).toBe(false);
    expect(RULE_DEFAULTS.payment).toBe('ask');
    expect(RULE_DEFAULTS.states).toBe('self');
  });

  it('правила пустой комнаты у любого образца — умолчания, облики не заданы', () => {
    const worlds = SAMPLE_WORLDS as { system: System }[];
    expect(worlds.length).toBeGreaterThan(0);
    for (const world of worlds) {
      const acting = rulesOf(world.system, {});
      expect(acting.reactionRolls).toBe(false);
      expect(acting.reactionUseful).toBe(false);
      expect(acting.secret).toBe(false);
      expect(acting.payment).toBe('ask');
      expect(acting.states).toBe('self');
      expect(acting.looks).toEqual({});
    }
  });

  it('комната на одного и система без правил дают то же', () => {
    expect(rulesOf(null, null)).toEqual(rulesOf(null, {}, { solo: true }));
    expect(rulesOf({} as System, undefined).reactionRolls).toBe(false);
  });
});
