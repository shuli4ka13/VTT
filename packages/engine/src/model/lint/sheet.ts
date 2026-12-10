import { NAME_LABELS, saidName } from '../../words/names.ts';
import type { System } from '../types.ts';
import { numbersOf, kindOfRule } from '../die-kinds.ts';
import { ROLL_KIND_WORDS, NUMBER_MISFIT, rollNumberWord } from '../../words/dice-kinds.ts';
import type { DieConstant } from '../types.ts';
import { KIND_LABEL } from '../../words/kinds.ts';
import { healthSteps } from '../health.ts';
import { isBook } from '../owned.ts';
import { blockLabel } from '../blocks.ts';
import { columnFamily, viewsFor, viewNeeds, VIEW_LABELS } from '../views.ts';
import { formulaDeps, type Where } from '../references.ts';
import { fieldsOf, fieldOf, fieldProblems, onSheet, isSingle, holderOf, rowKeyOf } from '../sheet-columns.ts';
import { columnsOf } from '../tables.ts';
import { compile } from '../../formula/index.ts';
import { ROLLED_NAME, ROLL_NAME, NUMBER_NAME, SUCCESS_NAME, MARGIN_NAME, THRESHOLD_NAME } from '../../engine/check.ts';
import { tr } from '../../words/tongue.ts';
import { iconsProblem } from '../modules.ts';

import type { Problem } from './types.ts';
import { exprsIn } from './shared.ts';
import { throwsDice, diceNotHere } from './rolls.ts';
import type { Level } from './types.ts';

export function perTurnProblems(system: System): Problem[] {
  const spec = system.perTurn;
  if (!spec) return [];
  const where: Where = { tab: 'rules', section: 'tables', key: spec.table };
  const bad = (text: string): Problem[] => [{ where, level: 'error', text: tr`полоса хода: ${text}` }];
  const table = system.tables?.[spec.table];
  if (!table) return bad(tr`таблицы «${spec.table}» в системе нет`);
  const name = `«${table.label || spec.table}»`;
  if (holderOf(table) !== 'sheet' || isSingle(table) || isBook(table)) return bad(tr`${name} должна быть таблицей листа со строками — что потрачено, у каждого листа своё`);
  const left = columnsOf(system, table).find(column => column.key === spec.left);
  if (!left) return bad(tr`в таблице ${name} нет колонки «${spec.left}»`);
  if ((left.kind ?? 'number') !== 'number') return bad(tr`колонка «${left.label || left.key}» в ${name} — не число`);
  const known = new Set((table.rows ?? []).map(row => rowKeyOf(row)));
  return spec.rows.filter(row => !known.has(row)).flatMap(row => bad(tr`в таблице ${name} нет строки «${row}»`));
}

export function tableRuleProblems(system: System): Problem[] {
  const out: Problem[] = [];
  for (const [id, table] of Object.entries(system.tables ?? {})) {
    for (const column of columnsOf(system, table)) {
      if (!column.setting) continue;
      const where: Where = { tab: 'rules', section: 'tables', key: id };
      const name = column.label || column.key;
      if (table.owner !== 'desk' || table.shape !== 'single') out.push({ where, level: 'error', text: tr`таблица «${table.label || id}»: «${name}» отмечена настройкой стола, а таблица не у стола` });
      else if (column.expr !== undefined) out.push({ where, level: 'error', text: tr`таблица «${table.label || id}»: «${name}» — формула, настройкой стола она быть не может` });
    }
  }
  const looks = system.tableRules?.looks;
  if (looks && Object.keys(looks).length) {
    const where: Where = { tab: 'rules', section: 'desk' };
    const steps = healthSteps(system);
    if (!steps.length) out.push({ where, level: 'error', text: tr`облик по здоровью: у системы нет ступеней здоровья` });
    else {
      const known = new Set(steps.map(one => one.step.key));
      for (const key of Object.keys(looks)) {
        if (!known.has(key)) out.push({ where, level: 'error', text: tr`облик по здоровью: ступени «${key}» в таблице ступеней нет` });
      }
    }
  }
  return out;
}

