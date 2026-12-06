import { findRecord, heldBy, isItem, kindOfRecord, argsWithProps, itemArgs, propKeysOf, propsOf } from '../model/owned.ts';
import { compile } from '../formula/index.ts';
import { linkOf, staticCell } from '../model/tables.ts';
import { findEffect, isPipeline, grantedTo } from '../engine/effects.ts';
import { byOrder, typeColumn } from '../model/inherit.ts';
import { orDefault } from '../model/blank.ts';
import { EngineError } from '../engine/errors.ts';
import { isDesk } from './desk.ts';
import { subscribers, subscriberByKey } from './bus.ts';
import type { Subscriber } from './bus.ts';
import type { System, Sheet, Compendium, CompendiumRecord, Binding } from '../model/types.ts';
import { tr } from '../words/tongue.ts';
import { bookView } from '../model/book-view.ts';

export interface Action {
  id: string;
  label: string;
  record: CompendiumRecord;
  binding: Binding;
  effect: string;
  inst?: string;
  manual?: string;
}

export function bindingsOf(record: CompendiumRecord, system: System): Binding[] {
  return byOrder(kindOfRecord(system, record)?.bindings ?? [], record.bindings ?? []);
}

export const GRANTED_ACTION = '+';

function grantedAction(id: string, system: System): Action | null {
  const effect = findEffect(system, id);
  if (!effect || !isPipeline(effect)) return null;
  const label = effect.label || id;
  return {
    id: `${GRANTED_ACTION}${id}`,
    label,
    record: { id: `${GRANTED_ACTION}${id}`, label, ...(effect.description ? { description: effect.description } : {}) },
    binding: { effect: id },
    effect: id,
  };
}

export const MANUAL_ACTION = '!';

const manualAction = (sub: Subscriber): Action => {
  const label = sub.effect.label || sub.id;
  const id = [MANUAL_ACTION, sub.key].join('');
  return {
    id, label, manual: sub.key, effect: sub.id, binding: { effect: sub.id },
    record: { id, label, ...(sub.effect.description ? { description: sub.effect.description } : {}) },
  };
};

const byButton = (sub: Subscriber): boolean => (sub.handler as { manual?: boolean }).manual === true;

export function availableActions(
  sheet: Sheet, { system: raw, compendium }: { system: System; compendium: Compendium },
): Action[] {
  const system = bookView(raw, compendium);
  const own = heldBy(system, sheet, compendium).flatMap(({ record, entry }) => actionsOfRecord(record, system, isItem(system, record), entry.id)
    .filter(action => bindingHolds(system, record, action.binding)));
  if (isDesk(sheet)) return own;
  const granted = grantedTo(system, sheet, compendium)
    .map(id => grantedAction(id, system))
    .filter((action): action is Action => action !== null && !own.some(o => o.effect === action.effect));
  const pressed = new Map(subscribers(system, sheet, { compendium }).filter(byButton).map(sub => [sub.key, manualAction(sub)]));
  return [...own, ...granted, ...pressed.values()];
}

export function actionOf(
  actionId: string, { system: raw, compendium }: { system: System; compendium: Compendium },
): Action {
  const system = bookView(raw, compendium);
  if (String(actionId).startsWith(MANUAL_ACTION)) {
    const key = String(actionId).slice(MANUAL_ACTION.length);
    const sub = subscriberByKey(system, key);
    if (!sub || !byButton(sub)) throw new EngineError(tr`кнопки висящего эффекта «${key}» в системе нет`);
    return manualAction(sub);
  }
  if (String(actionId).startsWith(GRANTED_ACTION)) {
    const id = String(actionId).slice(GRANTED_ACTION.length);
    const action = grantedAction(id, system);
    if (!action) throw new EngineError(tr`эффекта-кнопки «${id}» в системе нет`);
    return action;
  }
  const at = String(actionId).lastIndexOf(':');
  const head = at > 0 ? String(actionId).slice(0, at) : String(actionId);
  const index = at > 0 ? Number(String(actionId).slice(at + 1)) : 0;
  const mark = head.indexOf(INSTANCE);
  const recordId = mark > 0 ? head.slice(0, mark) : head;
  const inst = mark > 0 ? head.slice(mark + 1) : undefined;

  const record = findRecord(compendium, recordId);
  if (!record) throw new EngineError(tr`в компендиуме нет записи «${recordId}»`);

  const action = actionsOfRecord(record, system, isItem(system, record), inst)[index];
  if (!action) {
    throw new EngineError(
      tr`запись «${record.label}» (${recordId}) не даёт действия №${index}: ` +
      tr`ни своей привязки, ни привязки у её рода`);
  }
  if (!bindingHolds(system, record, action.binding)) throw new EngineError(tr`«${action.label}»: у записи «${record.label}» этой кнопки нет`);
  return action;
}

export const INSTANCE = '@';

export function bindingHolds(system: System, record: CompendiumRecord, binding: Binding): boolean {
  const condition = (binding as { if?: { expr?: string } }).if?.expr;
  if (!condition?.trim()) return true;
  const props = propsOf(record, system) ?? {};
  const value = compile(condition).evaluate(name => {
    const [head, ...path] = name.split('.');
    const column = typeColumn(system, record.table, head!);
    return staticCell(system, linkOf(column), orDefault(props[head!], column), path) as never;
  });
  if (typeof value !== 'boolean') throw new EngineError(tr`условие кнопки «${binding.label ?? binding.effect}» у «${record.label}» должно давать да/нет, а дало ${JSON.stringify(value)}`);
  return value;
}

export function bindingsShown(record: CompendiumRecord, system: System): Binding[] {
  return bindingsOf(record, system).filter(binding => {
    try { return bindingHolds(system, record, binding); } catch { return true; }
  });
}

function actionsOfRecord(record: CompendiumRecord, system: System, fromItem: boolean, inst?: string): Action[] {
  const bindings = bindingsOf(record, system);
  const props = propKeysOf(kindOfRecord(system, record));
  return bindings.map((binding, index): Action => {
    const bound = argsWithProps(system, binding, props);
    const args = fromItem ? itemArgs(system, record.table, binding.effect, bound) : bound;
    return {
      id: `${record.id}${inst ? `${INSTANCE}${inst}` : ''}:${index}`,
      ...(inst ? { inst } : {}),
      label: fromItem || bindings.length > 1
        ? `${record.label} · ${binding.label || tr`Применение`}`
        : String(record.label),
      record,
      binding: { ...binding, ...(args ? { args } : {}) },
      effect: binding.effect,
    };
  });
}

export const effectLabelOf = (system: System, id: string): string => {
  const effect = findEffect(system, id);
  return (effect && effect.label) || id;
};
