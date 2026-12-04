import { NAMES as SERVICE } from '../../words/names.ts';
import { hasDegrees } from '../../engine/check.ts';
import { seenLabel, ROLLED, rolledLabel } from '../../events/bus.ts';
import type { System, Compendium, Effect, Step, Table } from '../types.ts';
import { registry } from '../../engine/steps/index.ts';
import { tagSaid } from '../../engine/roll-tags.ts';
import { placesOf, fitsPlace, fitKinds, countUnread, rollsCounting, placesMatching, hasRollFilter } from '../die-kinds.ts';
import { ROLL_KIND_WORDS, EDIT_MISFIT, EDIT_SIDES_MISFIT, COUNT_UNREAD, TWO_RULES, TAG_UNREACHED } from '../../words/dice-kinds.ts';
import { rollTagReach, stepTagReach, unreachedTags } from '../roll-reach.ts';
import { editPrimitives } from '../../engine/roll-edits.ts';
import { ROLL_CALL } from '../../words/calls.ts';
import { modifierLists } from '../integrity.ts';
import { recordsOf } from '../owned.ts';
import { diceByStep } from '../../words/glossary.ts';
import { formulaDeps, type Where } from '../references.ts';
import { isSingle, hasField, rollEntryOf } from '../sheet-columns.ts';
import { rolledColumn, thrownDie, fieldGives } from '../rolled.ts';
import { columnsOf } from '../tables.ts';
import { editStages, PLUS_OP } from '../../core/dice.ts';
import { hasDie } from '../../core/dice-addend.ts';
import { tr } from '../../words/tongue.ts';

import type { Problem } from './types.ts';
import { chainsOf, saidIn, exprsIn } from './shared.ts';

const ownRolls = (table: Table | undefined, column: string): boolean =>
  (table?.rows ?? []).some(row => Boolean((row as { view?: Record<string, { roll?: unknown }> }).view?.[column]?.roll));

