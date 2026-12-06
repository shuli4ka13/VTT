import { NAMES as SERVICE, NAME_LABELS, saidName, everyLabel } from '../words/names.ts';
import { argGrants, grantIds, plainGrants } from './grants.ts';
import { translateFormula, NEUTRAL_WORDS, RU_WORDS } from '../formula/words.ts';
import { paramStages, targetStages } from '../engine/stages.ts';
import { armsOf, balance, flowOf, inBlock, isFlow } from './flow.ts';
import { loopOf, loopParam } from '../engine/steps/each.ts';
import { chosenEffect, choicesOfInput, emittedChoices } from './payments.ts';
import { seenLabel, rolledLabel, ANY_ACTION, PHASES } from '../events/bus.ts';
import { HEARD_WORDS } from '../events/lifecycle.ts';
import type { System, Compendium, Effect, Step, Stage, Guard, Param, Table, Modifier, Sheet, ItemGrant, Binding } from './types.ts';
import { registry, loopsAt, splitsTargets } from '../engine/steps/index.ts';
import { stepSaid } from './names-at.ts';
import { tagSaid } from '../engine/roll-tags.ts';
import { langsOf, untranslated } from './localize.ts';
import { langWord } from '../words/langs.ts';
import { placesOf, placesMatching, wordFits, hasRollFilter } from './die-kinds.ts';
import { ROLL_KIND_WORDS, WORD_MISFITS_ROLLS, WORD_OUTSIDE_ROLLS } from '../words/dice-kinds.ts';
import { stepTagReach } from './roll-reach.ts';
import { namingProblems } from './naming.ts';
import { isBlank } from './blank.ts';
import { STEP_WORDS, slotShown, type SlotGate } from '../words/steps.ts';
import { ROLL_CALL, CALL_WORDS } from '../words/calls.ts';
import { KIND_LABEL } from '../words/kinds.ts';
import { circleOf, narrower, CIRCLE_WORDS } from './roles.ts';
import { deskField } from '../engine/owners.ts';
import { modifierLists } from './integrity.ts';
import { calledOf, chainsOfEffect, isPipeline } from '../engine/effects.ts';
import { basedOn, paramsOf, flattenSystem, typeColumns } from './inherit.ts';
import { danglingRows } from './integrity.ts';
import { recordsOf, argsWithProps, propKeysOf, recordKinds, kindsOf, kindOf, isBook, notACell, propsNeeded } from './owned.ts';
import { blockLabel, sheetBlockNames } from './blocks.ts';
import { pageLabel, pageOfBlock, pinnedTags, PIN_MAX, topPage } from './pages.ts';
import { bindingsOf, bindingsShown } from '../events/actions.ts';
import { kindOfRecord, withLibrary } from './owned.ts';
import { bookView, bookOrigin, bookEffects, isBookTag, type BookOrigin } from './book-view.ts';
import { tableOf } from './buttons.ts';
import { MOMENTS } from '../events/moments.ts';
import { TABS, STEP, SHEET, SHEET_LISTS, diceByStep } from '../words/glossary.ts';
import {
  referencesOf, declaredOf, chainRefs, listenerOf, withAddresses, heardNames, callNamesOf, formulaDeps, sourcesOf,
  type Where, type Reference, type RefKind, type Declared, type Listener,
  LISTEN, contractsOf, HOLDER, DESK_NAME, holderNameOf, tiedToHolder,
} from './references.ts';
import { fieldsOf, fieldOf, onSheet, isSingle, holderOf, rowKeyOf, hasField, ROW, isFormulaCell, misfit, isNoteField, cellSource, INPUT_SLOT } from './sheet-columns.ts';
import { newPass, calc } from '../engine/calc.ts';
import { CycleError } from '../engine/errors.ts';
import { hasDesk } from '../events/desk.ts';
import { DESK_ID } from '../engine/owners.ts';
import { isRange, rowByKey, columnsOf } from './tables.ts';
import { walkSheet } from './paths.ts';
import { variantProblems, cellScopeProblems } from './variants.ts';
import { tableFormProblems } from './table-forms.ts';
import { hasDie } from '../core/dice-addend.ts';
import { compile } from '../formula/index.ts';
import { hasBands } from '../engine/place.ts';
import { SUCCESS_NAME, MARGIN_NAME } from '../engine/check.ts';
import type { Node } from '../formula/index.ts';
import { tr, live } from '../words/tongue.ts';
import { moduleUseProblems, showProblems, widgetProblems } from './modules.ts';
import { growProblems, growRecordProblems } from './grow.ts';
import { inAskedTongue } from './localize.ts';

import type { Problem } from './lint/types.ts';
import { chainsOf, saidIn, exprsIn, type Namer } from './lint/shared.ts';
import { throwsDice, diceAnywhere, diceNotHere, diceInAddend, diceTexts, anyoneRolls, twoRules, readsAgainst, FACED_OPS, rollStepProblems, rollEditProblems, anchorModeProblems, tagReachProblems, rollerlessProblems, dieCountProblems, handlerDiceProblems, sharedRollProblems, rollTotalProblems } from './lint/rolls.ts';
import { fieldRollProblems, viewProblems, fieldNameProblems, rowNameProblems, labelTwinProblems, tableFieldProblems, healthProblems, perTurnProblems, tableRuleProblems } from './lint/sheet.ts';

export { throwsDice } from './lint/rolls.ts';

export type { Level, Fix, Problem } from './lint/types.ts';

const NAMES: Record<Exclude<RefKind, 'param' | 'step' | 'syntax'>, (key: string) => string> = {
  field: key => tr`поля «${key}» в системе нет — заведите его на вкладке «${TABS.sheet}»`,
  effect: key => tr`эффекта «${key}» в системе нет`,
  constant: key => tr`кости «${key}» в системе нет`,
  table: key => tr`таблицы «${key}» в системе нет`,
  tableForm: key => tr`набора таблиц «${key}» в системе нет`,
  rollEdit: key => tr`правки броска «${key}» в системе нет`,
  event: key => tr`общего эффекта «${key}» в системе нет`,
  roll: key => tr`метки броска «${key}» нет ни в одной таблице — заведите строку «${key}», например в таблице «Броски»`,
  tag: key => tr`метки «${key}» нет ни в одной таблице и ни у одного эффекта — правка по ней не сработает никогда`,
  prop: key => tr`свойство «${key}» не объявлено ни одним типом записей — заведите его на вкладке «${TABS.records}»`,
  recordKind: key => tr`типа записи «${key}» в системе нет`,
};

const sameWhere = (a: Where, b: Where): boolean => JSON.stringify(a) === JSON.stringify(b);

function addressSaid(system: System | undefined, key: string): string {
  const parts = key.split('.');
  const table = system?.tables?.[parts[0]!];
  if (!table || parts.length < 2) return key;
  const row = (table.rows ?? []).find(one => rowKeyOf(one) === parts[1]);
  const column = (name: string): string => columnsOf(system, table).find(one => one.key === name)?.label || name;
  const second = row ? row.label || String(row.value) : parts.length === 2 ? column(parts[1]!) : parts[1]!;
  return [table.label || parts[0]!, second, ...parts.slice(2).map((part, index) => (index === 0 ? column(part) : part))].join(' → ');
}

const stepsAt = (system: System, where: Where): Step[] | undefined => {
  if (where.tab !== 'effects' || !where.effect) return undefined;
  const effect = system.effects[where.effect];
  if (where.part === 'attach' || where.part === 'detach') return effect?.[where.part];
  const holder = where.handler === undefined ? effect : effect?.on?.[where.handler];
  return where.part === 'cost' ? holder?.cost : holder?.steps;
};

function ownerText(ref: Reference, system: System): string | null {
  if (ref.kind !== 'field') return null;
  const field = fieldOf(system, ref.key);
  if (ref.scope === 'plain' && field?.lives === 'desk') return tr`поле «${field.label}» лежит на столе — возьмите его у стола: в списке «Стол» → «${field.label}»`;
  if (ref.scope === 'bare') {
    if (field?.lives === 'desk') return tr`поле «${field.label}» лежит на столе — возьмите его у стола: в списке «Стол» → «${field.label}»`;
    return field ? tr`«${field.label}» — чьё поле? Возьмите его у листа: выберите в списке нужный лист («носитель» или другой вход-лист), затем «${field.label}»` : null;
  }
  if (!field) return null;
  if (ref.scope === 'desk' && field.lives !== 'desk') return tr`поле «${field.label}» лежит на листе, а не на столе — пишите через вход-лист`;
  if (ref.scope === 'sheet' && field.lives === 'desk') return tr`поле «${field.label}» лежит на столе — возьмите его у стола: в списке «Стол» → «${field.label}»`;
  return null;
}

const holderOnly = (): string => tr`«${NAME_LABELS.holder}» есть только у того, что висит на листе: подписка, правка, наложение. В кнопке лист приходит входом — например, «Кто действует»`;

const said = (formula: string): string => translateFormula(formula, NEUTRAL_WORDS, RU_WORDS);

function danglingText(ref: Reference, declared: Declared, name: Namer = key => key): string | null {
  if (ref.scope === LISTEN) return null;
  if (ref.key === HOLDER && (ref.kind === 'step' || (ref.kind === 'field' && ref.scope === 'bare'))) return holderOnly();
  if (ref.kind === 'syntax' && ref.path === 'roll') return diceAnywhere();
  if (ref.kind === 'syntax' && ref.path === 'function') return tr`в формуле «${said(ref.key)}» нет функции «${ref.scope}»`;
  if (ref.kind === 'syntax' && ref.path === 'dice') return tr`в формуле «${said(ref.key)}» кость стоит как число — ${diceByStep()}`;
  if (ref.kind === 'syntax') return tr`формула «${said(ref.key)}» не разбирается — проверьте скобки и знаки`;
  if (ref.kind === 'field' && ref.scope === 'bare' && !declared.field.has(ref.key) && declared.effect.has(ref.key)) {
    return tr`«${ref.key}» — сколько раз висит эффект на листе: возьмите это у листа: в списке «носитель» → «${ref.key}»`;
  }
  if (ref.kind === 'param') {
    return ref.scope === 'missing' ? tr`вход «${ref.key}» эффектом не объявлен` : null;
  }
  if (ref.kind === 'step') {
    if (ref.scope?.startsWith('listened:')) {
      const heard = ref.scope.slice('listened:'.length);
      return tr`в эффекте «${name.effect?.(heard) ?? heard}» нет ${STEP.gen} «${name(ref.key, heard)}» — условию срабатывания не на что смотреть`;
    }
    if (ref.scope === 'result') return tr`у ${STEP.gen} «${name(ref.key)}» нет итога «${ref.path}» — после «${name(ref.key)}» выберите итог из списка`;
    if (ref.scope === 'dotted' && (declared.field.has(ref.key) || declared.prop.has(ref.key))) return null;
    return tr`${STEP.gen} «${name(ref.key)}» выше по цепочке нет — на его результат не сослаться`;
  }
  if (ref.kind === 'prop' && ref.scope === 'item') {
    return declared.prop.has(ref.key) ? null : tr`у вещей нет свойства «${ref.key}» — прочитать его неоткуда`;
  }
  if (ref.kind === 'prop' && ref.scope === 'foreign') {
    return tr`свойство «${ref.key}» не объявлено у этого типа записи — привязка возьмёт его не оттуда`;
  }
  if (ref.kind === 'field' && !declared.field.has(ref.key) && declared.effect.has(ref.key)
    && (ref.scope === 'plain' || ref.scope === 'bare' || ref.scope === 'sheet')) return null;
  if (ref.kind === 'field' && ref.scope === 'plain' && !declared.field.has(ref.key) && declared.prop.has(ref.key)) return null;
  if (ref.kind === 'field' && ref.path === ref.key && declared.table.has(ref.key.split('.')[0]!)) return null;
  if (ref.kind === 'field' && ref.scope === 'bare' && !declared.field.has(ref.key) && declared.prop.has(ref.key)) return null;
  if (ref.kind === 'field' && ref.scope === 'bare' && !declared.field.has(ref.key) && declared.dice.has(ref.key)) return null;
  if (ref.kind === 'field' && ref.scope === 'bare' && !declared.field.has(ref.key)) {
    return tr`«${ref.key}» — нет ни входа, ни шага с таким именем`;
  }
  if (ref.kind === 'table' && ref.scope === 'cell') {
    return !declared.table.has(ref.key) || declared.column.has(`${ref.key}.${ref.path}`) ? null
      : tr`в таблице «${declared.tableLabel.get(ref.key) ?? ref.key}» нет колонки «${ref.path}»`;
  }
  return declared[ref.kind].has(ref.key) ? null : NAMES[ref.kind](ref.kind === 'field' ? name.address?.(ref.key) ?? ref.key : ref.key);
}

const isExpr = (value: unknown): boolean =>
  Boolean(value) && typeof value === 'object' && !Array.isArray(value) && typeof (value as { expr?: unknown }).expr === 'string' && Object.keys(value as object).length === 1;

const SLOT_SHAPES: Readonly<Record<string, (value: unknown) => boolean>> = {
  field: isExpr,
  sheet: isExpr,
  choice: value => typeof value === 'string',
  flag: value => typeof value === 'boolean',
  text: value => typeof value === 'string',
  name: value => typeof value === 'string',
  input: value => typeof value === 'string',
  event: value => typeof value === 'string' || isExpr(value),
  roll: value => Array.isArray(value) && value.every(one => typeof one === 'string' || isExpr(one)),
  args: value => Boolean(value) && typeof value === 'object' && !Array.isArray(value),
};

const slotShape = (kind: string | undefined, value: unknown): boolean => {
  if (kind === 'ref') return typeof value === 'string' || (typeof value === 'object' && !Array.isArray(value));
  const check = kind ? SLOT_SHAPES[kind] : undefined;
  return check ? check(value) : true;
};

