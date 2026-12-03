import type { System } from '@vtt/schema';
import { fieldOf, kindOf, blockLabel } from '@vtt/engine';
import type { Part, PartKind } from '@vtt/engine';
import { t as tr } from '../../i18n/author.ts';

export const partWord = (kind: PartKind): string => tr(`records:donors.part.${kind}`);

export const PART_ORDER: PartKind[] = ['field', 'block', 'effect', 'record', 'recordKind', 'table', 'tableForm', 'roll', 'rollEdit', 'constant', 'group', 'tag'];

export function partLabel(system: System, part: Part): string {
  switch (part.kind) {
    case 'field': return fieldOf(system, part.key)?.label ?? part.key;
    case 'effect': return system.effects[part.key]?.label ?? part.key;
    case 'table': return system.tables?.[part.key]?.label ?? part.key;
    case 'tableForm': return system.tableForms?.[part.key]?.label ?? part.key;
    case 'constant': return system.constants?.[part.key]?.label ?? part.key;
    case 'rollEdit': return system.roll_edits?.[part.key]?.label ?? part.key;
    case 'recordKind': return kindOf(system, part.key)?.label ?? part.key;
    case 'record': return system.library?.find(r => r.id === part.key)?.label ?? part.key;
    case 'roll': return system.rolls?.[part.key]?.label ?? part.key;
    case 'group': return blockLabel(system, part.key);
    case 'block': return blockLabel(system, part.key);
    case 'tag': return system.tags?.[part.key]?.label ?? part.key;
  }
}
