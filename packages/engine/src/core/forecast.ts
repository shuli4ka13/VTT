import { act } from './act.ts';
import { emptyJournal } from './external.ts';
import { isText } from './log.ts';
import { describeParts } from '../events/describe.ts';
import { NOBODY, isNobody } from '../engine/owners.ts';
import { isRuleError } from '../engine/errors.ts';
import { inSystemTongue } from '../model/localize.ts';
import type { ActIntent, ActWorld } from './act.ts';
import { claimSaid } from './dice.ts';

export interface Forecast {
  title: string;
  dice: string;
  edits: string[];
  bonus?: { label?: string; value: number };
  adds: { label: string; value?: number; dice?: string }[];
  versus?: { label?: string; value?: number; tag?: string; sheetIds: string[] };
}

export function forecastOf(world: Pick<ActWorld, 'system' | 'compendium' | 'clock' | 'sheets' | 'table'>, intent: ActIntent): Forecast | null {
  return inSystemTongue(world.system, () => {
    try {
      return forecastIn(world, intent);
    } catch (err) {
      if (isRuleError(err)) return null;
      throw err;
    }
  });
}

function forecastIn(world: Pick<ActWorld, 'system' | 'compendium' | 'clock' | 'sheets' | 'table'>, intent: ActIntent): Forecast | null {
  const toIds = intent.toIds.length ? intent.toIds : [NOBODY];
  const out = act({ ...world, die: sides => sides, journal: emptyJournal(), mode: 'preview' }, { ...intent, toIds });
  const found = out.entries.flatMap(entry => {
    if (isText(entry) || entry.fromId !== intent.fromId) return [];
    const { ahead } = describeParts(entry, world.system, out.sheets, world.compendium);
    return ahead ? [{ toId: entry.toId, ahead }] : [];
  });
  const at = found.findIndex(one => one.ahead.roll);
  const roll = found[at]?.ahead.roll;
  if (!roll) return null;
  const own = found[at]!.ahead.versus;
  const faced = own ? found.filter(one => one.ahead.roll && one.ahead.versus) : found.slice(at + 1).filter(one => one.ahead.versus && !one.ahead.roll);
  const versus = faced[0]?.ahead.versus;
  const values = new Set(faced.map(one => one.ahead.versus?.value));
  const sheetIds = [...new Set(faced.map(one => one.toId).filter(id => !isNobody(id)))];
  return {
    title: roll.title,
    dice: roll.spec ?? '',
    edits: roll.edits,
    ...(roll.bonus ? { bonus: roll.bonus } : {}),
    adds: roll.adds.map(one => (one.dice?.length ? { label: one.label, dice: claimSaid({ terms: one.dice.map(die => ({ count: 1, sides: die.sides })) }) } : { label: one.label, value: one.value })),
    ...(versus ? {
      versus: {
        ...(versus.label ? { label: versus.label } : {}),
        ...(versus.value !== undefined && values.size === 1 ? { value: versus.value } : {}),
        ...(versus.tag ? { tag: versus.tag } : {}),
        sheetIds: versus.tag ? sheetIds : [],
      },
    } : {}),
  };
}