function stepProblems(steps: Step[], whereOf: (index: number) => Where): Problem[] {
  const out: Problem[] = [];
  const earlier = new Set<string>();
  steps.forEach((step, index) => {
    const where = whereOf(index);
    const mod = registry.get(step.type);
    if (!mod) {
      out.push({ where, level: 'error', text: tr`движок не знает типа ${STEP.gen} «${step.type}»` });
      return;
    }
    const slots = (mod.slots ?? []) as { key: string; label: string; kind?: string; required?: boolean; refersTo?: string; options?: readonly unknown[]; onlyIf?: SlotGate }[];
    const valueOf = (key: string): unknown => key.split('.').reduce<unknown>((node, part) =>
      (node == null || typeof node !== 'object' ? undefined : (node as Record<string, unknown>)[part]), step);
    const unknownChoice = new Set(slots
      .filter(slot => slot.kind === 'choice' && slot.options && valueOf(slot.key) !== null && valueOf(slot.key) !== undefined && !slot.options.includes(valueOf(slot.key)))
      .map(slot => slot.key));
    const declared = new Set(['type', 'id', 'label', 'asLabel', 'i18n', 'if', ...slots.map(slot => slot.key.split('.')[0]!)]);
    for (const key of Object.keys(step)) {
      if (!declared.has(key)) out.push({ where, level: 'error', text: tr`у ${STEP.gen} «${mod.label}» нет поля «${key}» — уберите` });
    }
    for (const slot of slots) {
      const value = valueOf(slot.key);
      if (slot.onlyIf && unknownChoice.has(slot.onlyIf.key)) continue;
      if (value !== null && value !== undefined && !slotShape(slot.kind, value)) {
        out.push({ where, level: 'error', text: tr`${slot.label.toLowerCase()}: значение не того вида — ${JSON.stringify(value).slice(0, 60)}` });
        continue;
      }
      if (!slotShown(slot, step as unknown as Record<string, unknown>, slots as unknown as Record<string, unknown>[])) {
        if (value !== null && value !== undefined) out.push({ where, level: 'error', text: tr`«${slot.label}» здесь не действует — уберите` });
        continue;
      }
      if (unknownChoice.has(slot.key)) {
        out.push({ where, level: 'error', text: tr`${slot.label.toLowerCase()}: нет варианта «${String(value)}»` });
      }
      if (slot.required && (value === null || value === undefined)) {
        out.push({ where, level: 'error', text: tr`не заполнено: ${slot.label.toLowerCase()}` });
        break;
      }
      if (slot.kind === 'ref' && typeof value === 'string' && !(slot as { refersTo?: string }).refersTo) {
        out.push({ where, level: 'error', text: tr`${slot.label.toLowerCase()}: голый текст «${value}» — нужна формула, текст в кавычках` });
      }
      if (slot.kind === 'ref' && value && typeof value === 'object' && !Array.isArray(value) && !('expr' in value)) {
        out.push({ where, level: 'error', text: tr`${slot.label.toLowerCase()}: ссылка старой формы ${JSON.stringify(value)} — нужно имя или формула` });
      }
    }
    const own = mod.problems?.(step as never);
    if (own) out.push({ where, level: 'error', text: own });
    const thrower = mod.thrownBy?.(step as never);
    const formula = (step as { fixed?: unknown }).fixed;
    if (thrower !== undefined && thrower !== null && formula !== undefined && formula !== null && ((step as { die?: unknown }).die === undefined || (step as { die?: unknown }).die === null)) {
      out.push({ where, level: 'error', text: tr`у броска вместо кости формула — выберите, что бросают, или уберите «Кто бросает»: шаг станет числом` });
    }
    if (step.id) earlier.add(String(step.id));
  });
  return out;
}

function strayRow(system: System, param: Param, arg: unknown): { value: string; table: string } | null {
  if (param.kind !== 'choice' || !param.from || !arg || typeof arg !== 'object' || !('expr' in arg)) return null;
  const table = system.tables?.[param.from];
  if (!table || isRange(system, table) || table.otherwise !== undefined || table.shape === 'single' || table.shape === 'book' || !(table.rows ?? []).length) return null;
  let node: Node;
  try { node = compile(String((arg as { expr: unknown }).expr ?? '')).ast; } catch { return null; }
  if (node.kind !== 'Text' || node.dice || rowByKey(system, table, node.value)) return null;
  return { value: node.value, table: table.label || param.from };
}

function pathText(ref: Reference, declared: Declared, system: System): string | null {
  if (ref.scope === LISTEN || !ref.path) return null;
  const path = ref.kind === 'field' ? ref.path
    : ref.kind === 'step' && ref.scope === 'dotted' && declared.field.has(ref.key) ? ref.path
      : null;
  const walked = path ? walkSheet(system, path) : null;
  return walked && !walked.ok ? walked.text : null;
}

function rowsText(ref: Reference, declared: Declared, name: Namer = key => key): string | null {
  if (ref.kind !== 'field' || !ref.near?.length || declared.field.has(ref.key) || declared.table.has(ref.key) || declared.effect.has(ref.key)) return null;
  return tr`у листа нет поля «${name.address?.(ref.key) ?? ref.key}»; здесь есть ${ref.near.map(one => `«${name(one)}»`).join(', ')} — строка таблицы, её колонки пишутся через точку`;
}

function refProblems(refs: Reference[], declared: Declared, earlierByWhere: (ref: Reference) => boolean, system?: System): Problem[] {
  const out: Problem[] = [];
  for (const ref of refs) {
    if (ref.kind === 'step' && ref.scope !== 'result' && earlierByWhere(ref)) continue;
    const name: Namer = Object.assign(
      (key: string, effectId?: string) => saidIn(system, effectId ?? (ref.from.tab === 'effects' ? ref.from.effect : undefined), key),
      { effect: (id: string) => system?.effects?.[id]?.label ?? id, address: (key: string) => addressSaid(system, key) },
    );
    const walked = rowsText(ref, declared, name) ?? (system ? pathText(ref, declared, system) : null);
    const text = walked ?? danglingText(ref, declared, name) ?? (system ? ownerText(ref, system) : null);
    if (!text) continue;
    if (out.some(p => sameWhere(p.where, ref.from) && p.text === text)) continue;
    out.push({
      where: ref.from, level: 'error', text,
      ...(ref.kind === 'field' && !walked ? { fix: { kind: 'field', tag: ref.key } } : {}),
    });
  }
  return out;
}

const earlierIds = (steps: Step[], index: number): Set<string> =>
  new Set(steps.slice(0, index).map(s => s.id).filter((id): id is string => Boolean(id)));

export interface EarlierStep { id: string; type: string; table?: string }

export function lintStep(step: Step, system: System, effect: Effect, earlier: EarlierStep[], visible: readonly { name: string; kind: string }[] = [], lang?: string): Problem | null {
  return inAskedTongue(lang, () => lintStepIn(step, system, effect, earlier, visible));
}

function lintStepIn(step: Step, system: System, effect: Effect, earlier: EarlierStep[], visible: readonly { name: string; kind: string }[] = []): Problem | null {
  const where: Where = { tab: 'effects', effect: effect.label ?? '', step: 0 };
  const [structural] = stepProblems([step], () => where);
  if (structural) return structural;
  const declared = declaredOf(system);
  const all = paramsOf(system, effect);
  const rows = earlier.filter(e => loopsAt(e) && e.table).map(e => e.id);
  const params = new Set([...all.filter(p => p.kind !== 'sheet').map(p => p.key), ...rows, ...visible.filter(one => one.kind !== 'sheet').map(one => one.name)]);
  const sheets = [...all.filter(p => p.kind === 'sheet').map(p => p.key), SERVICE.holder, ...earlier.filter(e => loopsAt(e) && !e.table).map(e => e.id), ...visible.filter(one => one.kind === 'sheet').map(one => one.name)];
  const known = new Set([...earlier.map(e => e.id), ...visible.filter(one => one.kind !== 'sheet').map(one => one.name)]);
  const refs = withAddresses(system, chainRefs([step], () => where, params, sheets, [], [], system))
    .filter(ref => !(ref.kind === 'step' && known.has(ref.key)))
    .filter(ref => !(ref.kind === 'field' && known.has(ref.key)));
  const [first] = refProblems(refs, declared, () => false, system);
  return first ?? null;
}

function cycleProblems(system: System): Problem[] {
  const edges = new Map<string, Set<string>>();
  const labels = new Map<string, string>();
  const link = (a: string, b: string) => { (edges.get(a) ?? edges.set(a, new Set()).get(a)!).add(b); };
  const effectNode = (id: string): string => { labels.set(`effect:${id}`, system.effects[id]?.label ?? id); return `effect:${id}`; };


  for (const [id, effect] of Object.entries(system.effects)) {
    const emitsOf = (steps: Step[] | undefined): string[] => emittedBy(steps, inputsOf(system, id));
    for (const called of chainsOfEffect(effect).flatMap(steps => emitsOf(steps))) link(effectNode(id), effectNode(called));
    for (const handler of effect.on ?? []) {
      for (const called of emitsOf(handler.steps)) link(effectNode(id), effectNode(called));
      if (handler.confirm || handler.if) continue;
      const heard = listenerOf(handler);
      if (heard.kind === 'call' && system.effects[heard.key]) link(effectNode(heard.key), effectNode(id));
    }
  }

  const out: Problem[] = [];
  const seenCycles = new Set<string>();
  const state = new Map<string, 'in' | 'done'>();
  const stack: string[] = [];
  const visit = (node: string) => {
    state.set(node, 'in'); stack.push(node);
    for (const next of edges.get(node) ?? []) {
      const mark = state.get(next);
      if (mark === 'in') {
        const cycle = stack.slice(stack.indexOf(next)).concat(next);
        const key = [...cycle].sort().join('|');
        if (!seenCycles.has(key)) {
          seenCycles.add(key);
          const first = cycle[0]!;
          const where: Where = { tab: 'effects', effect: first.slice('effect:'.length), part: 'on' };
          out.push({ where, level: 'error', text: tr`вызовы идут по кругу: ${cycle.map(n => `«${labels.get(n) ?? n}»`).join(' → ')}` });
        }
      } else if (mark !== 'done') visit(next);
    }
    stack.pop(); state.set(node, 'done');
  };
  for (const node of [...edges.keys()]) if (!state.has(node)) visit(node);
  return out;
}

const MOMENT_KEYS = new Set(Object.keys(MOMENTS));

function listenerProblems(system: System): Problem[] {
  const out: Problem[] = [];
  for (const [id, effect] of Object.entries(system.effects)) {
    (effect.on ?? []).forEach((handler, index) => {
      const where: Where = { tab: 'effects', effect: id, part: 'on', handler: index };
      const heard = listenerOf(handler);
      if (heard.kind === 'empty') {
        out.push({ where, level: 'error', text: tr`не сказано, на что срабатывает — выберите, что случилось` });
      }
      if (heard.kind === 'unknown') {
        out.push({ where, level: 'error', text: tr`такого «что случилось» нет: «${heard.key}»` });
      }
      if (heard.kind === 'call' && heard.key !== ANY_ACTION && !system.effects[heard.key] && !system.tags?.[heard.key]) {
        out.push({ where, level: 'warn', text: tr`подписка ждёт «${heard.key} — ${PHASES[heard.phase].label}», а такого эффекта или метки в системе нет — не сработает` });
      }
      if (heard.kind === 'moment' && !MOMENT_KEYS.has(heard.key)) {
        out.push({ where, level: 'error', text: tr`такого момента нет: «${heard.key}» — стол знает ${[...MOMENT_KEYS].join(', ')}` });
      }
      if ((heard.kind === 'gained' || heard.kind === 'lost') && system.effects[heard.key]
        && (system.effects[heard.key]!.activation ?? 'manual') === 'manual') {
        out.push({ where, level: 'error', text: tr`слушать, что появилось или ушло, можно только эффект, который висит` });
      }
    });
  }
  return out;
}

function emittedBy(steps: Step[] | undefined, choices: (name: string) => string[] = () => []): string[] {
  const out: string[] = [];
  for (const step of steps ?? []) {
    const slots = (registry.get(step.type)?.slots ?? []) as { key: string; kind?: string }[];
    for (const slot of slots) {
      if (slot.kind !== 'event') continue;
      const value = (step as Record<string, unknown>)[slot.key];
      if (typeof value === 'string' && value) { out.push(value); continue; }
      const literal = chosenEffect(value);
      if (literal) { out.push(literal); continue; }
      const lone = /^\s*@([\p{L}\p{N}_]+)\s*$/u.exec(String((value as { expr?: unknown } | null)?.expr ?? ''));
      if (lone) out.push(...choices(lone[1]!));
    }
  }
  return out;
}

const inputsOf = (system: System, id: string) => (name: string): string[] => choicesOfInput(system, id, name);

const fieldWhere = (system: System, tableId: string, column: string): Where => {
  const table = system.tables?.[tableId];
  if (isBook(table)) return { tab: 'records', kind: tableId, part: 'props', key: column };
  return isSingle(table) && holderOf(table) === 'sheet' ? { tab: 'sheet', field: column } : { tab: 'rules', section: 'tables', key: tableId };
};

function startProblems(system: System): Problem[] {
  const out: Problem[] = [];
  for (const [id, table] of Object.entries(system.tables ?? {})) {
    if (onSheet(table)) continue;
    for (const column of columnsOf(system, table)) {
      const own = isFormulaCell(column.default) || (table.rows ?? []).some(row => isFormulaCell(row.view?.[column.key]?.default));
      if (own) out.push({ where: fieldWhere(system, id, column.key), level: 'error', text: tr`«${column.label || column.key}»: значение при создании формулой бывает только у поля листа, группы или стола — здесь впишите само значение` });
    }
  }
  for (const [id, effect] of Object.entries(system.effects)) {
    for (const column of [...(effect.params ?? []), ...(effect.returns ?? [])]) {
      if (!isFormulaCell(column.default)) continue;
      out.push({ where: { tab: 'effects', effect: id, part: 'params', key: column.key }, level: 'error', text: tr`вход «${column.label || column.key}»: значение по умолчанию — только само значение; формулу впишите там, где вход заполняют` });
    }
  }
  const started = fieldsOf(system).filter(field => field.value.kind === 'stored' && field.value.start);
  if (!started.length) return out;
  const blank = (id: string): Sheet => ({ id, systemId: system.id ?? '', name: id, values: {}, has: [], effects: [] } as Sheet);
  const desk = hasDesk(system) ? blank(DESK_ID) : null;
  const passes = {
    sheet: newPass(system, blank(tr`новый`), { shared: desk ? [desk] : null }),
    desk: newPass(system, desk ?? blank(DESK_ID), { only: 'desk' }),
  };
  const told = new Set<string>();
  for (const field of started) {
    const pass = field.lives === 'desk' ? passes.desk : passes.sheet;
    try { calc(system, pass.sheet, field.tag, pass); } catch (err) {
      if (!(err instanceof CycleError)) continue;
      const ring = err.path.slice(err.path.indexOf(err.path[err.path.length - 1]!));
      const key = [...new Set(ring)].sort().join('|');
      if (told.has(key)) continue;
      told.add(key);
      const names = ring.map(tag => `«${fieldOf(system, tag)?.label ?? tag}»`).join(' → ');
      out.push({ where: fieldWhere(system, field.home, field.cell?.column ?? field.tag), level: 'error', text: tr`значения «в новом листе» считаются друг из друга по кругу: ${names} — у одного из полей впишите число` });
    }
  }
  return out;
}