export function healthProblems(system: System): Problem[] {
  const health = system.health;
  if (!health) return [];
  const out: Problem[] = [];
  const where: Where = { tab: 'rules', section: 'vitals' };
  const bad = (text: string, level: Level = 'error') => { out.push({ where, level, text: tr`здоровье: ${text}` }); };
  for (const [tag, what] of [[health.value, tr`здоровье`], [health.max, tr`предел здоровья`]] as const) {
    const field = fieldOf(system, tag);
    if (!field) { bad(tr`поля «${tag}» (${what}) в системе нет — выберите другое`); continue; }
    if (field.lives === 'desk') bad(tr`«${field.label}» — поле стола, а ${what} у каждого листа своё`);
    if (field.value.kind === 'stored' && (field.value.type !== 'number' || field.value.many)) bad(tr`«${field.label}» — не число: ${what} считается числом`);
  }
  const steps = health.steps;
  if (!steps) return out;
  const table = system.tables?.[steps.table];
  if (!table) { bad(tr`таблицы ступеней «${steps.table}» в системе нет`); return out; }
  const name = `«${table.label || steps.table}»`;
  if (onSheet(table) || isBook(table)) { bad(tr`ступени берутся из справочной таблицы, а ${name} — таблица листа или тип записей`); return out; }
  const column = (key: string | undefined) => columnsOf(system, table).find(one => one.key === key);
  const from = column(steps.from);
  if (!from) bad(tr`в таблице ${name} нет колонки доли «${steps.from}»`);
  else if ((from.kind ?? 'number') !== 'number') bad(tr`колонка доли «${from.label || from.key}» в ${name} — не число`);
  const state = steps.state ? column(steps.state) : undefined;
  if (steps.state && !state) bad(tr`в таблице ${name} нет колонки состояния «${steps.state}»`);
  else if (state && state.kind !== 'effect') bad(tr`колонка состояния «${state.label || state.key}» в ${name} должна быть вида «${KIND_LABEL.effect}»`);
  if (out.length) return out;
  const rows = healthSteps(system);
  for (const one of rows) {
    if (!one.state && one.from === null) bad(tr`ступень «${one.step.label}» не сработает никогда: у неё нет ни состояния, ни доли`, 'warn');
  }
  const shares = rows.filter(one => !one.state && one.from !== null);
  if (!shares.some(one => one.from! <= 0)) bad(tr`ни одна ступень по доле не начинается с нуля — при малом здоровье ступени не будет: добавьте строку «от 0»`, 'warn');
  shares.forEach((one, at) => {
    const above = shares.slice(0, at).find(other => other.from! <= one.from!);
    if (above) bad(tr`ступень «${one.step.label}» (от ${one.from}) стоит ниже ступени «${above.step.label}» (от ${above.from}) и не покажется: расставьте доли от большей к меньшей`, 'warn');
  });
  const firstShare = rows.findIndex(one => !one.state && one.from !== null);
  rows.forEach((one, at) => {
    if (one.state && firstShare >= 0 && at > firstShare) bad(tr`ступень-состояние «${one.step.label}» стоит ниже ступеней по доле и может не показаться: поднимите её наверх`, 'warn');
  });
  return out;
}

export function tableFieldProblems(system: System): Problem[] {
  return fieldProblems(system).map(problem => ({
    where: { tab: 'rules' as const, section: 'tables', key: problem.table }, level: 'error' as const, text: problem.message,
  }));
}

