import { availableActions, isItem } from '@vtt/engine';
import type { Compendium, Sheet, System } from '@vtt/schema';

export type GroupKey = 'gear' | 'skills' | 'common';

export type DockAction = ReturnType<typeof availableActions>[number];

export interface ActionGroup { key: GroupKey; actions: DockAction[] }

const ORDER: GroupKey[] = ['gear', 'skills', 'common'];

export function groupOf(system: System, action: DockAction): GroupKey {
  if (action.id.startsWith('+')) return 'common';
  if (action.manual) return 'skills';
  return isItem(system, action.record) ? 'gear' : 'skills';
}

export function groupActions(system: System, actions: DockAction[]): ActionGroup[] {
  const by = new Map<GroupKey, DockAction[]>();
  for (const action of actions) {
    const key = groupOf(system, action);
    by.set(key, [...(by.get(key) ?? []), action]);
  }
  return ORDER.filter(key => by.has(key)).map(key => ({ key, actions: by.get(key)! }));
}

export function groupsOf(system: System, compendium: Compendium, sheet: Sheet): ActionGroup[] {
  try { return groupActions(system, availableActions(sheet, { system, compendium })); } catch { return []; }
}