function sampleProblems(system: System): Problem[] {
  const out: Problem[] = [];
  for (const [tag, value] of Object.entries(system.sample ?? {})) {
    const field = fieldOf(system, tag);
    if (!field || field.value.kind !== 'stored') {
      out.push({ where: { tab: 'sheet' }, level: 'warn', text: tr`у образца листа осталось значение «${tag}» — такого поля для ввода больше нет, значение ни на что не влияет` });
      continue;
    }
    const wrong = misfit(field, value);
    if (wrong) out.push({ where: { tab: 'sheet', field: field.cell ? undefined : tag }, level: 'warn', text: tr`образец листа: ${wrong}` });
  }
  return out;
}

function noteProblems(system: System, refs: readonly Reference[]): Problem[] {
  const out: Problem[] = [];
  for (const [id, table] of Object.entries(system.tables ?? {})) {
    const field = isSingle(table) && onSheet(table);
    for (const column of columnsOf(system, table)) {
      if (column.kind !== 'note') continue;
      const where = fieldWhere(system, id, column.key);
      const name = `«${column.label || column.key}»`;
      if (!field) out.push({ where, level: 'error', text: tr`${name}: ${KIND_LABEL.note} в несколько строк бывает только у поля листа, группы или стола — здесь выберите «${KIND_LABEL.text}»` });
      if (column.expr !== undefined) out.push({ where, level: 'error', text: tr`${name}: ${KIND_LABEL.note} вписывают руками — по формуле он не считается` });
      else if (isFormulaCell(column.default)) out.push({ where, level: 'error', text: tr`${name}: у поля вида «${KIND_LABEL.note}» в новом листе — только сам ${KIND_LABEL.note}, без формулы` });
    }
  }
  for (const [id, effect] of Object.entries(system.effects)) {
    for (const column of [...(effect.params ?? []), ...(effect.returns ?? [])]) {
      if (column.kind !== 'note') continue;
      out.push({ where: { tab: 'effects', effect: id, part: 'params', key: column.key }, level: 'error', text: tr`«${column.label || column.key}»: ${KIND_LABEL.note} в несколько строк бывает только у поля листа — здесь выберите «${KIND_LABEL.text}»` });
    }
  }
  for (const ref of refs) {
    if (ref.kind !== 'field') continue;
    const field = fieldOf(system, ref.key);
    if (!field || !isNoteField(field)) continue;
    const text = tr`«${field.label}» — ${KIND_LABEL.note}: формулы и шаги его не читают и не меняют`;
    if (!out.some(p => sameWhere(p.where, ref.from) && p.text === text)) out.push({ where: ref.from, level: 'error', text });
  }
  return out;
}

const SEES_WORDS: Record<string, string> = live({ owner: 'тот, кто играет листом, и ведущий', gm: 'только ведущий', none: 'никто' });

function fieldOfName(system: System, name: string): ReturnType<typeof fieldOf> {
  const bare = name.startsWith(`${HOLDER}.`) ? name.slice(HOLDER.length + 1) : deskField(name) ?? name;
  return fieldOf(system, bare) ?? fieldOf(system, bare.split('.')[0]!);
}

function depsOf(...sources: unknown[]): string[] {
  const out: string[] = [];
  for (const source of sources) {
    const expr = typeof source === 'string' ? source : source && typeof source === 'object' && 'expr' in source ? String((source as { expr: unknown }).expr) : '';
    if (!expr.trim() || /^-?\d+(\.\d+)?$/.test(expr.trim())) continue;
    try { out.push(...compile(expr).deps); } catch { continue; }
  }
  return out;
}

function roleProblems(system: System): Problem[] {
  const out: Problem[] = [];
  for (const [id, table] of Object.entries(system.tables ?? {})) {
    for (const column of columnsOf(system, table)) {
      if (!column.sees && !column.edits) continue;
      const where = fieldWhere(system, id, column.key);
      const name = `«${column.label || column.key}»`;
      if (!onSheet(table)) {
        out.push({ where, level: 'warn', text: tr`${name}: «кто видит» и «кто правит» действуют только у полей листа, группы и стола — здесь они ни на что не влияют` });
        continue;
      }
      const stored = isSingle(table) ? column.expr === undefined : (table.rows ?? []).some(row => cellSource(column, row).kind === 'input');
      if (column.edits && !stored) out.push({ where, level: 'warn', text: tr`${name} считается по формуле — «кто правит» на него не действует` });
      if (stored && column.sees === 'none' && column.edits !== 'none') out.push({ where, level: 'warn', text: tr`${name} не видит никто, а править его может ${column.edits === 'gm' ? tr`ведущий` : tr`игрок`} — править невидимое нельзя: поставьте «никто не правит» или откройте поле` });
      if (stored && column.sees === 'gm' && !column.edits) out.push({ where, level: 'warn', text: tr`${name} видит только ведущий, а править его может игрок — игрок его не увидит: поставьте «правит ведущий» или откройте поле` });
      if (column.sees === 'owner' && holderOf(table) === 'desk') out.push({ where, level: 'warn', text: tr`${name} — поле стола: листом-столом никто не играет, поэтому видеть его будет только ведущий` });
    }
  }
  const told = new Set<string>();
  const check = (field: NonNullable<ReturnType<typeof fieldOf>>, names: readonly string[], where: Where, what: string) => {
    for (const name of names) {
      const source = fieldOfName(system, name);
      if (!source || source.tag === field.tag || !narrower(circleOf(source), circleOf(field))) continue;
      const key = `${field.tag}|${source.tag}|${what}`;
      if (told.has(key)) continue;
      told.add(key);
      out.push({
        where, level: 'error',
        text: tr`«${field.label}» ${what} «${source.label}», а его видит ${SEES_WORDS[source.sees ?? ''] ?? CIRCLE_WORDS[circleOf(source)]}: у остальных «${field.label}» не посчитается — сузьте его или откройте «${source.label}»`,
      });
    }
  };
  for (const field of fieldsOf(system)) {
    const where = fieldWhere(system, field.home, field.cell?.column ?? field.tag);
    const value = field.value;
    check(field, depsOf(value.kind === 'formula' ? value.expr : value.start), where, tr`считается из поля`);
    check(field, depsOf(value.min, value.max), where, tr`берёт границу из поля`);
    const roll = field.roll;
    if (roll) check(field, depsOf(roll.bonus, roll.count, roll.sides, roll.keep, roll.threshold, roll.success, roll.margin, roll.total), where, tr`бросается с полем`);
  }
  const lists = [
    ...modifierLists(system),
    ...Object.keys(system.sheets ?? {}).map(kind => ({ where: { tab: 'sheet' as const }, modifiers: (system.sheets![kind]!.modifiers ?? []) as unknown as Record<string, unknown>[] })),
  ];
  for (const { where, modifiers } of lists) {
    for (const modifier of modifiers) {
      if (modifier.kind !== 'value' || typeof modifier.target !== 'string') continue;
      const field = fieldOf(system, modifier.target);
      if (field) check(field, depsOf(modifier.value, modifier.if), where, tr`правится по полю`);
    }
  }
  return out;
}

function seenProblems(system: System): Problem[] {
  const out: Problem[] = [];
  const seenOnly = (step: Step) => registry.get(step.type)?.seen === true;
  for (const [id, effect] of Object.entries(system.effects ?? {})) {
    const lanes: [Step[] | undefined, (step: number) => Where, boolean][] = [
      [effect.steps, step => ({ tab: 'effects', effect: id, step }), false],
      [effect.cost, step => ({ tab: 'effects', effect: id, step, part: 'cost' }), false],
      [effect.attach, step => ({ tab: 'effects', effect: id, step, part: 'attach' }), false],
      [effect.detach, step => ({ tab: 'effects', effect: id, step, part: 'detach' }), false],
      ...(effect.on ?? []).flatMap((handler, index): [Step[] | undefined, (step: number) => Where, boolean][] => [
        [handler.steps, step => ({ tab: 'effects', effect: id, handler: index, step }), handler.on === 'seen'],
        [handler.cost, step => ({ tab: 'effects', effect: id, handler: index, step, part: 'cost' }), false],
      ]),
    ];
    for (const [steps, where, allowed] of lanes) {
      (steps ?? []).forEach((step, index) => {
        if (seenOnly(step) && !allowed) out.push({ where: where(index), level: 'error', text: tr`«${registry.get(step.type)?.label}» работает только в подписке «${seenLabel()}»` });
      });
    }
  }
  return out;
}

function costProblems(system: System): Problem[] {
  const out: Problem[] = [];
  const pays = (step: Step): boolean => {
    const s = step as { type?: string; direction?: string };
    return s.type === 'emit' || s.type === 'check' || s.type === 'stop' || isFlow(step) || (s.type === 'apply' && (s.direction ?? 'subtract') === 'subtract');
  };
  for (const [id, effect] of Object.entries(system.effects ?? {})) {
    const chains: [Step[] | undefined, (step: number) => Where][] = [
      [effect.cost, step => ({ tab: 'effects', effect: id, step, part: 'cost' })],
      ...(effect.on ?? []).map((handler, index): [Step[] | undefined, (step: number) => Where] =>
        [handler.cost, step => ({ tab: 'effects', effect: id, handler: index, step, part: 'cost' })]),
    ];
    for (const [steps, where] of chains) {
      (steps ?? []).forEach((step, index) => {
        const mod = registry.get(step.type);
        if (mod?.asks) {
          if (steps !== effect.cost) out.push({ where: where(index), level: 'error', text: tr`в плате подписки шаг «${mod.label}» не спрашивает — перенесите его в шаги подписки` });
          return;
        }
        if (!pays(step)) out.push({ where: where(index), level: 'warn', text: tr`в цене «${effect.label || id}» — не плата, а действие: место ему в ${STEP.manyPrep}` });
      });
    }
  }
  return out;
}

function editProblems(system: System, compendium?: Compendium): Problem[] {
  const out: Problem[] = [];
  if (system.effects?.[ROLL_CALL]) {
    out.push({ where: { tab: 'effects', effect: ROLL_CALL }, level: 'error', text: tr`id «${ROLL_CALL}» занят встроенным вызовом «${CALL_WORDS.roll.label}» — переименуйте эффект` });
  }
  const lists = [
    ...modifierLists(system),
    ...recordsOf(compendium).map(record => ({ where: { tab: 'book' as const, record: record.id }, modifiers: (record.modifiers ?? []) as unknown as Record<string, unknown>[] })),
  ];
  for (const { where, modifiers } of lists) {
    for (const mod of modifiers) {
      if (mod.kind === 'value') {
        const at = { ...where, part: 'modifiers' };
        const slotted = new RegExp(INPUT_SLOT.source, 'u').exec(String(mod.target));
        if (slotted) {
          const owner = (where as { effect?: string }).effect ? system.effects?.[(where as { effect?: string }).effect!] : undefined;
          const param = (owner?.params ?? []).find(one => one.key === slotted[1]);
          const column = slotted[2]?.slice(1);
          const rows = param?.kind === 'choice' && param.from && column ? system.tables?.[param.from]?.rows ?? [] : [];
          const tags = rows.map(row => (row.cells ?? {})[column!]).filter((tag): tag is string => typeof tag === 'string' && tag !== '');
          const stages = [...new Map(tags.flatMap(tag => targetStages(system, String(mod.target).replace(slotted[0], tag))).map(one => [one.key, one])).values()];
          if (tags.length) out.push(...stageProblems(stages, mod.stage as string | undefined, String(mod.target), at));
        } else out.push(...stageProblems(targetStages(system, String(mod.target)), mod.stage as string | undefined, String(mod.target), at));
        if (exprsIn(mod).some(throwsDice)) out.push({ where: at, level: 'error', text: diceNotHere() });
        continue;
      }
      if (mod.kind !== 'edit') continue;
      const call = String(mod.call);
      const at = { ...where, part: 'modifiers' };
      if (exprsIn(mod).some(throwsDice)) out.push({ where: at, level: 'error', text: call === ROLL_CALL && mod.param === 'bonus' && throwsDice(String((mod.value as { expr?: unknown } | undefined)?.expr ?? '')) ? diceInAddend() : diceNotHere() });
      if (call === ROLL_CALL) {
        if (mod.stage !== undefined) out.push(...stageProblems([], mod.stage as string, CALL_WORDS.roll.label, at));
        if (!(String(mod.param) in CALL_WORDS.roll.params)) out.push({ where: at, level: 'error', text: tr`у броска нет параметра «${String(mod.param)}»` });
        else if (mod.param === 'edits' && !mod.edit) out.push({ where: at, level: 'error', text: tr`правка броска не выбрана` });
        else if (mod.param === 'bonus' && !hasDie(mod as unknown as object) && !(mod.value as { expr?: string } | undefined)?.expr?.trim()) out.push({ where: at, level: 'error', text: tr`у прибавки к броску не задано, на сколько` });
        else if (mod.param === 'count' && !(mod.value as { expr?: string } | undefined)?.expr?.trim()) out.push({ where: at, level: 'error', text: tr`у кубиков к броску не задано, сколько` });
        else if (mod.param === 'count' && mod.op !== 'add' && mod.op !== 'mul') out.push({ where: at, level: 'error', text: tr`кубики к броску прибавляются или умножаются, а здесь «${String(mod.op ?? tr`не задано`)}»` });
        else if (mod.param === 'bonus' && mod.op !== 'add') out.push({ where: at, level: 'error', text: tr`прибавка к броску только прибавляет, а здесь «${String(mod.op ?? tr`не задано`)}»` });
        if (!tiedToHolder(mod.if as Guard | undefined)) out.push({ where: at, level: 'warn', text: anyoneRolls() });
        const two = twoRules(system, mod.tags);
        if (two) out.push({ where: at, level: 'warn', text: two });
        if (mod.param === 'edits' && mod.edit && ((mod.tags as unknown[] | undefined)?.length || (mod.anyTags as unknown[] | undefined)?.length)) {
          const word = system.roll_edits?.[String(mod.edit)];
          const matched = placesMatching(system, { tags: mod.tags, anyTags: mod.anyTags });
          if (word && matched.length && wordFits(word as never, placesOf(system)) && !wordFits(word as never, matched)) {
            const kinds = [...new Set(matched.map(place => (place.kind ? ROLL_KIND_WORDS[place.kind] : null)).filter((kind): kind is string => Boolean(kind)))];
            out.push({ where: at, level: 'warn', text: WORD_MISFITS_ROLLS(word.label || String(mod.edit), [...new Set(matched.map(place => place.name))].slice(0, 4), kinds) });
          }
        }
        const shut = mod.param === 'edits' && mod.edit ? system.roll_edits?.[String(mod.edit)] : undefined;
        if (shut?.notTags?.length && hasRollFilter(mod)) {
          const theirs = placesMatching(system, { tags: mod.tags, anyTags: mod.anyTags, notTags: mod.notTags });
          if (theirs.length && theirs.every(place => shut.notTags!.some(tag => place.tags.includes(tag)))) {
            out.push({ where: at, level: 'warn', text: WORD_OUTSIDE_ROLLS(shut.label || String(mod.edit), [...new Set(theirs.map(place => place.name))].slice(0, 4)) });
          }
        }
        if (readsAgainst(mod.if) && mod.param === 'edits' && mod.edit) {
          const word = system.roll_edits?.[String(mod.edit)];
          const bad = [...new Set((word?.ops ?? []).map(op => String(op.op)).filter(op => !FACED_OPS.has(op)))];
          if (bad.length) out.push({ where: at, level: 'error', text: tr`правка с условием «против кого бросок» действует в каждом сравнении отдельно и может только добавлять и убирать кости, брать лучшую или худшую, прибавлять и сдвигать порог; у «${word?.label || String(mod.edit)}» есть ${bad.map(op => `«${op}»`).join(', ')}` });
        }
        continue;
      }
      const effect = system.effects?.[call];
      if (!effect) {
        out.push({ where: at, level: 'error', text: tr`правка вызывает «${call}», а такого эффекта нет` });
        continue;
      }
      const param = (effect.params ?? []).find(p => p.key === mod.param);
      if (!param) out.push({ where: { ...where, part: 'modifiers' }, level: 'error', text: tr`у «${effect.label || call}» нет входа «${String(mod.param)}» — править нечего` });
      else if (param.role !== 'amount') out.push({ where: { ...where, part: 'modifiers' }, level: 'error', text: tr`правка «${effect.label || call}» правит пока только величину, а «${param.label || param.key}» — не она` });
      else out.push(...stageProblems(paramStages(effect.params, param.key), mod.stage as string | undefined, `${effect.label || call} · ${param.label || param.key}`, at));
      if (!tiedToHolder(mod.if as Guard | undefined)) {
        const holder = (effect.params ?? []).find(p => p.key === holderNameOf(system, call));
        out.push({ where: at, level: 'warn', text: tr`правка действует на все вызовы «${effect.label || call}» в комнате — в условии нет носителя${holder ? tr`; обычно «${holder.label || holder.key} — носитель»` : ''}` });
      }
    }
  }
  return out;
}