export function fieldNameProblems(system: System): Problem[] {
  const out: Problem[] = [];
  const seen = new Set<string>();
  for (const field of fieldsOf(system)) {
    const where = { tab: 'sheet' as const, field: field.tag };
    if (seen.has(field.tag)) out.push({ where, level: 'error', text: tr`имя «${field.tag}» занято дважды — у колонок листа оно одно на всю систему` });
    seen.add(field.tag);
    if (!field.cell && system.tables?.[field.tag] && !isBook(system.tables[field.tag])) {
      out.push({ where, level: 'error', text: tr`имя «${field.tag}» носит и колонка листа, и таблица «${system.tables[field.tag]!.label || field.tag}»` });
    }
  }
  return out;
}

export function rowNameProblems(system: System): Problem[] {
  const out: Problem[] = [];
  for (const [id, table] of Object.entries(system.tables ?? {})) {
    if (!onSheet(table) || isSingle(table)) continue;
    const seen = new Set<string>();
    for (const row of table.rows ?? []) {
      const key = rowKeyOf(row);
      if (seen.has(key)) {
        out.push({ where: { tab: 'rules', section: 'tables', key: id }, level: 'error', text: tr`таблица «${table.label || id}»: строки зовутся одинаково — «${key}»; у клетки на листе имя одно` });
      }
      seen.add(key);
    }
  }
  return out;
}

export function labelTwinProblems(system: System): Problem[] {
  const out: Problem[] = [];
  const groups = new Map<string, { table: string; key: string; label: string }[]>();
  for (const [id, table] of Object.entries(system.tables ?? {})) {
    const group = isSingle(table) ? `single:${holderOf(table)}` : `table:${id}`;
    const list = groups.get(group) ?? [];
    for (const column of columnsOf(system, table)) list.push({ table: id, key: column.key, label: (column.label || column.key).trim() });
    groups.set(group, list);
  }
  for (const list of groups.values()) {
    const seen = new Map<string, { table: string; key: string; label: string }>();
    for (const column of list) {
      const name = column.label.toLowerCase();
      const first = seen.get(name);
      if (!first) { seen.set(name, column); continue; }
      const table = system.tables![column.table]!;
      const where = isSingle(table) && holderOf(table) === 'sheet'
        ? { tab: 'sheet' as const, field: column.key }
        : { tab: 'rules' as const, section: 'tables', key: column.table };
      const tables = first.table === column.table
        ? tr`в таблице «${table.label || column.table}»`
        : tr`в таблицах «${system.tables![first.table]!.label || first.table}» и «${table.label || column.table}»`;
      out.push({ where, level: 'warn', text: tr`${tables} два поля «${column.label}» — на листе и в формулах их не различить; переименуйте или удалите одно` });
    }
  }
  return out;
}

export function viewProblems(system: System): Problem[] {
  const out: Problem[] = [];
  const where = { tab: 'sheet' as const };
  for (const block of system.blocks ?? []) {
    for (const part of block.parts) {
      const table = system.tables?.[part.table];
      for (const [key, view] of Object.entries(part.views ?? {})) {
        const [first, second] = key.split('.');
        const columnKey = second ?? first!;
        const column = columnsOf(system, table).find(c => c.key === columnKey);
        if (!column) { out.push({ where, level: 'warn', text: tr`блок «${blockLabel(system, block.key)}»: вид задан колонке «${columnKey}», а её нет` }); continue; }
        const row = second ? (table?.rows ?? []).find(r => rowKeyOf(r) === first) : undefined;
        const who = tr`блок «${blockLabel(system, block.key)}», «${column.label || column.key}»${row ? tr` у строки «${row.label ?? String(row.value)}»` : ''}`;
        const family = columnFamily(column);
        const computed = column.expr !== undefined;
        if (family && !viewsFor(family, computed).includes(view.kind) && !(computed && !column.kind)) {
          out.push({ where, level: 'warn', text: tr`${who}: вид «${VIEW_LABELS[view.kind]}» не подходит к типу значения — на листе будет обычное поле` });
          continue;
        }
        const needs = viewNeeds(view.kind, column);
        if (needs.length) out.push({ where, level: 'warn', text: tr`${who}: виду «${VIEW_LABELS[view.kind]}» не хватает — ${needs.join(', ')}; на листе вместо него будет «—»` });
        const icon = iconsProblem(system, view, column.label || column.key);
        if (icon) out.push({ where, ...icon });
      }
    }
  }
  return out;
}