export function rollStepProblems(system: System, effect: Effect, steps: Step[], where: (index: number) => Where): Problem[] {
  const out: Problem[] = [];
  const dieLabel = (name: string): string => system.constants?.[name]?.label || name;
  steps.forEach((raw, index) => {
    const step = raw as Step & { field?: unknown; bonus?: unknown; shift?: unknown; die?: unknown; count?: unknown };
    const filled = (value: unknown): boolean => value !== undefined && value !== null;
    for (const text of exprsIn(raw)) {
      for (const name of Object.keys(system.constants ?? {})) {
        if (system.constants![name]!.kind !== 'die' || (effect.params ?? []).some(param => param.key === name)) continue;
        if (!throwsDice(text) && new RegExp(`(^|[^\\p{L}\\p{N}_.])[@#]${name}(?![\\p{L}\\p{N}_])`, 'u').test(text)) {
          out.push({ where: where(index), level: 'error', text: tr`кость «${dieLabel(name)}» стоит в формуле как число — ${diceByStep()}` });
        }
      }
    }
    if (raw.type !== 'roll') return;
    const thrown = thrownDie(system, effect.params ?? [], raw);
    const onSheetOnly = filled(step.field);
    const everyStep = [...(effect.steps ?? []), ...(effect.cost ?? []), ...(effect.on ?? []).flatMap(handler => [...(handler.steps ?? []), ...(handler.cost ?? [])])];
    const here = (name: string): boolean => hasField(system, name) || Boolean(system.tables?.[name])
      || (!onSheetOnly && ((effect.params ?? []).some(param => param.key === name) || everyStep.some(one => one.id === name)));
    for (const term of (thrown ? system.constants?.[thrown]?.dice : undefined) ?? []) {
      const counted = typeof term.count === 'object' && term.count !== null ? String((term.count as { expr?: unknown }).expr ?? '') : '';
      for (const name of new Set((counted ? formulaDeps(counted) ?? [] : []).map(dep => dep.split('.')[0]!))) {
        if (here(name)) continue;
        out.push({ where: where(index), level: 'error', text: onSheetOnly
          ? tr`кость «${dieLabel(thrown!)}» берёт число костей из «${name}», а на листе такого поля нет — бросок с листа входов эффекта не видит`
          : tr`кость «${dieLabel(thrown!)}» берёт число костей из «${name}» — у этого эффекта нет такого входа, а на листе нет такого поля` });
      }
    }
    if (typeof step.die === 'string' && filled(step.count) && ((system.constants?.[step.die] as { dice?: unknown[] } | undefined)?.dice ?? []).length > 1) {
      out.push({ where: where(index), level: 'error', text: tr`у кости «${dieLabel(step.die)}» несколько частей — «сколько костей» ей не задать` });
    }
    if (!filled(step.field)) return;
    const at = rolledColumn(system, effect.params ?? [], step.field);
    if (!at) return;
    const found = rollEntryOf(system, at.table, at.column);
    const table = system.tables![at.table]!;
    const label = columnsOf(system, table).find(one => one.key === at.column)?.label || at.column;
    if (ownRolls(table, at.column)) return;
    if (!found) {
      out.push({ where: where(index), level: 'error', text: tr`по полю «${isSingle(table) ? label : `${table.label || at.table} → ${label}`}» не бросают — добавьте его в «Правила → Броски»` });
      return;
    }
    const kind = found.roll.number;
    const gives: Record<string, boolean> = { ...fieldGives(system, effect.params ?? [], step as Step)! };
    const words: Record<string, string> = { success: tr`пройден ли`, margin: tr`степени успеха`, degree: tr`ступень` };
    const name = String(raw.id ?? '');
    const reads = name ? [...everyStep, ...((effect.returns ?? []) as unknown as Step[])].flatMap(one => exprsIn(one)) : [];
    for (const [output, ok] of Object.entries(gives)) {
      if (ok || !reads.some(text => new RegExp(`@${name}\\.${output}(?![\\p{L}\\p{N}_])`, 'u').test(text))) continue;
      out.push({ where: where(index), level: 'error', text: tr`«${name}» читают как «${words[output]}», а бросок «${found.roll.label || found.key}» этого не считает — у него нет порога и правила «${words[output]}» в «Правилах → Броски»` });
    }
    if (filled(step.bonus) && (kind === 'under' || kind === 'over' || found.entry.threshold !== undefined)) {
      out.push({ where: where(index), level: 'error', text: tr`бросок «${found.roll.label || found.key}» сравнивают с порогом — прибавку к итогу не прибавить, пишите поправку к числу поля` });
    }
    if (filled(step.shift) && kind === 'sides') {
      out.push({ where: where(index), level: 'error', text: tr`у броска «${found.roll.label || found.key}» число поля — грани кости: поправки к нему нет` });
    }
  });
  return out;
}