function stageProblems(stages: readonly Stage[], stage: string | undefined, owner: string, at: Where): Problem[] {
  if (stage !== undefined && !stages.some(s => s.key === stage)) {
    return [{ where: at, level: 'error', text: stages.length
      ? tr`у величины «${owner}» нет этапа «${stage}» — есть: ${stages.map(s => s.label || s.key).join(', ')}`
      : tr`у величины «${owner}» этапов нет — правке этап не нужен` }];
  }
  if (stage === undefined && stages.length > 1) {
    return [{ where: at, level: 'error', text: tr`у величины «${owner}» несколько этапов — выберите, на каком правка действует` }];
  }
  return [];
}

function declaredStageProblems(system: System): Problem[] {
  const out: Problem[] = [];
  const check = (stages: readonly Stage[] | undefined, owner: string, where: Where) => {
    const seen = new Set<string>();
    for (const stage of stages ?? []) {
      if (seen.has(stage.key)) out.push({ where, level: 'error', text: tr`у «${owner}» два этапа «${stage.label || stage.key}»` });
      seen.add(stage.key);
    }
  };
  for (const [id, effect] of Object.entries(system.effects ?? {})) {
    for (const param of effect.params ?? []) {
      const stages = (param as { stages?: Stage[] }).stages;
      if (stages?.length && (param as { role?: string }).role !== 'amount') {
        out.push({ where: { tab: 'effects', effect: id }, level: 'error', text: tr`этапы бывают только у величины, а «${param.label || param.key}» — не она` });
      }
      check(stages, `${effect.label || id} · ${param.label || param.key}`, { tab: 'effects', effect: id });
    }
  }
  for (const [id, table] of Object.entries(system.tables ?? {})) {
    for (const column of columnsOf(system, table)) check(column.stages, `${table.label || id} · ${column.label || column.key}`, { tab: 'rules', field: column.key });
  }
  return out;
}

function sheetKindProblems(system: System): Problem[] {
  const out: Problem[] = [];
  const known = new Set([...sheetBlockNames(system), ...(system.blocks ?? []).flatMap(b => (b.parent ? [b.parent] : []))]);
  for (const [key, kind] of Object.entries(system.sheets ?? {})) {
    for (const block of kind.blocks ?? []) {
      if (!known.has(block)) {
        out.push({ where: { tab: 'records', kind: key }, level: 'warn', text: tr`тип листа «${kind.label || key}» показывает блок «${blockLabel(system, block)}», которого на листе нет` });
      }
    }
  }
  return out;
}

function layoutProblems(system: System): Problem[] {
  const out: Problem[] = [];
  const where = { tab: 'sheet' as const };
  const seen = new Set<string>();
  for (const block of system.blocks ?? []) {
    if (seen.has(block.key)) out.push({ where, level: 'error', text: tr`блок листа «${blockLabel(system, block.key)}» назван дважды` });
    seen.add(block.key);
    for (const part of block.parts) {
      const table = system.tables?.[part.table];
      if (!table) { out.push({ where, level: 'error', text: tr`блок «${blockLabel(system, block.key)}» берёт таблицу «${part.table}», а её нет` }); continue; }
      const keys = new Set(columnsOf(system, table).map(c => c.key));
      for (const column of part.columns ?? []) if (!keys.has(column)) out.push({ where, level: 'error', text: tr`блок «${blockLabel(system, block.key)}»: в таблице «${table.label || part.table}» нет колонки «${column}»` });
      if (part.by && !keys.has(part.by)) out.push({ where, level: 'error', text: tr`блок «${blockLabel(system, block.key)}» группирует по колонке «${part.by}», а её нет` });
      const rows = new Set((table.rows ?? []).map(r => rowKeyOf(r)));
      for (const row of part.rows ?? []) if (!rows.has(row)) out.push({ where, level: 'warn', text: tr`блок «${blockLabel(system, block.key)}»: в таблице «${table.label || part.table}» нет строки «${row}»` });
    }
  }
  return [...out, ...pageProblems(system)];
}

function pageProblems(system: System): Problem[] {
  const out: Problem[] = [];
  const where = { tab: 'sheet' as const };
  const pages = system.pages ?? [];
  const names = new Set<string>();
  for (const page of pages) {
    if (names.has(page.key)) out.push({ where, level: 'error', text: tr`страница листа «${pageLabel(system, page.key)}» названа дважды` });
    names.add(page.key);
  }
  if (pages.filter(page => page.top).length > 1) out.push({ where, level: 'error', text: tr`шапка листа одна, а страниц-шапок несколько` });
  const lists = new Map<string, string>();
  for (const block of system.blocks ?? []) {
    if (!block.list) continue;
    const was = lists.get(block.list);
    if (was) out.push({ where, level: 'error', text: tr`список «${SHEET_LISTS[block.list]}» стоит и в блоке «${blockLabel(system, was)}», и в «${blockLabel(system, block.key)}»` });
    else lists.set(block.list, block.key);
  }
  for (const block of system.blocks ?? []) {
    if (block.page && !names.has(block.page)) out.push({ where, level: 'error', text: tr`блок «${blockLabel(system, block.key)}» стоит на странице «${pageLabel(system, block.page)}», а её нет` });
    for (const kind of block.kinds ?? []) if (!system.tables?.[kind]) out.push({ where, level: 'warn', text: tr`блок «${blockLabel(system, block.key)}» показывает в снаряжении тип «${kind}», а его нет` });
    if (block.under && block.width) out.push({ where, level: 'warn', text: tr`блок «${blockLabel(system, block.key)}» стоит под предыдущим — ширину задаёт верхний блок, своя не действует` });
    if (block.phone) {
      const top = topPage(system);
      if (block.parent) out.push({ where, level: 'error', text: tr`блок «${blockLabel(system, block.key)}» вложен — как он выглядит на телефоне, решает верхний блок` });
      else if (top && pageOfBlock(system, block.key) === top.key) out.push({ where, level: 'error', text: tr`блок «${blockLabel(system, block.key)}» стоит в шапке листа — шапка видна на телефоне всегда` });
    }
    for (const part of block.parts) {
      if (!part.pin?.length) continue;
      const table = system.tables?.[part.table];
      if (!table) continue;
      const top = topPage(system);
      if (!top || pageOfBlock(system, block.key) !== top.key) { out.push({ where, level: 'error', text: tr`блок «${blockLabel(system, block.key)}» держит поля на виду при прокрутке, а стоит не в шапке листа` }); continue; }
      if (!isSingle(table)) { out.push({ where, level: 'error', text: tr`блок «${blockLabel(system, block.key)}» держит на виду колонки таблицы «${table.label || blockLabel(system, block.key)}» — на виду держат поля листа, а не таблицу со строками` }); continue; }
      const shown = part.columns ?? columnsOf(system, table).map(column => column.key);
      for (const column of part.pin.filter(key => !shown.includes(key))) out.push({ where, level: 'error', text: tr`блок «${blockLabel(system, block.key)}» держит на виду поле «${columnsOf(system, table)?.find(one => one.key === column)?.label ?? column}», а в блоке его нет` });
    }
    for (const part of block.parts) {
      if (!part.minor?.length) continue;
      const table = system.tables?.[part.table];
      if (!table) continue;
      if (isSingle(table)) { out.push({ where, level: 'error', text: tr`блок «${blockLabel(system, block.key)}» убирает на телефоне колонки, а «${table.label || blockLabel(system, block.key)}» — не таблица со строками` }); continue; }
      const shown = part.columns ?? columnsOf(system, table).map(column => column.key);
      const stray = part.minor.filter(column => !shown.includes(column));
      for (const column of stray) out.push({ where, level: 'error', text: tr`блок «${blockLabel(system, block.key)}» убирает на телефоне колонку «${columnsOf(system, table)?.find(one => one.key === column)?.label ?? column}», а в блоке её нет` });
      if (!stray.length && shown.every(column => part.minor!.includes(column))) out.push({ where, level: 'error', text: tr`блок «${blockLabel(system, block.key)}» убирает на телефоне все колонки таблицы «${table.label || blockLabel(system, block.key)}» — в строке ничего не останется` });
    }
  }
  if (pinnedTags(system).length > PIN_MAX) out.push({ where, level: 'warn', text: tr`на виду при прокрутке держится больше ${PIN_MAX} полей — на телефоне строка не уместится` });
  return out;
}

function orphanProblems(system: System, compendium?: Compendium): Problem[] {
  const out: Problem[] = [];
  const emitted = new Set<string>();
  const heardEvents = new Set<string>();
  for (const [id, effect] of Object.entries(system.effects)) {
    for (const event of chainsOfEffect(effect).flatMap(steps => emittedBy(steps, inputsOf(system, id)))) emitted.add(event);
    for (const handler of effect.on ?? []) {
      for (const event of emittedBy(handler.steps, inputsOf(system, id))) emitted.add(event);
      const heard = listenerOf(handler);
      if (heard.kind === 'call') heardEvents.add(heard.key);
    }
  }
  for (const key of emitted) {
    const called = system.effects[key];
    if (!called || called.steps?.length || called.returns?.length || heardEvents.has(key)) continue;
    out.push({
      where: { tab: 'effects', effect: key }, level: 'warn',
      text: tr`эффект «${called.label || key}» вызывают, но он ничего не делает: ни шагов, ни срабатываний`,
    });
  }
  const bound = new Set<string>();
  for (const [, kind] of kindsOf(system)) {
    for (const b of kind.bindings ?? []) bound.add(b.effect);
    for (const id of grantIds(kind.grants)) bound.add(id);
  }
  for (const id of system.grants ?? []) bound.add(id);
  for (const effect of Object.values(system.effects)) for (const id of effect.grants ?? []) bound.add(id);
  for (const record of recordsOf(compendium)) {
    for (const binding of record.bindings ?? []) bound.add(binding.effect);
    for (const id of grantIds(record.grants)) bound.add(id);
  }
  const pressed = new Set([...bound].filter(id => isPipeline(system.effects[id])));
  for (const kind of Object.values(system.sheets ?? {})) for (const id of grantIds(kind.grants)) if (isPipeline(system.effects[id])) pressed.add(id);
  for (const [id, effect] of Object.entries(system.effects)) {
    if (!emitted.has(id) || pressed.has(id) || !isPipeline(effect)) continue;
    for (const chain of chainsOf(id, effect)) {
      chain.steps.forEach((step, index) => {
        for (const key of new Set(emittedBy([step], inputsOf(system, id)))) {
          if (key === id || !pressed.has(key) || !system.effects[key]) continue;
          out.push({
            where: chain.where(index), level: 'warn',
            text: tr`«${effect.label || id}» — общий кусок, его вызывают другие эффекты, а сам он вызывает действие с кнопкой «${system.effects[key]?.label || key}»: общее не должно знать о действиях — вынесите нужное в отдельный эффект без кнопки и вызывайте его`,
          });
        }
      });
    }
  }
  if (compendium) {
    const called = new Set(calledOf(system).map(([key]) => key));
    for (const [id, effect] of Object.entries(system.effects)) {
      if (effect.activation !== 'manual' || bound.has(id) || called.has(id)) continue;
      out.push({
        where: { tab: 'effects', effect: id }, level: 'warn',
        text: tr`эффект «${effect.label ?? id}» никак не запускается: ни одна запись компендиума его не даёт`,
      });
    }
  }
  return out;
}

const ENGINE_WORDS = new Map<string, () => string>([
  [ROW, () => tr`так зовётся своя строка записи`],
  [HOLDER, () => tr`так зовётся лист, на котором висит эффект`],
  [DESK_NAME, () => tr`так зовётся стол`],
]);

const engineWord = (name: string | undefined): string | undefined => {
  if (!name) return undefined;
  for (const [key, word] of ENGINE_WORDS) if (key === name || everyLabel(key).includes(name)) return word();
  return undefined;
};