export function fieldRollProblems(system: System): Problem[] {
  const out: Problem[] = [];
  const taken = new Map<string, string>();
  for (const [key, roll] of Object.entries(system.rolls ?? {})) {
    const name = roll.label || key;
    const die = system.constants?.[roll.die];
    if (die?.kind !== 'die') out.push({ where: { tab: 'rules', section: 'rolls' }, level: 'error', text: tr`бросок «${name}»: кости «${roll.die}» нет в «Костях»` });
    else if (roll.pair && (roll.number !== 'sides' || (die.dice ?? []).length !== 2)) out.push({ where: { tab: 'rules', section: 'rolls' }, level: 'error', text: tr`бросок «${name}»: два поля бросают костью из двух видов, и число поля — грани кости` });
    else if (!roll.pair && (roll.number === 'count' || roll.number === 'sides') && (die.dice ?? []).length !== 1) out.push({ where: { tab: 'rules', section: 'rolls' }, level: 'error', text: tr`бросок «${name}»: число поля — ${roll.number === 'count' ? tr`сколько костей` : tr`грани кости`}, а кость «${die.label ?? roll.die}» составная` });
    else if (!roll.pair && !numbersOf(die as DieConstant).includes(roll.number ?? 'bonus')) out.push({ where: { tab: 'rules', section: 'rolls' }, level: 'error', text: NUMBER_MISFIT(name, rollNumberWord(roll.number ?? 'bonus'), ROLL_KIND_WORDS[kindOfRule(system, roll).kind ?? 'one']) });
    const where = { tab: 'rules' as const, section: 'rolls' };
    const broken = (ref: unknown): string | null => {
      if (typeof ref !== 'object' || ref === null) return null;
      try { compile(String((ref as { expr: unknown }).expr ?? '')); return null; } catch (err) { return (err as Error).message; }
    };
    if (exprsIn(roll).some(throwsDice)) out.push({ where, level: 'error', text: tr`бросок «${name}»: ${diceNotHere()}` });
    const rollKeys = new Set(['total', 'natural', 'rolled', 'atMax', 'atMin', 'edited', 'dice', 'parts', 'tags']);
    const strays = (ref: unknown): string[] => {
      const expr = typeof ref === 'object' && ref !== null ? String((ref as { expr?: unknown }).expr ?? '') : '';
      return [...new Set((formulaDeps(expr) ?? []).filter(dep => dep.startsWith(`${ROLL_NAME}.`)).map(dep => dep.split('.')[1]!).filter(key => !rollKeys.has(key)))];
    };
    for (const ref of [roll.total, roll.success, roll.margin, ...(Array.isArray(roll.degrees) ? roll.degrees.map(one => one.if) : [])]) {
      for (const key of strays(ref)) out.push({ where, level: 'error', text: tr`бросок «${name}»: у броска нет итога «${key}» — после «${NAME_LABELS.roll}» выберите итог из списка` });
    }
    if (roll.zero && roll.number !== 'count') out.push({ where, level: 'error', text: tr`бросок «${name}»: «если костей ноль» — только когда число поля задаёт, сколько костей бросить` });
    const early = [THRESHOLD_NAME, SUCCESS_NAME, MARGIN_NAME].filter(word => new RegExp(`@${word}(?![\\p{L}\\p{N}_])`, 'u').test(String(roll.total?.expr ?? '')));
    if (early.length) out.push({ where, level: 'error', text: tr`бросок «${name}»: «Итог» считается раньше порога, успеха и степеней — в нём нельзя читать «${early.join('», «')}»` });
    const totalBroken = broken(roll.total);
    if (totalBroken) out.push({ where, level: 'error', text: tr`бросок «${name}»: «Итог» — ${totalBroken}` });
    const keepBroken = broken(roll.keep);
    if (keepBroken) out.push({ where, level: 'error', text: tr`бросок «${name}»: «сколько оставить» — ${keepBroken}` });
    if ((roll.keep !== undefined || roll.fields.some(one => one.keep !== undefined)) && roll.number !== 'count') out.push({ where, level: 'error', text: tr`бросок «${name}»: оставить лучшие можно, только когда число поля — сколько костей` });
    const listed = Array.isArray(roll.degrees) ? roll.degrees : [];
    for (const [at, degree] of listed.entries()) {
      const bad = broken(degree.if);
      if (bad) out.push({ where, level: 'error', text: tr`бросок «${name}», степень «${degree.label || at + 1}»: ${bad}` });
    }
    const scale = roll.degrees && !Array.isArray(roll.degrees) ? roll.degrees : null;
    if (scale && !system.tables?.[scale.table]) out.push({ where, level: 'error', text: tr`бросок «${name}»: ступени берутся из таблицы «${scale.table}», а её нет в «Таблицах»` });
    if (scale?.of === 'margin' && !roll.margin && roll.number !== 'under' && roll.number !== 'over' && !roll.fields.some(one => one.threshold !== undefined)) {
      out.push({ where, level: 'error', text: tr`бросок «${name}»: ступень по степеням, а степеней правило не считает — задайте порог или «Степени числом»` });
    }
    if (listed.length || roll.success || roll.margin || roll.total) {
      for (const taken of [ROLLED_NAME, ROLL_NAME, NUMBER_NAME]) {
        if (fieldsOf(system).some(field => field.tag === taken)) out.push({ where, level: 'error', text: tr`бросок «${name}»: имя «${saidName(taken)}» в формулах броска значит сам бросок, его итог или число поля, а так зовётся и поле листа — переименуйте поле` });
      }
    }
    for (const entry of roll.fields) {
      const table = system.tables?.[entry.table];
      const column = columnsOf(system, table).find(one => one.key === entry.column);
      if (!table || !column) { out.push({ where: { tab: 'rules', section: 'rolls' }, level: 'error', text: tr`бросок «${name}»: колонки «${entry.column}» в таблице «${table?.label || entry.table}» нет` }); continue; }
      const ownKeep = broken(entry.keep);
      if (ownKeep) out.push({ where, level: 'error', text: tr`бросок «${name}», «${column.label || column.key}»: «сколько оставить» — ${ownKeep}` });
      if (entry.threshold !== undefined && (roll.number === 'under' || roll.number === 'over')) out.push({ where: { tab: 'rules', section: 'rolls' }, level: 'error', text: tr`бросок «${name}»: у «${column.label || column.key}» свой порог, а порог броска — само число поля` });
      const at = `${entry.table}.${entry.column}`;
      const other = taken.get(at);
      if (other) out.push({ where: { tab: 'rules', section: 'rolls' }, level: 'error', text: tr`«${column.label || column.key}» бросают двумя бросками: «${other}» и «${name}» — оставьте один` });
      else taken.set(at, name);
    }
  }
  for (const field of fieldsOf(system)) {
    if (!field.roll) continue;
    const where = { tab: 'sheet' as const, field: field.tag };
    const die = field.roll.die;
    if (!die) { out.push({ where, level: 'error', text: tr`по полю «${field.label}» бросают, но кость не выбрана` }); continue; }
    const constant = system.constants?.[die];
    const derived = Object.values(system.rolls ?? {}).some(roll => roll.die === die && roll.fields.some(one => one.table === field.home && (field.cell ? field.cell.column === one.column : field.tag === one.column)));
    if (!derived && (field.roll.count || field.roll.sides) && constant?.kind === 'die' && (constant.dice ?? []).length !== 1) {
      out.push({ where, level: 'error', text: tr`поле «${field.label}» задаёт число костей, а кость «${constant.label ?? die}» составная` });
    }
  }
  return out;
}
