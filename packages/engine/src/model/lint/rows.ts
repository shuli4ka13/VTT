import type { System, Effect, Step, Table } from '../types.ts';
import type { Node } from '../../formula/index.ts';
import { compile } from '../../formula/index.ts';
import { isRange, rowByKey, rowsOf } from '../tables.ts';
import { chainsOf, exprsIn, saidIn } from './shared.ts';
import type { Where } from '../references.ts';
import type { Problem } from './types.ts';
import { tr } from '../../words/tongue.ts';
import { registry } from '../../engine/steps/index.ts';

const wordTable = (system: System, key: unknown): Table | undefined => {
  const table = typeof key === 'string' ? system.tables?.[key] : undefined;
  if (!table || isRange(system, table) || table.otherwise !== undefined || table.shape === 'single' || table.shape === 'book' || !(table.rows ?? []).length) return undefined;
  return table;
};

function choicesOf(system: System, effect: Effect): Map<string, Table> {
  const out = new Map<string, Table>();
  for (const param of effect.params ?? []) {
    const table = param.kind === 'choice' ? wordTable(system, param.from) : undefined;
    if (table) out.set(param.key, table);
  }
  for (const step of [...(effect.steps ?? []), ...(effect.on ?? []).flatMap(handler => handler.steps ?? [])] as Step[]) {
    const loop = registry.get(step.type)?.rows?.(step as never) ?? null;
    const table = loop ? wordTable(system, loop.table) : undefined;
    if (loop && table) out.set(loop.as, table);
  }
  return out;
}

const children = (node: Node): Node[] => {
  switch (node.kind) {
    case 'Unary': return [node.operand];
    case 'Binary': return [node.left, node.right];
    case 'Conditional': return [node.test, node.then, node.otherwise];
    case 'Call': return node.args;
    case 'Pick': return [node.key];
    default: return [];
  }
};

function strayWords(source: string, choices: ReadonlyMap<string, Table>, system: System): { name: string; value: string; table: Table }[] {
  let root: Node;
  try { root = compile(source).ast; } catch { return []; }
  const out: { name: string; value: string; table: Table }[] = [];
  const check = (ref: Node | undefined, text: Node | undefined) => {
    if (ref?.kind !== 'Ref' || text?.kind !== 'Text' || text.dice) return;
    const table = choices.get(ref.tag);
    if (table && !rowByKey(system, table, text.value)) out.push({ name: ref.tag, value: text.value, table });
  };
  const visit = (node: Node) => {
    if (node.kind === 'Binary' && (node.op === '==' || node.op === '!=')) {
      check(node.left, node.right);
      check(node.right, node.left);
    }
    if (node.kind === 'Call' && node.name === 'has') check(node.args[0], node.args[1]);
    children(node).forEach(visit);
  };
  visit(root);
  return out;
}

export function rowWordProblems(system: System): Problem[] {
  const out: Problem[] = [];
  for (const [id, effect] of Object.entries(system.effects ?? {})) {
    const choices = choicesOf(system, effect);
    if (!choices.size) continue;
    const report = (where: Where, source: string) => {
      for (const found of strayWords(source, choices, system)) {
        const rows = rowsOf(found.table).map(row => `«${row.label || String(row.value)}»`).join(', ');
        const text = tr`у «${saidIn(system, id, found.name)}» нет строки «${found.value}» — сравнение всегда даёт «нет»; строки: ${rows}`;
        if (!out.some(one => one.text === text && JSON.stringify(one.where) === JSON.stringify(where))) out.push({ where, level: 'error', text });
      }
    };
    for (const chain of chainsOf(id, effect)) {
      chain.steps.forEach((step, index) => { for (const source of exprsIn(step)) report(chain.where(index), source); });
    }
    (effect.on ?? []).forEach((handler, index) => {
      for (const source of exprsIn({ if: (handler as { if?: unknown }).if })) report({ tab: 'effects', effect: id, part: 'on', handler: index }, source);
    });
    for (const source of exprsIn(effect.returns)) report({ tab: 'effects', effect: id }, source);
  }
  return out;
}