function paramProblems(system: System, compendium?: Compendium): Problem[] {
  const out: Problem[] = [];
  const fields = new Set(fieldsOf(system).map(f => f.tag));
  for (const [id, effect] of Object.entries(system.effects)) {
    for (const param of effect.params ?? []) {
      const word = engineWord(param.key);
      if (word) {
        out.push({
          where: { tab: 'effects', effect: id, part: 'params', key: param.key }, level: 'error',
          text: tr`вход «${param.label ?? param.key}» назван «${saidName(param.key)}» — это слово движка: ${word}; переименуйте вход`,
        });
      }
      if (!fields.has(param.key)) continue;
      out.push({
        where: { tab: 'effects', effect: id }, level: 'error',
        text: tr`вход «${param.label ?? param.key}» назван как поле «${param.key}» — в формулах шага победит поле; переименуйте вход`,
      });
    }
  }
  for (const [id, effect] of Object.entries(system.effects)) {
    for (const { steps, where: whereOf } of chainsOf(id, effect)) {
      steps.forEach((step, index) => {
        const raw = step as unknown as Record<string, unknown>;
        const applying = step.type === 'status' && raw.mode !== 'remove';
        if ((step.type !== 'emit' && !applying) || !raw.effect) return;
        const args = (raw.args ?? {}) as Record<string, unknown>;
        for (const choice of emittedChoices(system, id, raw.effect, applying ? compendium : undefined)) {
          const called = system.effects[choice];
          if (!called) continue;
          for (const param of called.params ?? []) {
            if (!applying && param.kind === 'roll' && !isBlank(args[param.key])) {
              const text = String((args[param.key] as { expr?: unknown } | null)?.expr ?? '');
              const lone = /^\s*@([\p{L}\p{N}_]+)\s*$/u.exec(text)?.[1];
              const step = lone ? steps.slice(0, index).find(one => one.id === lone) : undefined;
              const own = lone ? (effect.params ?? []).find(one => one.key === lone) : undefined;
              const fits = lone !== undefined && (step ? step.type === 'roll' : own ? own.kind === 'roll' : true);
              if (!fits) {
                out.push({
                  where: whereOf(index), level: 'error',
                  text: tr`во вход-бросок «${param.label ?? param.key}» вызова «${called.label ?? choice}» передан не бросок: нужно одно имя шага-броска или входа-броска`,
                });
              }
            }
            const passed = /^\s*@([\p{L}\p{N}_]+)\s*$/u.exec(String((args[param.key] as { expr?: unknown } | undefined)?.expr ?? ''))?.[1];
            const giver = passed ? (effect.params ?? []).find(one => one.key === passed && one.kind === 'choice' && one.from) : undefined;
            if (giver && param.kind === 'choice' && param.from && giver.from !== param.from) {
              const label = (table: string) => system.tables?.[table]?.label || table;
              const text = tr`во вход «${param.label ?? param.key}» ${applying ? tr`наложения` : tr`вызова`} «${called.label ?? choice}» передан вход «${giver.label ?? giver.key}» — это строка таблицы «${label(giver.from!)}», а нужна строка «${label(param.from)}»`;
              if (!out.some(p => sameWhere(p.where, whereOf(index)) && p.text === text)) out.push({ where: whereOf(index), level: 'error', text });
            }
            const stray = strayRow(system, param, args[param.key]);
            if (stray) {
              const home = Object.values(system.tables ?? {}).flatMap(table => (table.rows ?? []).map(row => ({ row, table }))).find(one => String(one.row.value) === stray.value);
              const shown = home ? tr`«${home.row.label || stray.value}» из таблицы «${home.table.label || ''}»` : `«${stray.value}»`;
              const text = tr`во вход «${param.label ?? param.key}» ${applying ? tr`наложения` : tr`вызова`} «${called.label ?? choice}» передано ${shown} — в таблице «${stray.table}» такой строки нет`;
              if (!out.some(p => sameWhere(p.where, whereOf(index)) && p.text === text)) out.push({ where: whereOf(index), level: 'error', text });
            }
            if (!isBlank(args[param.key]) || param.optional || param.ask || param.default !== undefined) continue;
            const effectName = `«${called.label ?? choice}»`;
            const inputName = `«${param.label ?? param.key}»`;
            out.push({
              where: whereOf(index),
              level: 'error',
              text: tr`${applying ? tr`наложение` : tr`вызов`} ${effectName} не заполняет его вход ${inputName}`,
            });
          }
        }
      });
    }
  }
  const kindBases = new Set(recordKinds(system)
    .map(([, kind]) => basedOn(kind)).filter((key): key is string => Boolean(key)));
  for (const [kind, spec] of recordKinds(system)) {
    if (kindBases.has(kind)) continue;
    const props = propKeysOf(spec);
    (spec.bindings ?? []).forEach((binding, index) => {
      const effect = system.effects[binding.effect];
      if (!effect) return;
      const args = argsWithProps(system, binding, props) ?? {};
      const table = tableOf(effect);
      for (const param of effect.params ?? []) {
        if (!isBlank(args[param.key]) || table[param.key]) continue;
        if (param.ask || param.optional || param.default !== undefined) continue;
        out.push({
          where: { tab: 'records', kind, part: 'bindings', binding: index }, level: 'error',
          text: tr`кнопка «${binding.label ?? effect.label ?? binding.effect}» не заполняет вход «${param.label ?? param.key}» эффекта «${effect.label ?? binding.effect}»${param.kind === 'sheet' ? tr` — у входа-листа в эффекте выберите «Приходит сам: цель»` : ''}`,
        });
      }
    });
  }
  return out;
}

const cellArgProblems = (effect: Effect, binding: Binding, where: Where): Problem[] =>
  (effect.params ?? []).filter(param => param.kind === 'field' && notACell(binding.args?.[param.key])).map(param => ({
    where, level: 'error' as const,
    text: tr`кнопка «${binding.label ?? effect.label ?? binding.effect}»: во вход «${param.label ?? param.key}» нужна клетка — свойство вещи или поле листа, а передано значение`,
  }));

function grantArgProblems(system: System, compendium?: Compendium): Problem[] {
  const out: Problem[] = [];
  const check = (list: readonly ItemGrant[] | undefined, where: Where, also: readonly ItemGrant[] = []): void => {
    const plain = new Set(plainGrants([...also, ...(list ?? [])]));
    for (const grant of list ?? []) {
      if (typeof grant === 'string') continue;
      const effect = system.effects[grant.effect];
      if (!effect) continue;
      const name = effect.label ?? grant.effect;
      if (isPipeline(effect)) {
        out.push({ where, level: 'error', text: tr`«${name}» — эффект с кнопкой: со входами его вызывает кнопка типа, а вещь его не выдаёт` });
        continue;
      }
      if (plain.has(grant.effect)) out.push({ where, level: 'error', text: tr`«${name}» выдан дважды: просто и со входами — оставьте один` });
      const params = effect.params ?? [];
      for (const key of Object.keys(grant.args ?? {})) {
        if (!params.some(param => param.key === key)) out.push({ where, level: 'error', text: tr`«${name}»: входа «${key}» у эффекта нет` });
      }
      for (const param of params) {
        const passed = !isBlank((grant.args ?? {})[param.key]);
        if (param.kind === 'field' && notACell((grant.args ?? {})[param.key])) out.push({ where, level: 'error', text: tr`«${name}»: во вход «${param.label ?? param.key}» нужна клетка — свойство вещи или поле листа, а передано значение` });
        if (param.ask) out.push({ where, level: 'error', text: tr`«${name}»: вход «${param.label ?? param.key}» спрашивает игрока — у выданного вещью спросить некого` });
        else if (!passed && !param.optional && param.default === undefined && param.kind !== 'sheet') {
          out.push({ where, level: 'error', text: tr`«${name}»: вход «${param.label ?? param.key}» не заполнен` });
        }
      }
      const keys = new Set(params.map(param => param.key));
      const read = [...namesUsedIn(...(effect.on ?? []).map(handler => handler.if), effect.modifiers)].filter(key => keys.has(key));
      for (const key of read) {
        const param = params.find(one => one.key === key)!;
        out.push({ where, level: 'error', text: tr`«${name}»: вход «${param.label ?? key}» читается в условии или правке — у выданного вещью входы видят только шаги` });
      }
      if ((effect.on ?? []).some(handler => handler.manual)) out.push({ where, level: 'error', text: tr`«${name}»: кнопка у выданного вещью со входами — одна на все вещи; сделайте кнопкой типа` });
      if ((effect.modifiers ?? []).some(mod => mod.kind === 'value')) out.push({ where, level: 'warn', text: tr`у «${name}» свои правки полей — со входами он висит на каждой вещи, и правки сложатся столько раз, сколько вещей` });
    }
  };
  for (const [kind, spec] of recordKinds(system)) check(spec.grants, { tab: 'records', kind, part: 'grants' });
  for (const record of recordsOf(compendium)) check(record.grants, { tab: 'book', record: record.id }, kindOfRecord(system, record)?.grants ?? []);
  for (const record of recordsOf(compendium)) {
    const own = new Set(plainGrants(record.grants));
    for (const grant of argGrants(kindOfRecord(system, record)?.grants)) {
      if (own.has(grant.effect)) out.push({ where: { tab: 'book', record: record.id }, level: 'error', text: tr`«${system.effects[grant.effect]?.label ?? grant.effect}» выдан дважды: просто и со входами — оставьте один` });
    }
  }
  return out;
}

const namesUsedIn = (...parts: unknown[]): Set<string> =>
  new Set(parts.flatMap(part => exprsIn(part)).flatMap(expr => formulaDeps(expr) ?? []).map(dep => dep.split('.')[0]!));

export function heardLabel(system: System, heard: Listener): string {
  switch (heard.kind) {
    case 'seen': return seenLabel();
    case 'rolled': return rolledLabel();
    case 'call': return system.effects?.[heard.key]?.label || system.tags?.[heard.key]?.label || heard.key;
    case 'moment': return MOMENTS[heard.key as keyof typeof MOMENTS] ?? heard.key;
    case 'field': return tr`${fieldOf(system, heard.key)?.label ?? heard.key} стало верным`;
    case 'gained': return `${system.effects?.[heard.key]?.label || heard.key} ${HEARD_WORDS.attach}`;
    case 'lost': return `${system.effects?.[heard.key]?.label || heard.key} ${HEARD_WORDS.detach}`;
    default: return '';
  }
}

const shadowedInputs = (params: readonly Param[], sheets: ReadonlySet<string>, values: ReadonlySet<string>, used: ReadonlySet<string>): Param[] =>
  params.filter(param => used.has(param.key) && (sheets.has(param.key) || (param.kind !== 'sheet' && values.has(param.key))));

function nameClashProblems(system: System): Problem[] {
  const out: Problem[] = [];
  for (const [id, effect] of Object.entries(system.effects ?? {})) {
    const params = effect.params ?? [];
    if (!params.length) continue;
    const report = (where: Where, param: Param, source: string) => out.push({
      where, level: 'error',
      text: tr`вход «${param.label || param.key}» у «${effect.label || id}» совпадает с «${saidName(param.key)}» у «${source}»: здесь «${saidName(param.key)}» — значение «${source}». Переименуйте свой вход`,
    });
    (effect.on ?? []).forEach((handler, index) => {
      const heard = listenerOf(handler);
      const names = heardNames(system, heard);
      const used = namesUsedIn(handler.if, handler.steps, handler.cost);
      for (const param of shadowedInputs(params, new Set(names.sheets), new Set(names.seeds), used)) {
        report({ tab: 'effects', effect: id, part: 'on', handler: index }, param, heardLabel(system, heard));
      }
    });
    for (const mod of effect.modifiers ?? []) {
      if (mod.kind !== 'edit' || mod.call === ANY_ACTION) continue;
      const names = callNamesOf(system, mod.call);
      const used = namesUsedIn(mod.if, mod.value);
      const source = mod.call === ROLL_CALL ? CALL_WORDS.roll.label : system.effects?.[mod.call]?.label || mod.call;
      for (const param of shadowedInputs(params, new Set(names.sheets), new Set(names.values), used)) {
        report({ tab: 'effects', effect: id, part: 'modifiers' }, param, source);
      }
    }
  }
  return out;
}

function bareReads(source: string): string[] {
  let ast: Node;
  try { ast = compile(source).ast; } catch { return []; }
  const out: string[] = [];
  const guardedIn = (node: Node, into: Set<string>): void => {
    if (node.kind === 'Call' && node.name === 'known') for (const arg of node.args) if (arg.kind === 'Ref') into.add(arg.tag);
    if (node.kind === 'Call') node.args.forEach(arg => guardedIn(arg, into));
    if (node.kind === 'Unary') guardedIn(node.operand, into);
    if (node.kind === 'Binary') { guardedIn(node.left, into); guardedIn(node.right, into); }
  };
  const visit = (node: Node, safe: ReadonlySet<string>): void => {
    switch (node.kind) {
      case 'Ref': if (!safe.has(node.tag)) out.push(node.tag); return;
      case 'Pick': if (!safe.has(node.tag)) out.push(node.tag); visit(node.key, safe); return;
      case 'Unary': visit(node.operand, safe); return;
      case 'Binary': visit(node.left, safe); visit(node.right, safe); return;
      case 'Call': if (node.name !== 'known') node.args.forEach(arg => visit(arg, safe)); return;
      case 'Conditional': {
        const guarded = new Set(safe);
        guardedIn(node.test, guarded);
        visit(node.test, safe);
        visit(node.then, guarded);
        visit(node.otherwise, safe);
        return;
      }
      default:
    }
  };
  visit(ast, new Set());
  return out;
}

const exprOf = (ref: unknown): string => (ref && typeof ref === 'object' && 'expr' in ref ? String((ref as { expr: unknown }).expr) : '');

const headOf = (name: string): string => name.split('.')[0]!;

function unknownProblems(system: System): Problem[] {
  const out: Problem[] = [];
  const writes = (steps: readonly Step[] | undefined, lost: ReadonlySet<string>, needsPath: boolean): { index: number; name: string }[] =>
    (steps ?? []).flatMap((step, index) => {
      if (step.type !== 'apply') return [];
      const one = step as { target?: unknown; value?: unknown };
      const to = /^\s*@([\p{L}\p{N}_]+)/u.exec(exprOf(one.target))?.[1];
      if (!to || lost.has(to)) return [];
      const read = bareReads(exprOf(one.value)).find(name => lost.has(headOf(name)) && (!needsPath || name.includes('.')));
      return read ? [{ index, name: read }] : [];
    });
  for (const [id, effect] of Object.entries(system.effects ?? {})) {
    const own = new Set((effect.params ?? []).map(param => param.key));
    (effect.on ?? []).forEach((handler, index) => {
      if (!(handler as { manual?: boolean }).manual) return;
      const heard = heardNames(system, listenerOf(handler));
      const lost = new Set([...heard.sheets, ...heard.seeds].filter(name => !own.has(name) && name !== SERVICE.holder && name !== SERVICE.tags));
      const where = { tab: 'effects' as const, effect: id, part: 'on' as const, handler: index };
      const paid = exprsIn(handler.cost).flatMap(bareReads).find(name => lost.has(headOf(name)));
      if (paid) out.push({ where, level: 'warn', text: tr`плата читает «${saidName(headOf(paid))}» — его даёт то, что подписка слышит, а кнопкой его не будет: плата не посчитается. Запас — «если(известно(…), …, …)»` });
      for (const found of writes(handler.steps, lost, false)) {
        out.push({ where: { ...where, step: found.index }, level: 'warn', text: tr`шаг пишет на известный лист «${saidName(headOf(found.name))}» — его даёт то, что подписка слышит, а кнопкой его не будет: шаг не выполнится. Запас — «если(известно(…), …, …)»` });
      }
    });
    if (!isPipeline(effect)) continue;
    const roles = tableOf(effect);
    const aimed = (effect.params ?? []).filter(param => param.kind === 'sheet' && roles[param.key] === 'targets');
    if (!aimed.length) continue;
    const lost = new Set(aimed.flatMap(param => [param.key, ...(param.item?.key ? [param.item.key] : [])]));
    for (const found of writes(effect.steps, lost, true)) {
      out.push({ where: { tab: 'effects', effect: id, part: 'steps', step: found.index }, level: 'warn', text: tr`шаг пишет на известный лист «${found.name.split('.').map(saidName).join(' · ')}» — значение с листа цели: без цели его не будет, шаг не выполнится. Запас — «если(известно(…), …, …)»` });
    }
  }
  return out;
}