export const throwsDice = (text: string): boolean => /(^|[^\p{L}\p{N}_@#.])roll\s*\(/u.test(text);

export const diceInAddend = (): string => tr`кость прибавки выберите в «Сколько», а не формулой`;

export const diceNotHere = (): string => tr`здесь кости не бросают — бросок делает шаг «Бросок» в эффекте`;

export const diceAnywhere = (): string => tr`формула бросает кости — кости бросает только шаг «Бросок» в эффекте, его итог берут по имени шага`;

export const diceTexts = (): string[] => [diceByStep(), diceInAddend(), diceNotHere()];

export const anyoneRolls = (): string => tr`правка действует на броски всех листов в комнате — в условии нет носителя; обычно «бросает носитель» или «бросают против носителя»`;

const AGAINST_NAME = new RegExp(`@${SERVICE.against}(?![\\p{L}\\p{N}_])`, 'u');

export const readsAgainst = (guard: unknown): boolean => AGAINST_NAME.test(String((guard as { expr?: unknown } | undefined)?.expr ?? ''));

export const FACED_OPS = new Set(['addDie', 'keepBest', 'keepWorst', 'shiftVersus', 'shiftDegree', PLUS_OP]);

const seenAgainst = (): string => tr`«увидев кости» с условием «против кого бросок» срабатывает, только когда бросок сравнивают с одним противником в той же части эффекта; у общего броска на несколько целей противника ещё нет`;

export function handlerDiceProblems(system: System): Problem[] {
  const out: Problem[] = [];
  for (const [id, effect] of Object.entries(system.effects ?? {})) {
    (effect.on ?? []).forEach((handler, index) => {
      const where = { tab: 'effects' as const, effect: id, part: 'on', handler: index };
      if (exprsIn(handler.if).some(throwsDice)) out.push({ where, level: 'error', text: diceNotHere() });
      if ((handler.on === 'seen' || handler.on === ROLLED) && readsAgainst(handler.if)) out.push({ where, level: 'warn', text: seenAgainst() });
      const asking = handler.on === ROLLED ? [...(handler.steps ?? []), ...(handler.cost ?? [])].map(step => registry.get(step.type)).find(mod => mod?.asks) : undefined;
      if (asking) out.push({ where, level: 'error', text: tr`«${rolledLabel()}» не спрашивает — уберите шаг «${asking.label}»` });
      if (handler.on === ROLLED && handler.confirm) out.push({ where, level: 'error', text: tr`«${rolledLabel()}» не спрашивает игрока — снимите «спросить»` });
      if (handler.on !== 'seen' && handler.on !== ROLLED && (handler.tags?.length || handler.anyTags?.length || handler.notTags?.length)) out.push({ where, level: 'error', text: tr`метки броска фильтруют только «${seenLabel()}» и «${rolledLabel()}» — здесь броска нет` });
    });
  }
  return out;
}

const loneRoll = (ref: unknown): string | null =>
  /^\s*@([\p{L}\p{N}_]+)\s*$/u.exec(String((ref as { expr?: unknown } | undefined)?.expr ?? ''))?.[1] ?? null;

const MENTION = (name: string): RegExp => new RegExp(`@${name}(?![\\p{L}\\p{N}_])`, 'u');

const SHARED_READ = (name: string): RegExp => new RegExp(`@${name}(?:\\.natural|\\.total)?(?![\\p{L}\\p{N}_.])`, 'u');

const BARE = (name: string): RegExp => new RegExp(`@${name}(?![\\p{L}\\p{N}_.])`, 'u');

const wholeTotal = (ref: unknown): string | null =>
  /^\s*@([\p{L}\p{N}_]+)\.total\s*$/u.exec(String((ref as { expr?: unknown } | undefined)?.expr ?? ''))?.[1] ?? null;

export function rollTotalProblems(system: System, told: ReadonlySet<string>): Problem[] {
  const out: Problem[] = [];
  for (const [id, effect] of Object.entries(system.effects ?? {})) {
    const chains = chainsOf(id, effect);
    const thrown = new Set(chains.flatMap(chain => chain.steps as (Step & Record<string, unknown>)[])
      .filter(step => typeof step.id === 'string' && registry.get(step.type)?.dice?.(step as never))
      .map(step => step.id as string));
    if (!thrown.size) continue;
    const unpicked = (name: string): string => tr`у броска «${saidIn(system, id, name)}» не выбран итог — берётся «сколько вышло всего»; выберите итог после точки`;
    for (const chain of chains) {
      (chain.steps as (Step & Record<string, unknown>)[]).forEach((step, at) => {
        const sides = registry.get(step.type)?.compares?.(step as never);
        for (const ref of sides ? [sides.value, sides.versus] : []) {
          const name = wholeTotal(ref);
          if (name && thrown.has(name) && !(chain === chains[0] && told.has(`${id}:${at}:${name}`))) out.push({ where: chain.where(at), level: 'warn', text: tr`«${saidIn(system, id, name)}» сравнивается одним итогом — кости и правки порога так не видны; поставьте бросок целиком, без итога после точки` });
        }
        const callee = typeof step.effect === 'string' ? system.effects?.[step.effect] : undefined;
        const whole = new Set((callee?.params ?? []).filter(param => param.kind === 'roll').map(param => param.key));
        const unknown = step.effect !== undefined && !callee;
        const args = step.args && typeof step.args === 'object'
          ? Object.fromEntries(Object.entries(step.args as Record<string, unknown>).filter(([key, ref]) => !((unknown || whole.has(key)) && loneRoll(ref))))
          : step.args;
        const rest = sides
          ? { ...step, id: undefined, args, value: loneRoll(sides.value) ? undefined : step.value, versus: loneRoll(sides.versus) ? undefined : step.versus }
          : { ...step, id: undefined, args };
        const text = JSON.stringify(rest);
        for (const name of thrown) {
          if (name === step.id || !BARE(name).test(text)) continue;
          if (chain === chains[0] && told.has(`${id}:${at}:${name}`)) continue;
          out.push({ where: chain.where(at), level: 'warn', text: unpicked(name) });
        }
      });
    }
    for (const column of effect.returns ?? []) {
      const given = JSON.stringify(column.expr ?? '');
      for (const name of thrown) {
        if (BARE(name).test(given)) out.push({ where: { tab: 'effects', effect: id, part: 'returns', key: column.key }, level: 'warn', text: unpicked(name) });
      }
    }
  }
  return out;
}

export function sharedRollProblems(system: System, told: Set<string> = new Set()): Problem[] {
  const out: Problem[] = [];
  for (const [id, effect] of Object.entries(system.effects ?? {})) {
    const steps = (effect.steps ?? []) as (Step & Record<string, unknown>)[];
    const split = steps.findIndex(step => registry.get(step.type)?.splits?.(step as never) === true);
    if (split < 0) continue;
    const shared = new Set(steps.slice(0, split)
      .filter(step => typeof step.id === 'string' && registry.get(step.type)?.thrownBy?.(step as never))
      .map(step => step.id as string));
    if (!shared.size) continue;
    const faced = new Map<string, string>();
    steps.slice(split + 1).forEach((step, at) => {
      const sides = registry.get(step.type)?.compares?.(step as never);
      if (!sides) return;
      for (const ref of [sides.value, sides.versus]) {
        const name = loneRoll(ref);
        if (name && shared.has(name)) {
          if (!faced.has(name)) faced.set(name, typeof step.id === 'string' ? step.id : '');
          continue;
        }
        const text = JSON.stringify(ref ?? '');
        for (const roll of shared) {
          if (!MENTION(roll).test(text)) continue;
          told.add(`${id}:${split + 1 + at}:${roll}`);
          out.push({
            where: { tab: 'effects', effect: id, step: split + 1 + at },
            level: 'warn',
            text: tr`«${saidIn(system, id, roll)}» сравнивается внутри формулы — правки цели (преимущество против неё и подобные) так не учтутся; поставьте имя «${saidIn(system, id, roll)}» одним на сторону сравнения, прибавку — в сам бросок`,
          });
        }
      }
    });
    if (!faced.size) continue;
    steps.forEach((step, at) => {
      if (at === split || faced.has(String(step.id ?? ''))) return;
      const sides = registry.get(step.type)?.compares?.(step as never);
      const args = step.args && typeof step.args === 'object'
        ? Object.fromEntries(Object.entries(step.args as Record<string, unknown>).filter(([, ref]) => !loneRoll(ref) || !faced.has(loneRoll(ref)!)))
        : step.args;
      const rest = sides
        ? { ...step, args, value: loneRoll(sides.value) ? undefined : step.value, versus: loneRoll(sides.versus) ? undefined : step.versus }
        : { ...step, args };
      const text = JSON.stringify(rest);
      for (const [name, check] of faced) {
        if (!SHARED_READ(name).test(text)) continue;
        told.add(`${id}:${at}:${name}`);
        const via = check ? `«${check}»` : tr`сравнения`;
        out.push({
          where: { tab: 'effects', effect: id, step: at },
          level: 'warn',
          text: tr`«${name}» здесь — общий бросок без правок цели (преимущество против неё и подобных); что выпало против цели — у ${via}: «что выпало на костях, без прибавок» и «да или нет»`,
        });
      }
    });
  }
  return out;
}

function checksOf(system: System): Record<string, unknown>[] {
  const out: Record<string, unknown>[] = [];
  const walk = (value: unknown): void => {
    if (Array.isArray(value)) { value.forEach(walk); return; }
    if (!value || typeof value !== 'object') return;
    if ((value as { type?: unknown }).type === 'check') out.push(value as Record<string, unknown>);
    Object.values(value).forEach(walk);
  };
  walk(system.effects ?? {});
  return out;
}

export function dieCountProblems(system: System): Problem[] {
  return Object.entries(system.constants ?? {})
    .filter(([key]) => countUnread(system, key))
    .map(([key, die]) => ({ where: { tab: 'rules' as const, section: 'rolls' }, level: 'warn' as const, text: COUNT_UNREAD(die.label ?? key, rollsCounting(system, key)) }));
}

export function anchorModeProblems(system: System): Problem[] {
  const modes = new Map<string, { one: string[]; many: string[] }>();
  for (const [id, effect] of Object.entries(system.effects ?? {})) {
    if (!effect.bond?.effect) continue;
    const slot = modes.get(effect.bond.effect) ?? { one: [], many: [] };
    (effect.bond.many ? slot.many : slot.one).push(id);
    modes.set(effect.bond.effect, slot);
  }
  const out: Problem[] = [];
  for (const [anchor, { one, many }] of modes) {
    if (!one.length || !many.length) continue;
    const name = system.effects?.[anchor]?.label || anchor;
    const label = (id: string) => `«${system.effects?.[id]?.label || id}»`;
    for (const id of [...one, ...many]) {
      out.push({
        where: { tab: 'effects', effect: id },
        level: 'warn',
        text: tr`якорь «${name}» в одних эффектах один (${one.map(label).join(', ')}), в других свой на каждое действие (${many.map(label).join(', ')}): действие эффекта с «один» снимает с носителя все копии якоря, и спадает всё, что на них держалось`,
      });
    }
  }
  return out;
}

export function rollerlessProblems(system: System, compendium?: Compendium): Problem[] {
  const waited = modifierLists(system)
    .flatMap(list => list.modifiers)
    .filter(mod => mod.kind === 'edit' && mod.call === ROLL_CALL && mod.param === 'count')
    .map(mod => (Array.isArray(mod.tags) ? mod.tags.filter((tag): tag is string => typeof tag === 'string') : []))
    .filter(tags => tags.length > 0);
  if (!waited.length) return [];
  const out: Problem[] = [];
  for (const [id, effect] of Object.entries(system.effects ?? {})) {
    const look = (steps: readonly Step[], where: (step: number) => Where): void => steps.forEach((step, index) => {
      const loose = step as { type?: unknown; by?: unknown; field?: unknown; die?: unknown; tags?: unknown };
      if (loose.type !== 'roll' || loose.die === undefined || loose.die === null) return;
      if ((loose.by !== undefined && loose.by !== null) || (loose.field !== undefined && loose.field !== null)) return;
      const reach = stepTagReach(system, effect.params ?? [], loose.tags, compendium);
      const lost = waited.find(tags => tags.every(tag => reach.tags.has(tag)));
      if (lost) out.push({ where: where(index), level: 'warn', text: tr`у броска не названо, кто бросает, — правки до него не доходят: правка «кубики» по ${lost.map(tag => `«${tagSaid(system, tag)}»`).join(', ')} его не тронет` });
    });
    look(effect.steps ?? [], step => ({ tab: 'effects', effect: id, step }));
    (effect.on ?? []).forEach((handler, at) => look(handler.steps ?? [], step => ({ tab: 'effects', effect: id, handler: at, step })));
  }
  return out;
}

export function tagReachProblems(system: System, compendium?: Compendium): Problem[] {
  const reach = rollTagReach(system, compendium);
  if (reach.open) return [];
  const { book } = reach;
  const out: Problem[] = [];
  const lists = [
    ...modifierLists(system),
    ...recordsOf(compendium).map(record => ({ where: { tab: 'book' as const, record: record.id }, modifiers: (record.modifiers ?? []) as unknown as Record<string, unknown>[] })),
  ];
  for (const { where, modifiers } of lists) {
    for (const mod of modifiers) {
      if (mod.kind !== 'edit' || mod.call !== ROLL_CALL) continue;
      const missing = unreachedTags(reach, { tags: mod.tags, anyTags: mod.anyTags });
      if (missing.length) out.push({ where: { ...where, part: 'modifiers' }, level: 'warn', text: TAG_UNREACHED(missing.map(tag => tagSaid(system, tag)), tr`правка`, book) });
    }
  }
  for (const [id, effect] of Object.entries(system.effects ?? {})) {
    (effect.on ?? []).forEach((handler, index) => {
      if (handler.on !== 'seen' && handler.on !== ROLLED) return;
      const missing = unreachedTags(reach, { tags: handler.tags, anyTags: handler.anyTags });
      if (missing.length) out.push({ where: { tab: 'effects', effect: id, part: 'on', handler: index }, level: 'warn', text: TAG_UNREACHED(missing.map(tag => tagSaid(system, tag)), tr`подписка`, book) });
    });
  }
  for (const [key, word] of Object.entries(system.roll_edits ?? {})) {
    const missing = unreachedTags(reach, { tags: word.tags, anyTags: word.anyTags });
    if (missing.length) out.push({ where: { tab: 'rules', section: 'roll_edits', key }, level: 'warn', text: TAG_UNREACHED(missing.map(tag => tagSaid(system, tag)), tr`слово`, book) });
  }
  return out;
}

export function twoRules(system: System, tags: unknown): string | null {
  const ruleTags = ((tags as unknown[] | undefined) ?? []).filter((tag): tag is string => typeof tag === 'string' && Boolean(system.rolls?.[tag]));
  const together = ruleTags.some(key => ruleTags.every(other => other === key || (system.rolls![key]!.tags ?? []).includes(other)));
  return ruleTags.length > 1 && !together ? TWO_RULES(ruleTags.map(tag => system.rolls![tag]!.label || tag)) : null;
}

export function rollEditProblems(system: System): Problem[] {
  const known = new Set(editStages().map(one => one.op));
  const out: Problem[] = [];
  const rules = Object.values(system.rolls ?? {});
  const checks = checksOf(system);
  const graded = rules.some(rule => hasDegrees(rule.degrees)) || checks.some(check => hasDegrees(check.degrees as never));
  const compared = checks.length > 0
    || rules.some(rule => rule.number === 'under' || rule.number === 'over' || rule.fields.some(field => field.threshold !== undefined && field.threshold !== null));
  const places = placesOf(system);
  for (const [key, edit] of Object.entries(system.roll_edits ?? {})) {
    const where = { tab: 'rules' as const, section: 'roll_edits', key };
    const name = edit.label || key;
    const two = twoRules(system, edit.tags);
    if (two) out.push({ where, level: 'warn', text: two });
    const mine = hasRollFilter(edit) ? placesMatching(system, edit) : places;
    for (const other of edit.cancels ?? []) {
      if (other === key) out.push({ where, level: 'error', text: tr`правка броска «${name}» гасит сама себя` });
      else if (!system.roll_edits?.[other]) out.push({ where, level: 'error', text: tr`правка броска «${name}» гасит слово «${other}», которого нет в словаре` });
      else if (!system.roll_edits[other]!.cancels?.includes(key)) out.push({ where, level: 'warn', text: tr`«${name}» гасит «${system.roll_edits[other]!.label || other}», а встречной связи нет — уберите и поставьте пару заново` });
    }
    for (const op of edit.ops ?? []) {
      const value = (op as { value?: { expr?: unknown } }).value;
      if (!known.has(String(op.op))) out.push({ where, level: 'error', text: tr`у правки броска «${name}» неизвестное действие «${String(op.op)}»` });
      if (known.has(String(op.op)) && mine.length && !mine.some(place => fitsPlace(op, place))) {
        const action = editPrimitives().find(one => one.op === op.op)?.label ?? String(op.op);
        const byKind = mine.some(place => place.kind !== null && fitKinds(op).includes(place.kind));
        const own = mine !== places;
        out.push({ where, level: 'warn', text: byKind ? EDIT_SIDES_MISFIT(name, action, own) : EDIT_MISFIT(name, action, fitKinds(op).map(kind => ROLL_KIND_WORDS[kind]), own) });
      }
      if (op.op === 'shiftDegree' && !graded) out.push({ where, level: 'warn', text: tr`правка броска «${name}» сдвигает степень успеха, а ступеней нет ни у одного броска и ни у одной «Проверки» — она ничего не изменит` });
      if (op.op === 'shiftVersus' && !compared) out.push({ where, level: 'warn', text: tr`правка броска «${name}» сдвигает порог, а сравнивать не с чем: ни у одного броска нет порога и нет ни одной «Проверки» — она ничего не изменит` });
      if (AGAINST_NAME.test(JSON.stringify(op))) out.push({ where, level: 'error', text: tr`в словаре правок броска «против кого бросок» не берут — у «${name}» он есть; противника проверяет условие правки на листе` });
      else if (exprsIn(op).some(throwsDice)) out.push({ where, level: 'error', text: tr`у правки броска «${name}»: ${diceInAddend()}` });
      else if (op.op === PLUS_OP && !hasDie(op) && !String(value?.expr ?? '').trim()) out.push({ where, level: 'error', text: tr`у правки броска «${name}» «прибавить» без формулы` });
    }
  }
  return out;
}
