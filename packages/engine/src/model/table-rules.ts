import type { System, TableRules } from '@vtt/schema';
import { HEALTH_DEFAULT, WAYS } from './scene.ts';
import type { HealthRule, Way } from './scene.ts';

export interface ActingRules {
  reactionRolls: boolean;
  reactionUseful: boolean;
  payment: 'ask' | 'trust' | 'strict';
  states: 'gm' | 'self' | 'any';
  secret: boolean;
  health: Required<HealthRule>;
  looks: Record<string, string>;
}

export const RULE_DEFAULTS: Omit<ActingRules, 'looks'> = {
  reactionRolls: false,
  reactionUseful: false,
  payment: 'ask',
  states: 'self',
  secret: false,
  health: HEALTH_DEFAULT,
};

const SIDES = ['foe', 'npc', 'ally'] as const;
const PLAIN = ['reactionRolls', 'reactionUseful', 'payment', 'states', 'secret'] as const;

const baseOf = (system: System | null | undefined, solo: boolean | undefined): TableRules => (solo ? {} : system?.tableRules ?? {});

const sameWays = (a: readonly Way[], b: readonly Way[]): boolean => WAYS.every(way => a.includes(way) === b.includes(way));

export function rulesOf(system: System | null | undefined, own: TableRules | null | undefined, options: { solo?: boolean } = {}): ActingRules {
  const base = baseOf(system, options.solo);
  const mine = own ?? {};
  const looks: Record<string, string> = {};
  for (const [step, label] of Object.entries({ ...(base.looks ?? {}), ...(mine.looks ?? {}) })) {
    if (label) looks[step] = label;
  }
  return {
    reactionRolls: mine.reactionRolls ?? base.reactionRolls ?? RULE_DEFAULTS.reactionRolls,
    reactionUseful: mine.reactionUseful ?? base.reactionUseful ?? RULE_DEFAULTS.reactionUseful,
    payment: mine.payment ?? base.payment ?? RULE_DEFAULTS.payment,
    states: mine.states ?? base.states ?? RULE_DEFAULTS.states,
    secret: mine.secret ?? base.secret ?? RULE_DEFAULTS.secret,
    health: {
      foe: mine.health?.foe ?? base.health?.foe ?? HEALTH_DEFAULT.foe,
      npc: mine.health?.npc ?? base.health?.npc ?? HEALTH_DEFAULT.npc,
      ally: mine.health?.ally ?? base.health?.ally ?? HEALTH_DEFAULT.ally,
    },
    looks,
  };
}

export function tidyRules(system: System | null | undefined, rules: TableRules, options: { solo?: boolean } = {}): TableRules {
  const under = rulesOf(system, null, options);
  const out: TableRules = {};
  for (const key of PLAIN) {
    const value = rules[key];
    if (value !== undefined && value !== under[key]) (out as Record<string, unknown>)[key] = value;
  }
  const health: HealthRule = {};
  for (const side of SIDES) {
    const ways = rules.health?.[side];
    if (ways && !sameWays(ways, under.health[side])) health[side] = WAYS.filter(way => ways.includes(way));
  }
  if (Object.keys(health).length) out.health = health;
  const looks: Record<string, string | null> = {};
  for (const [step, label] of Object.entries(rules.looks ?? {})) {
    if ((label ?? null) !== (under.looks[step] ?? null)) looks[step] = label ?? null;
  }
  if (Object.keys(looks).length) out.looks = looks;
  return out;
}