function recordCellProblems(system: System, compendium?: Compendium): Problem[] {
  const flat = flattenSystem(system, true);
  const fields = new Set(fieldsOf(flat).map(field => field.tag));
  const out: Problem[] = [];
  const check = (where: Where, table: Table | undefined, modifiers: readonly Modifier[] | undefined) => {
    const shared = columnsOf(system, table).map(column => column.key).filter(key => fields.has(key));
    if (!shared.length) return;
    for (const mod of modifiers ?? []) {
      if (mod.kind !== 'value') continue;
      const used = namesUsedIn(mod.if, mod.value);
      for (const key of shared) {
        if (used.has(key)) out.push({ where, level: 'warn', text: tr`«${key}» — поле листа; клетку записи берут у строки: в списке «${NAME_LABELS.row}» → «${key}»` });
      }
    }
  };
  for (const [id, table] of recordKinds(flat)) check({ tab: 'records', kind: id, part: 'modifiers' }, table, table.modifiers);
  const records = new Map([...(flat.library ?? []), ...recordsOf(compendium)].map(record => [record.id, record]));
  for (const record of records.values()) {
    check({ tab: 'book', record: record.id, part: 'modifiers' }, record.table ? flat.tables?.[record.table] : undefined, record.modifiers);
  }
  return out;
}

function perTargetProblems(system: System): Problem[] {
  const out: Problem[] = [];
  const readsOf = (step: unknown, keys: Set<string>): string[] => {
    const found = new Set<string>();
    const walk = (value: unknown): void => {
      if (Array.isArray(value)) { value.forEach(walk); return; }
      if (!value || typeof value !== 'object') return;
      const expr = (value as { expr?: unknown }).expr;
      if (typeof expr === 'string') {
        let deps: readonly string[] = [];
        try { deps = compile(expr).deps; } catch { deps = []; }
        for (const dep of deps) { const head = dep.split('.')[0]!; if (keys.has(head)) found.add(head); }
      }
      Object.values(value).forEach(walk);
    };
    walk(step);
    return [...found];
  };
  for (const [id, effect] of Object.entries(system.effects)) {
    const each = (effect.params ?? []).filter(param => (param as { perTarget?: boolean }).perTarget);
    if (!each.length) continue;
    const keys = new Set(each.map(param => param.key));
    const steps = effect.steps ?? [];
    const loop = steps.findIndex(step => loopsAt(step) && (step as { of?: unknown }).of);
    for (const param of each) {
      const name = param.label ?? param.key;
      if (!param.ask) out.push({ where: { tab: 'effects', effect: id, key: param.key, part: 'params' }, level: 'error', text: tr`вход «${name}» спрашивается для каждой цели — ему нужен вопрос игроку («Спросить»)` });
      if (loop < 0) out.push({ where: { tab: 'effects', effect: id, key: param.key, part: 'params' }, level: 'error', text: tr`вход «${name}» — для каждой цели, а «${STEP_WORDS.each.label}» по целям у эффекта нет` });
    }
    (effect.cost ?? []).forEach((step, index) => {
      for (const key of readsOf(step, keys)) out.push({ where: { tab: 'effects', effect: id, step: index, part: 'cost' }, level: 'error', text: tr`«${key}» — своё у каждой цели, в «Плате» его не прочесть` });
    });
    steps.slice(0, Math.max(loop, 0)).forEach((step, index) => {
      for (const key of readsOf(step, keys)) out.push({ where: { tab: 'effects', effect: id, step: index }, level: 'error', text: tr`«${key}» — своё у каждой цели, до «${STEP_WORDS.each.label}» его не прочесть` });
    });
  }
  return out;
}

function aimProblems(system: System): Problem[] {
  const out: Problem[] = [];
  for (const [id, effect] of Object.entries(system.effects)) {
    for (const param of effect.params ?? []) {
      if (param.count === undefined && param.repeat === undefined) continue;
      const where = { tab: 'effects' as const, effect: id, key: param.key, part: 'params' as const };
      const name = param.label ?? param.key;
      if (param.kind !== 'sheet' || !param.many) {
        out.push({ where, level: 'error', text: tr`«сколько целей» и «можно повторять» бывают только у входа-списка листов, а «${name}» не такой` });
        continue;
      }
      if (param.repeat && (effect.params ?? []).some(other => other.perTarget)) {
        out.push({ where, level: 'error', text: tr`у «${name}» цели можно повторять, а среди входов есть «для каждой цели»: его значение ведётся по листу — с повтором листа не сочетается` });
      }
    }
  }
  return out;
}

function measureProblems(system: System): Problem[] {
  const out: Problem[] = [];
  for (const [id, effect] of Object.entries(system.effects)) {
    for (const param of effect.params ?? []) {
      if (!param.measure) continue;
      const where = { tab: 'effects' as const, effect: id, key: param.key, part: 'params' as const };
      const name = param.label ?? param.key;
      if (!param.ask) out.push({ where, level: 'error', text: tr`вход «${name}» заполняется дистанцией до цели — ему нужен вопрос («Спросить»), дистанцию можно поправить` });
      if (!system.grid) out.push({ where, level: 'warn', text: tr`вход «${name}» заполняется дистанцией, а сетки поля в правилах нет — подставлять нечего` });
      if (param.kind === 'choice' && !hasBands(system, param.from)) out.push({ where, level: 'error', text: tr`вход «${name}» — выбор из таблицы без границ «от» и «до»: по дистанции строку не найти` });
      if (param.kind && param.kind !== 'number' && param.kind !== 'choice' && param.kind !== 'boolean') out.push({ where, level: 'error', text: tr`вход «${name}»: по полю заполняется только число, выбор из таблицы или да/нет` });
    }
  }
  for (const [id, table] of Object.entries(system.tables ?? {})) {
    for (const column of columnsOf(system, table)) {
      if (!column.bound) continue;
      if (column.kind && column.kind !== 'number') out.push({ where: { tab: 'rules', section: 'tables', key: id }, level: 'error', text: tr`таблица «${table.label || id}»: граница дистанции «${column.label || column.key}» — только число` });
    }
    const bounds = columnsOf(system, table).filter(column => column.bound);
    for (const row of table.rows ?? []) {
      for (const column of bounds) {
        const cell = (row.cells as Record<string, unknown> | undefined)?.[column.key];
        if (cell !== undefined && cell !== null && cell !== '' && typeof cell !== 'number') {
          out.push({ where: { tab: 'rules', section: 'tables', key: id }, level: 'error', text: tr`таблица «${table.label || id}», строка «${String(row.label ?? row.value)}»: граница дистанции «${column.label || column.key}» — только число, не формула` });
        }
      }
    }
    const twice = (['from', 'to'] as const).filter(bound => columnsOf(system, table).filter(column => column.bound === bound).length > 1);
    for (const bound of twice) out.push({ where: { tab: 'rules', section: 'tables', key: id }, level: 'error', text: tr`таблица «${table.label || id}»: граница «${bound === 'from' ? tr`от` : tr`до`}» отмечена у двух колонок` });
  }
  return out;
}

export function lintSystem(system: System, compendium?: Compendium, lang?: string): Problem[] {
  return inAskedTongue(lang, () => lintSystemIn(system, compendium));
}

function lintSystemIn(raw: System, compendium?: Compendium): Problem[] {
  const system = compendium ? bookView(raw, withLibrary(raw, compendium)) : raw;
  const found = [...lintWorldIn(system, compendium), ...(compendium ? bookKeyProblems(system, compendium) : [])];
  return compendium ? found.map(problem => inBook(system, problem)) : found;
}

function inBook(system: System, problem: Problem): Problem {
  const where = problem.where;
  const origin = where.effect ? bookOrigin(system, where.effect) : undefined;
  if (origin) return { ...problem, where: { ...where, tab: 'book', ...('record' in origin ? { record: origin.record } : {}) } };
  if (where.tab === 'rules' && where.section === 'tags' && where.key && isBookTag(system, where.key)) return { ...problem, where: { tab: 'book', key: where.key, section: 'tags' } };
  return problem;
}

function bookKeyProblems(system: System, compendium: Compendium): Problem[] {
  const out: Problem[] = [];
  const book = withLibrary(system, compendium);
  const seen = new Map<string, BookOrigin>();
  const whereOf = (key: string, origin: BookOrigin): Where => ({ tab: 'book', effect: key, ...('record' in origin ? { record: origin.record } : {}) });
  for (const [key, effect, origin] of bookEffects(book)) {
    const label = effect.label ?? key;
    if (seen.has(key)) out.push({ where: whereOf(key, origin), level: 'error', text: tr`ключ эффекта «${label}» в книге встречается дважды — переименуйте один` });
    else if (!bookOrigin(system, key) && system.effects[key]) out.push({ where: whereOf(key, origin), level: 'error', text: tr`ключ эффекта «${label}» занят эффектом правил — переименуйте` });
    seen.set(key, origin);
  }
  for (const key of Object.keys(compendium.tags ?? {})) {
    if (!isBookTag(system, key)) out.push({ where: { tab: 'book', section: 'tags', key }, level: 'error', text: tr`ключ метки «${compendium.tags![key]!.label ?? key}» занят меткой правил — переименуйте` });
  }
  const ownerOf = (from: Where): string | null => {
    if (from.effect) {
      const origin = bookOrigin(system, from.effect);
      return origin && 'record' in origin ? origin.record : null;
    }
    return from.tab === 'book' && from.record ? from.record : null;
  };
  const cellRefs: Reference[] = recordsOf(book).flatMap(record => {
    const columns = typeColumns(system, record.table);
    return columns.filter(column => column.kind === 'effect').flatMap(column => {
      const cell = record.cells?.[column.key];
      return typeof cell === 'string' && cell ? [{ kind: 'effect' as const, key: cell, from: { tab: 'book' as const, record: record.id, key: column.key } }] : [];
    });
  });
  const told = new Set<string>();
  for (const ref of [...referencesOf(system, book), ...cellRefs]) {
    if (ref.kind !== 'effect') continue;
    const origin = bookOrigin(system, ref.key);
    if (!origin || !('record' in origin) || ownerOf(ref.from) === origin.record) continue;
    const mark = `${JSON.stringify(ref.from)}|${ref.key}`;
    if (told.has(mark)) continue;
    told.add(mark);
    const home = recordsOf(book).find(record => record.id === origin.record);
    out.push({ where: ref.from, level: 'error', text: tr`эффект «${system.effects[ref.key]?.label ?? ref.key}» — свой у записи «${home?.label ?? origin.record}»; общий для нескольких записей перенесите в общие эффекты книги` });
  }
  return out;
}

function lintWorldIn(system: System, compendium?: Compendium): Problem[] {
  const declared = declaredOf(system);
  const out: Problem[] = [...perTargetProblems(system), ...aimProblems(system), ...measureProblems(system), ...langProblems(system), ...grantArgProblems(system, compendium), ...moduleUseProblems(system), ...widgetProblems(system), ...growProblems(system), ...(compendium ? growRecordProblems(system, withLibrary(system, compendium)) : [])];

  for (const [id, effect] of Object.entries(system.effects)) {
    for (const chain of chainsOf(id, effect)) {
      out.push(...stepProblems(chain.steps, chain.where));
      out.push(...rollStepProblems(system, effect, chain.steps, chain.where));
      chain.steps.forEach((step, index) => {
        if (exprsIn(step).some(throwsDice)) out.push({ where: chain.where(index), level: 'error', text: step.type === 'roll-plus' ? diceInAddend() : diceByStep() });
        if (step.type === 'show') out.push(...showProblems(system, step as unknown as { own?: unknown }, chain.where(index)));
        if (step.type === 'show' && chain.part === 'cost') out.push({ where: chain.where(index), level: 'error', text: tr`«Показать» в плате не проигрывается — поставьте шаг после платы` });
      });
      const loops = chain.steps.flatMap((step, index) => (registry.get(step.type)?.loops ? [index] : []));
      for (const index of loops.slice(1)) {
        out.push({ where: chain.where(index), level: 'error', text: tr`«${STEP_WORDS.each.label}» в цепочке может быть только один` });
      }
      const arms = armsOf(chain.steps);
      for (const found of balance(chain.steps)) out.push({ where: chain.where(found.index), level: 'error', text: found.problem });
      for (const index of loops) {
        if (inBlock(arms, index)) out.push({ where: chain.where(index), level: 'error', text: tr`«${STEP_WORDS.each.label}» не ставится внутрь «Если» — цикл только верхним уровнем` });
      }
      const outputsOfCall = new Map<string, { label: string; keys: Set<string> }>();
      chain.steps.forEach((step, index) => {
        const called = (step as { effect?: unknown }).effect;
        const returns = step.type === 'emit' && step.id && typeof called === 'string' ? system.effects[called]?.returns : undefined;
        if (step.id && !returns?.length) outputsOfCall.delete(String(step.id));
        if (returns?.length) {
          outputsOfCall.set(String(step.id), { label: system.effects[String(called)]?.label ?? String(called), keys: new Set([...returns.map(column => column.key), 'amount', 'incoming', 'event', 'tags']) });
          return;
        }
        if (!outputsOfCall.size) return;
        const text = JSON.stringify(step);
        for (const [id, known] of outputsOfCall) {
          for (const found of text.matchAll(new RegExp(`@${id.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\.([\\p{L}\\p{N}_]+)`, 'gu'))) {
            if (!known.keys.has(found[1]!)) out.push({ where: chain.where(index), level: 'error', text: tr`у «${known.label}» нет итога «${found[1]}»` });
          }
        }
      });
      chain.steps.forEach((step, index) => {
        if (step.if !== undefined && !isFlow(step)) out.push({ where: chain.where(index), level: 'error', text: tr`у шага своё условие — условие теперь ставится блоком «Если»` });
        const cond = (step.if as { expr?: unknown } | undefined)?.expr;
        if (isFlow(step) && step.if !== undefined && (typeof cond !== 'string' || !cond.trim())) {
          out.push({ where: chain.where(index), level: 'error', text: tr`не заполнено: условие` });
        }
        if (flowOf(step.type) === 'alt' || flowOf(step.type) === 'open') {
          const next = chain.steps[index + 1];
          if (!next || flowOf(next.type) === 'alt' || flowOf(next.type) === 'close') out.push({ where: chain.where(index), level: 'warn', text: tr`пустая ветка — в ней нет шагов` });
        }
      });
      chain.steps.forEach((step, index) => {
        if (step.id && declared.field.has(String(step.id))) {
          out.push({
            where: chain.where(index), level: 'warn',
            text: tr`${STEP.one} «${stepSaid(step)}» назван как поле листа — в формулах «${stepSaid(step)}» прочтёт поле, а не результат ${STEP.gen}`,
          });
        }
        const input = step.id ? (effect.params ?? []).find(param => param.key === step.id) : undefined;
        if (input) {
          out.push({
            where: chain.where(index), level: 'warn',
            text: input.kind === 'sheet'
              ? tr`${STEP.one} «${stepSaid(step)}» назван как вход «${input.label || input.key}» — «${stepSaid(step)}» всегда читает ${SHEET.one}, результат ${STEP.gen} так не прочесть; лучше переименовать ${STEP.one}`
              : tr`${STEP.one} «${stepSaid(step)}» назван как вход «${input.label || input.key}» — до ${STEP.gen} «${stepSaid(step)}» читает вход, после — результат ${STEP.gen}; лучше переименовать ${STEP.one}`,
          });
        }
        const graded = chain.steps.some(other => other.type === 'check' && Array.isArray((other as { degrees?: unknown }).degrees));
        const ranked = [SUCCESS_NAME, MARGIN_NAME].filter(name => graded && (step.id === name || (index === 0 && (effect.params ?? []).some(param => param.key === name))));
        for (const name of ranked) {
          out.push({
            where: chain.where(index), level: 'warn',
            text: tr`«${saidName(name)}» в условиях ступеней проверки значит её ${name === SUCCESS_NAME ? tr`успех` : tr`степени`} — ${step.id === name ? STEP.one : tr`вход`} с этим именем там не прочесть; лучше переименовать`,
          });
        }
        const word = engineWord(step.id);
        if (word) {
          out.push({
            where: chain.where(index), level: 'error',
            text: tr`${STEP.one} не может зваться «${saidName(step.id ?? '')}» — это слово движка: ${word}`,
          });
        }
      });
    }
  }

  for (const [id, effect] of Object.entries(system.effects)) {
    (effect.on ?? []).forEach((handler, index) => {
      const heard = listenerOf(handler);
      if (heard.kind !== 'call') return;
      const calls = new Map<string, { label: string; keys: Set<string> }>();
      for (const source of sourcesOf(system, heard.key)) {
        for (const step of source.steps ?? []) {
          const called = (step as { effect?: unknown }).effect;
          const returns = step.type === 'emit' && step.id && typeof called === 'string' ? system.effects[called]?.returns : undefined;
          if (returns?.length) calls.set(String(step.id), { label: system.effects[String(called)]?.label ?? String(called), keys: new Set([...returns.map(column => column.key), 'amount', 'incoming', 'event', 'tags']) });
        }
      }
      const text = JSON.stringify({ if: handler.if, steps: handler.steps, cost: handler.cost });
      for (const [step, known] of calls) {
        for (const found of text.matchAll(new RegExp(`@${step.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\.([\\p{L}\\p{N}_]+)`, 'gu'))) {
          if (!known.keys.has(found[1]!)) out.push({ where: { tab: 'effects', effect: id, part: 'on', handler: index }, level: 'error', text: tr`у «${known.label}» нет итога «${found[1]}»` });
        }
      }
    });
  }

  const chainOf = (where: Where): Step[] | undefined => stepsAt(system, where);
  const named = referencesOf(system, compendium).filter(ref => {
    if (ref.kind !== 'field' || ref.from.step === undefined) return true;
    const steps = chainOf(ref.from);
    return !(steps && earlierIds(steps, ref.from.step).has(ref.key));
  });
  const refs = named.filter(ref => ref.scope !== 'condition');
  out.push(...refProblems(refs, declared, ref => {
    const steps = chainOf(ref.from);
    return Boolean(steps && ref.from.step !== undefined && earlierIds(steps, ref.from.step).has(ref.key));
  }, system));

  out.push(...listenerProblems(system));
  out.push(...shapeProblems(system, compendium));
  out.push(...cycleProblems(system));
  out.push(...paramProblems(system, compendium));
  out.push(...nameClashProblems(system));
  out.push(...unknownProblems(system));
  out.push(...recordCellProblems(system, compendium));
  out.push(...orphanProblems(system, compendium));
  out.push(...sheetKindProblems(system), ...layoutProblems(system));
  out.push(...editProblems(system, compendium));
  out.push(...rollEditProblems(system));
  out.push(...anchorModeProblems(system));
  out.push(...tagReachProblems(system, compendium));
  out.push(...rollerlessProblems(system, compendium));
  out.push(...namingProblems(system, compendium));
  out.push(...dieCountProblems(system));
  out.push(...handlerDiceProblems(system));
  const told = new Set<string>();
  out.push(...sharedRollProblems(system, told));
  out.push(...rollTotalProblems(system, told));
  out.push(...declaredStageProblems(system));
  out.push(...costProblems(system));
  out.push(...seenProblems(system));
  out.push(...fieldRollProblems(system), ...viewProblems(system));
  out.push(...fieldNameProblems(system));
  out.push(...rowNameProblems(system));
  out.push(...labelTwinProblems(system));
  out.push(...tableFieldProblems(system));
  out.push(...startProblems(system), ...sampleProblems(system), ...noteProblems(system, named), ...roleProblems(system), ...healthProblems(system), ...perTurnProblems(system), ...tableRuleProblems(system));
  out.push(...tableFormProblems(system, compendium));
  for (const found of [...variantProblems(system), ...cellScopeProblems(system)]) {
    if (!out.some(p => sameWhere(p.where, found.where) && p.text === found.text)) out.push({ where: found.where, level: 'error', text: found.text });
  }
  out.push(...danglingRows(system, compendium).map(d => ({ where: d.where, level: 'error' as const, text: d.text })));
  out.push(...recordFillProblems(system, compendium));
  const seen = new Set<string>();
  const precise = out.filter(problem => problem.text !== diceAnywhere() && diceTexts().some(text => problem.text.includes(text)));
  return out.filter(problem => {
    if (problem.text === diceAnywhere() && precise.some(other => sameWhere(other.where, problem.where))) return false;
    const key = `${problem.level}|${problem.text}|${JSON.stringify(problem.where)}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

export function lintCompendium(system: System, compendium: Compendium, lang?: string): Problem[] {
  return inAskedTongue(lang, () => lintCompendiumIn(system, compendium));
}

function lintCompendiumIn(system: System, compendium: Compendium): Problem[] {
  return lintSystem(system, compendium).filter(p => p.where.tab === 'book');
}

function recordFillProblems(system: System, compendium?: Compendium): Problem[] {
  const out: Problem[] = [];
  for (const record of recordsOf(compendium)) {
    const kind = kindOfRecord(system, record);
    if (!kind) continue;
    const where = { tab: 'book' as const, record: record.id };
    const columns = typeColumns(system, record.table);
    for (const key of propsNeeded(system, kind, bindingsShown(record, system))) {
      const value = record.cells?.[key];
      if (value !== undefined && value !== null && value !== '') continue;
      const column = columns.find(one => one.key === key);
      if (column?.expr !== undefined) continue;
      const label = column?.label ?? key;
      out.push({ where, level: 'error', text: tr`не заполнено «${label}»` });
    }
    const known = new Set(columns.map(column => column.key));
    for (const key of Object.keys(record.cells ?? {})) {
      if (known.has(key)) continue;
      out.push({ where, level: 'warn', text: tr`есть значение «${key}» для свойства, которого в правилах нет` });
    }
  }
  return out;
}

function langProblems(system: System): Problem[] {
  const out: Problem[] = [];
  const langs = langsOf(system);
  const where = { tab: 'rules' as const, section: 'langs' };
  langs.forEach((lang, at) => {
    if (langs.indexOf(lang) !== at) out.push({ where, level: 'error', text: tr`язык «${langWord(lang)}» в списке языков дважды` });
  });
  for (const [lang, missing] of untranslated(system)) {
    if (!missing.length) continue;
    const shown = missing.slice(0, 3).map(entry => `«${entry.text}»`).join(', ');
    out.push({
      where: { ...where, key: lang }, level: 'warn',
      text: tr`перевод на ${langWord(lang)}: без перевода подписей — ${missing.length} (например ${shown}${missing.length > 3 ? ' …' : ''})`,
    });
  }
  return out;
}

export const errorsOf = (problems: Problem[]): Problem[] => problems.filter(p => p.level === 'error');

const SECTION_WORDS: Record<string, string> = live({
  grants: 'действуют на всех', initiative: 'инициатива', roll_edits: 'правки броска',
  tables: 'таблицы', constants: 'кости', groups: 'блоки', vitals: 'здоровье', langs: 'языки', desk: 'стол', modules: 'модули',
});

const quoted = (label: string | undefined, key: string): string => `«${label || key}»`;

export function describeWhere(where: Where, system: System, compendium?: Compendium, lang?: string): string {
  return inAskedTongue(lang, () => describeWhereIn(where, system, compendium));
}

function describeWhereIn(where: Where, system: System, compendium?: Compendium): string {
  const parts: string[] = [];
  if (where.tab === 'sheet') {
    parts.push(TABS.sheet);
    if (where.field) parts.push(tr`поле ${quoted(fieldOf(system, where.field)?.label, where.field)}`);
  } else if (where.tab === 'effects') {
    parts.push(TABS.effects);
    if (where.effect) parts.push(tr`эффект ${quoted(system.effects[where.effect]?.label, where.effect)}`);
    if (where.step !== undefined) parts.push(`${STEP.one} ${where.step + 1}`);
    if (where.handler !== undefined) parts.push(tr`«когда» №${where.handler + 1}`);
    if (where.part === 'on') parts.push(tr`когда срабатывает`);
    if (where.part === 'attach') parts.push(tr`при наложении`);
    if (where.part === 'detach') parts.push(tr`при спадании`);
    if (where.part === 'modifiers') parts.push(tr`модификаторы`);
    if (where.part === 'cost') parts.push(tr`чего стоит`);
    if (where.part === 'params') parts.push(tr`что приходит ${quoted(system.effects[where.effect ?? '']?.params?.find(p => p.key === where.key)?.label, where.key ?? '')}`);
  } else if (where.tab === 'rules') {
    parts.push(TABS.rules);
    if (where.section) parts.push(SECTION_WORDS[where.section] ?? where.section);
    if (where.step !== undefined) parts.push(`${STEP.one} ${where.step + 1}`);
  } else if (where.tab === 'records') {
    parts.push(where.kind && system.sheets?.[where.kind] ? tr`${TABS.sheet} · тип листа` : TABS.records);
    if (where.kind) parts.push(quoted(kindOf(system, where.kind)?.label, where.kind));
    if (where.binding !== undefined) parts.push(tr`кнопка ${where.binding + 1}`);
    else if (where.part === 'modifiers') parts.push(tr`модификаторы`);
    else if (where.part === 'props') parts.push(tr`свойство ${quoted(columnsOf(system, kindOf(system, where.kind))?.find(p => p.key === where.key)?.label, where.key ?? '')}`);
  } else if (where.tab === 'book') {
    parts.push(tr`Компендиум`);
    if (where.record) {
      const found = [...recordsOf(compendium), ...system.library ?? []].find(r => r.id === where.record);
      parts.push(tr`запись ${quoted(found?.label, where.record)}`);
    }
    if (where.effect) {
      const own = bookEffects(withLibrary(system, compendium)).find(([key]) => key === where.effect)?.[1];
      parts.push(tr`эффект ${quoted(own?.label, where.effect)}`);
      if (where.step !== undefined) parts.push(`${STEP.one} ${where.step + 1}`);
    } else if (where.section === 'tags' && where.key) {
      parts.push(tr`метка ${quoted(compendium?.tags?.[where.key]?.label, where.key)}`);
    }
  }
  return parts.join(' · ');
}

function rowLoopProblems(system: System, effect: Effect, steps: Step[], index: number, at: Where): Problem[] {
  const out: Problem[] = [];
  const raw = steps[index] as { rows?: unknown; as?: unknown };
  const id = String(raw.rows ?? '');
  const table = system.tables?.[id];
  if (!table) return [{ where: at, level: 'error', text: tr`«для каждой строки»: таблицы «${id}» нет` }];
  const label = table.label || id;
  if (isRange(system, table)) out.push({ where: at, level: 'error', text: tr`у таблицы «${label}» строки — промежутки, у них нет значения: перебирать нечего` });
  else if (!(table.rows ?? []).length) out.push({ where: at, level: 'error', text: tr`у таблицы «${label}» строк нет — перебирать нечего` });
  const as = typeof raw.as === 'string' ? raw.as.trim() : '';
  if (!as) {
    out.push({ where: at, level: 'error', text: tr`«для каждой строки «${label}»»: не сказано, как зовётся строка` });
    return out;
  }
  const taken: [boolean, string][] = [
    [(effect.params ?? []).some(param => param.key === as), tr`вход эффекта`],
    [steps.some(step => step.id === as), STEP.one],
    [as === HOLDER || as === DESK_NAME || as === ROW, tr`слово движка`],
    [hasField(system, as), tr`поле листа`],
    [Boolean(system.tables?.[as]), tr`таблица`],
    [recordKinds(system).some(([, kind]) => columnsOf(system, kind).some(prop => prop.key === as)), tr`свойство записи`],
  ];
  const clash = taken.find(([hit]) => hit);
  if (clash) out.push({ where: at, level: 'error', text: tr`имя строки «${saidName(as)}» уже занято: так зовётся ${clash[1]}` });
  return out;
}

function shapeProblems(system: System, compendium?: Compendium): Problem[] {
  const out: Problem[] = [];
  const called = new Set(Object.entries(system.effects).flatMap(([key, effect]) => [
    effect.steps ?? [], effect.cost ?? [], effect.attach ?? [], effect.detach ?? [],
    ...(effect.on ?? []).map(handler => handler.cost ?? []),
  ].flatMap(steps => emittedBy(steps, inputsOf(system, key)))));
  const sheetsOf = (effect: Effect): Map<string, boolean> =>
    new Map((effect.params ?? []).filter(p => p.kind === 'sheet').map(p => [p.key, Boolean(p.many)]));
  for (const [id, effect] of Object.entries(system.effects)) {
    const where: Where = { tab: 'effects', effect: id };
    if ((effect as { extends?: unknown }).extends !== undefined) out.push({ where, level: 'error', text: tr`«на основе» у эффекта больше нет — общее вызывается шагом «вызов» (например, в цене)` });
    const sheets = sheetsOf(effect);
    const paid = emittedBy(effect.cost);
    for (const twice of new Set(paid.filter((key, index) => paid.indexOf(key) !== index))) {
      out.push({ where: { ...where, part: 'cost' }, level: 'warn', text: tr`стоимость зовёт «${system.effects[twice]?.label ?? twice}» дважды: спишется два раза` });
    }
    for (const chain of chainsOf(id, effect)) {
      chain.steps.forEach((step, index) => {
        if (!loopsAt(step)) return;
        const raw = step as { of?: unknown; rows?: unknown; as?: unknown };
        const at = chain.where(index);
        const listed = raw.of !== undefined && raw.of !== '';
        const tabled = raw.rows !== undefined && raw.rows !== '';
        if (listed && tabled) {
          out.push({ where: at, level: 'error', text: tr`«для каждого» перебирает или вход-список, или строки таблицы — не оба сразу` });
          return;
        }
        if (!listed && !tabled) {
          out.push({ where: at, level: 'error', text: tr`не заполнено: из какого списка` });
          return;
        }
        if (tabled) {
          out.push(...rowLoopProblems(system, effect, chain.steps, index, at));
          return;
        }
        if (raw.as !== undefined) out.push({ where: at, level: 'error', text: tr`имя строки бывает только у цикла по таблице — у входа-списка имя одного задаёт сам вход` });
        if (chain.steps !== effect.steps) {
          out.push({ where: at, level: 'error', text: tr`цикл по целям — только у действия кнопкой; в подписке, цене и при наложении перебирают строки таблицы` });
          return;
        }
        const of = typeof raw.of === 'string' ? raw.of : '';
        if (!sheets.get(of)) out.push({ where: at, level: 'error', text: tr`«для каждого» перебирает «${of || '?'}», а такого входа-списка листов у эффекта нет` });
        else if (!loopOf(effect.params, raw)) {
          const list = effect.params?.find(p => p.key === of);
          out.push({ where: { ...where, part: 'params', key: of }, level: 'error', text: tr`у входа «${list?.label ?? of}» не сказано, как зовётся один из списка` });
        }
        if (called.has(id)) out.push({ where: at, level: 'error', text: tr`вызываемый эффект не перебирает цели — «для каждого» по листам работает только у действия кнопкой; строки таблицы перебирать можно` });
      });
    }
    const looped = (effect.steps ?? []).findIndex(step => loopParam(step as never));
    if (looped >= 0) {
      const inside = (effect.steps ?? []).slice(looped + 1).map(step => step.id).filter((one): one is string => Boolean(one));
      for (const column of effect.returns ?? []) {
        const expr = String((column.expr as { expr?: unknown } | undefined)?.expr ?? '');
        const seen = inside.find(one => new RegExp(`[@#]${one.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?![\\p{L}\\p{N}_])`, 'u').test(expr));
        if (seen) out.push({ where: { ...where, part: 'returns', key: column.key }, level: 'error', text: tr`итог «${column.label ?? column.key}» смотрит на ${STEP.one} «${saidIn(system, id, seen)}» внутри цикла — после цикла его нет` });
      }
    }
    if (effect.bond) {
      if (!sheets.has(effect.bond.by)) out.push({ where, level: 'error', text: tr`держатель выдаётся листу «${effect.bond.by}», а такого входа-листа у эффекта нет` });
      const holder = system.effects[effect.bond.effect];
      if (!holder || (holder.activation ?? 'manual') !== 'passive') out.push({ where, level: 'error', text: tr`держит «${effect.bond.effect}» — это должен быть висящий эффект` });
      const keys = new Set((holder?.params ?? []).map(param => param.key));
      for (const key of Object.keys(effect.bond.args ?? {})) {
        if (!effect.bond.many) out.push({ where, level: 'error', text: tr`держатель запоминает «${key}» только при многоместном держании` });
        else if (holder && !keys.has(key)) out.push({ where, level: 'error', text: tr`держатель «${holder.label ?? effect.bond.effect}» не знает входа «${key}»` });
      }
    }
    const unbound = chainsOf(id, effect).flatMap(chain => chain.steps.map((step, index) => ({ step, at: chain.where(index), top: chain.steps === (effect.steps ?? null) })))
      .filter(({ step }) => step.type === 'status' && (step as { unbound?: unknown }).unbound === true);
    for (const { at, top } of unbound) {
      if (!effect.bond) out.push({ where: at, level: 'error', text: tr`у эффекта нет привязки к якорю — «остаётся» здесь не от чего отличать, уберите` });
      else if (!top) out.push({ where: at, level: 'error', text: tr`к якорю привязываются только наложения в шагах самого эффекта — здесь «остаётся» не действует, уберите` });
    }
    if (effect.bond) {
      const applies = (effect.steps ?? []).filter(step => step.type === 'status' && String((step as { mode?: unknown }).mode ?? 'apply') === 'apply');
      if (applies.length && applies.every(step => (step as { unbound?: unknown }).unbound === true)) {
        out.push({ where, level: 'error', text: tr`все наложения отмечены «остаётся» — к якорю привязывать нечего; уберите привязку или отметку` });
      }
    }
    if (effect.duration?.by && !sheets.has(effect.duration.by)) {
      out.push({ where, level: 'error', text: tr`срок считает ходы листа «${effect.duration.by}», а такого входа-листа у эффекта нет` });
    }
    for (const chain of chainsOf(id, effect)) {
      chain.steps.forEach((step, index) => {
        const words = (STEP_WORDS as Record<string, { slots?: readonly { key: string }[] }>)[step.type];
        if (!words) return;
        const known = new Set(['id', 'label', 'asLabel', 'i18n', 'type', 'if', ...(words.slots ?? []).map(slot => slot.key)]);
        for (const key of Object.keys(step)) {
          if (!known.has(key)) out.push({ where: chain.where(index), level: 'error', text: tr`у шага «${words === undefined ? step.type : (words as { label?: string }).label ?? step.type}» нет поля «${key}»` });
        }
      });
      chain.steps.forEach((step, index) => {
        if (step.type !== 'status') return;
        const target = (step as { effect?: unknown }).effect;
        const declared = typeof target === 'string' ? system.effects[target]?.params : undefined;
        if (!declared) return;
        for (const key of Object.keys(((step as { args?: Record<string, unknown> }).args) ?? {})) {
          if (!declared.some(p => p.key === key)) out.push({ where: chain.where(index), level: 'error', text: tr`«${system.effects[target as string]?.label ?? target}» не объявляет входа «${key}» — запомнить нечего` });
        }
      });
    }
    for (const tag of effect.tags ?? []) {
      for (const contract of contractsOf(system, tag)) {
        for (const input of contract.inputs ?? []) {
          const param = (effect.params ?? []).find(p => p.key === input.key);
          if (!param || param.kind !== input.kind || Boolean(param.many) !== Boolean(input.many) || (input.from !== undefined && param.from !== input.from)) {
            out.push({ where, level: 'error', text: tr`метка «${tagSaid(system, tag)}» требует вход «${contract.said?.[input.key] ?? input.key}» (${input.kind}${input.many ? tr`, список` : ''}) — у эффекта его нет или он другого вида` });
          }
        }
        const steps = effect.steps ?? [];
        const split = steps.findIndex(step => splitsTargets(step));
        if (contract.each && (split < 0 || loopOf(effect.params, steps[split] as { of?: unknown })?.key !== contract.each)) {
          out.push({ where, level: 'error', text: tr`метка «${tagSaid(system, tag)}» требует «для каждого» с именем «${contract.said?.[contract.each] ?? contract.each}»` });
        }
        for (const output of contract.outputs ?? []) {
          const column = (effect.returns ?? []).find(one => one.key === output.key);
          const fits = column && (column.kind ?? 'number') === output.kind && Boolean(column.many) === Boolean(output.many) && (!output.from || column.from === output.from);
          if (!fits) out.push({ where, level: 'error', text: tr`метка «${tagSaid(system, tag)}» требует итог «${contract.said?.[output.key] ?? output.key}» (${KIND_LABEL[output.kind]}${output.many ? tr`, список` : ''}) — у эффекта его нет или он другого вида` });
        }
      }
    }
    (effect.on ?? []).forEach((handler, index) => {
      const heard = listenerOf(handler);
      if (heard.kind === 'call' && heard.key !== id && system.effects[heard.key]) {
        out.push({ where: { tab: 'effects', effect: id, part: 'on', handler: index }, level: 'warn', text: tr`подписка слушает эффект «${system.effects[heard.key]?.label ?? heard.key}» по имени — дайте ему метку и слушайте метку: тогда подписку услышит любой эффект с этой меткой` });
      }
      const shown = (handler.confirm?.show ?? []).filter(one => one === 'roll' || one === 'versus');
      if (shown.length && !(heard.kind === 'seen' || (heard.kind === 'call' && heard.phase !== 'done'))) {
        out.push({ where: { tab: 'effects', effect: id, part: 'on', handler: index }, level: 'warn', text: tr`вопрос просит показать бросок, а в этот момент броска перед глазами нет — показать его можно в вопросах «до», «после» и «увидев кости»` });
      }
      if (heard.kind !== 'call' || heard.phase !== 'before' || !handler.confirm) return;
      if (called.has(heard.key) && !Object.values(system.tables ?? {}).some(table => (table.bindings ?? []).some(b => b.effect === heard.key))) {
        out.push({ where: { tab: 'effects', effect: id, part: 'on', handler: index }, level: 'error', text: tr`«${system.effects[heard.key]?.label ?? heard.key}» вызывается внутри других эффектов — спросить игрока до него нельзя, только сработать само` });
      }
    });
  }
  for (const key of Object.keys(system.tags ?? {})) {
    if (system.effects[key]) out.push({ where: { tab: 'effects', effect: key }, level: 'error', text: tr`«${key}» — и метка с договором, и эффект: подписка «${key}» станет двусмысленной` });
  }
  for (const [key, contract] of Object.entries(system.tags ?? {})) {
    const traits = contract.traits ?? [];
    if (!traits.length) continue;
    for (const [id, effect] of Object.entries(system.effects)) {
      const chains: { steps: readonly Step[]; where: (step: number) => Where }[] = [
        { steps: effect.steps ?? [], where: step => ({ tab: 'effects', effect: id, step }) },
        ...(effect.on ?? []).map((handler, index) => ({ steps: handler.steps ?? [], where: (step: number): Where => ({ tab: 'effects', effect: id, handler: index, step }) })),
      ];
      for (const chain of chains) {
        chain.steps.forEach((step, index) => {
          const raw = (step as { tags?: unknown }).tags;
          if (step.type !== 'roll' || !Array.isArray(raw) || !raw.includes(key)) return;
          const reach = stepTagReach(system, effect.params ?? [], raw, compendium);
          if (reach.open) return;
          for (const trait of traits) {
            const carried = trait.from
              ? (system.tables?.[trait.from]?.rows ?? []).some(row => reach.tags.has(String(row.value)))
              : reach.tags.has(trait.key);
            if (!carried) out.push({ where: chain.where(index), level: 'error', text: tr`бросок с меткой «${tagSaid(system, key)}» не несёт признак «${contract.said?.[trait.key] ?? trait.key}» — договор метки его требует: на него смотрят правки броска` });
          }
        });
      }
    }
  }
  const lists = [
    ...kindsOf(system).flatMap(([kind, spec]) => (spec.bindings ?? []).map((binding, index) => ({ binding, where: { tab: 'records' as const, kind, part: 'bindings', binding: index }, props: propKeysOf(spec) }))),
    ...recordsOf(compendium).filter(record => record.bindings?.length).flatMap(record => bindingsOf(record, system).map(binding => ({ binding, where: { tab: 'book' as const, record: record.id }, props: propKeysOf(kindOfRecord(system, record)) }))),
  ];
  for (const { binding, where, props } of lists) {
    const effect = system.effects[binding.effect];
    if (!effect) continue;
    const table = tableOf(effect);
    const sheets = sheetsOf(effect);
    if (sheets.size && !Object.values(table).includes('actor')) out.push({ where, level: 'error', text: tr`кнопка «${binding.label ?? effect.label ?? binding.effect}»: у эффекта «${effect.label ?? binding.effect}» нет входа «один лист» для того, кто нажал` });
    if (where.tab !== 'book') {
      out.push(...cellArgProblems(effect, binding, where));
      continue;
    }
    const args = argsWithProps(system, binding, props) ?? {};
    for (const param of effect.params ?? []) {
      if (!isBlank(args[param.key]) || table[param.key] || param.ask || param.optional || param.default !== undefined) continue;
      out.push({ where, level: 'error', text: tr`кнопка «${binding.label ?? effect.label ?? binding.effect}» не заполняет вход «${param.label ?? param.key}» эффекта «${effect.label ?? binding.effect}»${param.kind === 'sheet' ? tr` — у входа-листа в эффекте выберите «Приходит сам: цель»` : ''}` });
    }
  }
  for (const record of recordsOf(compendium)) {
    for (const binding of record.bindings ?? []) {
      const effect = system.effects[binding.effect];
      if (effect) out.push(...cellArgProblems(effect, binding, { tab: 'book', record: record.id }));
    }
  }
  const handed = new Set<string>([...(system.grants ?? []), ...Object.values(system.sheets ?? {}).flatMap(kind => (kind as { grants?: string[] }).grants ?? [])]);
  for (const id of handed) {
    const effect = system.effects[id];
    if (!effect || !isPipeline(effect)) continue;
    const table = tableOf(effect);
    for (const param of effect.params ?? []) {
      if (table[param.key] || param.ask || param.optional || param.default !== undefined) continue;
      const name = param.label ?? param.key;
      out.push({
        where: { tab: 'effects', effect: id }, level: 'error',
        text: param.kind === 'sheet'
          ? tr`эффект «${effect.label ?? id}» выдан листам кнопкой, а лист во вход «${name}» поставить некому: у входа в «Кто это» выберите «цель»`
          : tr`эффект «${effect.label ?? id}» выдан листам кнопкой, а вход «${name}» заполнить некому: у входа в «Если не передали» выберите «спросить игрока» или «по умолчанию»`,
      });
    }
  }
  return out;
}
