import { NAMES } from '../words/names.ts';
import { itemCellWords } from '../model/item-ref.ts';
import { veiled, turnWord } from '../words/veil.ts';
import { translateFormula, NEUTRAL_WORDS, RU_WORDS } from '../formula/words.ts';
import { loopOf } from '../engine/steps/each.ts';
import { effectLabelOf } from './actions.ts';
import { bookView } from '../model/book-view.ts';
import { breakReasonWord, registry as stepRegistry, splitsTargets } from '../engine/steps/index.ts';
import { cellSaid, outcomeWords, partSaid, rollTitle as titleOf, tagSaid } from '../engine/roll-tags.ts';
import type { System, Sheet, Compendium } from '../model/types.ts';
import { hasField, valueWord, fieldOf } from '../model/sheet-columns.ts';
import { isSecret } from '../model/roles.ts';
import { walkSheet } from '../model/paths.ts';
import { typeColumn } from '../model/inherit.ts';
import { labelsAt } from '../model/names-at.ts';
import { forcedWords } from '../words/steps.ts';
import { addendsText, verdictText } from '../core/dice.ts';
import type { Addend } from '../core/dice.ts';
import { facedText } from '../core/against.ts';
import type { FacedTrace } from '../core/against.ts';
import { CALL_WORDS } from '../words/calls.ts';
import { tr } from '../words/tongue.ts';
import { inSystemTongue } from '../model/localize.ts';
import { isNobody } from '../engine/owners.ts';
import { flowOf } from '../model/flow.ts';
import type { Would, Card, CardRow, CardRoll, CardLanded } from '../core/log.ts';

const addsOf = (trace: Record<string, unknown>): Addend[] => (Array.isArray(trace.adds) ? trace.adds as Addend[] : []);

const addedOf = (trace: Record<string, unknown>): number => addsOf(trace).reduce((sum, one) => sum + one.value, 0);

const tagsOfStep = (step: Record<string, any> | undefined, trace?: Record<string, any>): string[] =>
  (trace?.tags ?? (step?.tags ?? step?.roll?.tags ?? []).filter((t: unknown) => typeof t === 'string')) as string[];

const rollTitle = (system: System, tags: string[], fallback: string): string => titleOf(fallback, tags, system);

const tagLabel = (system: System, tag: string, params: readonly { kind?: string; from?: unknown }[] = []): string | null => {
  const walked = walkSheet(system, tag);
  if (walked?.ok) return walked.label;
  for (const param of params) {
    if (param.kind !== 'record' || typeof param.from !== 'string') continue;
    const column = typeColumn(system, param.from, tag);
    if (column) return column.label || column.key;
  }
  return null;
};

const rollsText = (trace: Record<string, unknown>): string => {
  const rolls = (trace.rolls as number[]) ?? [];
  return trace.kept != null && rolls.length > 1 ? `[${rolls.join(', ')}] → ${trace.kept}` : `[${rolls.join(', ')}]`;
};

const rolled = (one: Record<string, unknown>): boolean => one.type === 'check' || (one.type === 'roll' && Boolean(one.by));

export interface PreviewParts { roll: boolean; versus: boolean }

export function previewLines(system: System, effectId: string, trace: Record<string, unknown>[], parts: PreviewParts = { roll: true, versus: true }): string[] {
  return inSystemTongue(system, () => previewLinesIn(system, effectId, trace, parts));
}

function previewLinesIn(system: System, effectId: string, trace: Record<string, unknown>[], parts: PreviewParts): string[] {
  const shown = trace.filter(one => !one.skipped && (!one.within || rolled(one)));
  const lines: string[] = [];
  for (const one of shown) {
    if (!parts.roll || one.type !== 'roll' || !one.by) continue;
    const tags = (one.tags as string[] | undefined) ?? [];
    const title = titleOf(tr`Бросок`, tags, system);
    lines.push(`${title}: ${rollsText(one)}${addendsText(addsOf(one))}${one.bonus ? ` + ${one.bonus}` : ''} = ${one.total}`);
  }
  for (const one of shown) {
    if (!parts.versus || one.type !== 'check' || one.unknown || one.blind) continue;
    const words = outcomeWords(system, (one.tags as string[] | undefined) ?? []);
    const forced = one.forced != null ? ` (${forcedWords(Number(one.forced), Boolean(one.success))})` : '';
    const named = typeof one.versusTag === 'string' ? `${tagLabel(system, one.versusTag, system.effects?.[effectId]?.params) ?? one.versusTag} ` : '';
    const against = typeof one.versusTag === 'string' && isSecret(fieldOf(system, one.versusTag)) ? named.trim() : `${named}${one.versus}`;
    lines.push(tr`против ${against}: ${one.success ? words.success : words.fail}${forced}`);
  }
  return lines;
}

export function describeEntry(
  entry: { fromId: string; toId: string; report: any },
  system: System, sheets: Sheet[], compendium?: Compendium | null,
): string {
  return inSystemTongue(system, () => {
    const { head, lines } = describeParts(entry, system, sheets, compendium);
    return lines.length ? `${head} · ${lines.join(' · ')}` : head;
  });
}

export function rollLine(row: CardRoll): string {
  const shown = row.dice.map(die => (die.was === undefined ? String(die.value) : `${die.was}→${die.value}`)).join(', ');
  const rolls = row.hits !== undefined ? tr`[${shown}] → успехов ${row.hits}` : row.kept !== undefined ? `[${shown}] → ${row.kept}` : `[${shown}]`;
  const edits = row.edits.length ? ` (${row.edits.join(', ')})` : '';
  const bonus = row.bonus ? (row.bonus.label !== undefined ? ` + ${row.bonus.label}: ${row.bonus.value}` : ` + ${row.bonus.value}`) : '';
  const parts = row.parts.length ? ' · ' + row.parts.map(part => `${part.label}: ${part.value}`).join(', ') : '';
  return `${row.title}: ${rolls}${edits}${addendsText(row.adds)}${bonus} = ${row.total}${parts}${row.verdict ?? ''}${row.gone ?? ''}`;
}

export function describeParts(
  entry: { fromId: string; toId: string; report: any },
  raw: System, sheets: Sheet[], compendium?: Compendium | null,
): { head: string; lines: string[]; card: Card | null; ahead: Ahead | null; steps: { trace: Record<string, unknown>; text: string }[] } {
  const system = bookView(raw, compendium);
  const nameOf = (id: string) => sheets.find(s => s.id === id)?.name ?? id;
  const label = String(entry.report.label ?? '') || effectLabelOf(system, entry.report.effect);
  const head = isNobody(entry.toId)
    ? tr`${nameOf(entry.fromId)} применяет «${label}» без цели`
    : entry.fromId === entry.toId
    ? tr`${nameOf(entry.fromId)} применяет «${label}»`
    : entry.report.reply
      ? tr`${nameOf(entry.fromId)} отвечает «${label}» по ${nameOf(entry.toId)}`
      : tr`${nameOf(entry.fromId)} применяет «${label}» по ${nameOf(entry.toId)}`;

  const changes = ((entry.report.changes ?? []) as { tag: string; from: unknown; to: unknown; sheetId?: string }[]).filter(c => !isSecret(fieldOf(system, c.tag)));
  const shown = changes.map(c => veiled(c.sheetId ?? entry.toId, c.tag,
    `${labelOf(c.tag)}: ${valueWord(c.from)} → ${valueWord(c.to)}`, `${labelOf(c.tag)}: ${turnWord(c.from, c.to)}`));
  function labelOf(tag: string): string {
    const item = itemCellWords(system, compendium, sheets, tag);
    if (item) return item;
    return tagLabel(system, tag, system.effects?.[String(entry.report.effect)]?.params) ?? tag;
  }
  const effect = system.effects[String(entry.report.effect)] as any;
  const stepOf = (trace: Record<string, unknown>) => (((trace.within ? system.effects[String(trace.within)] : effect) as any)?.steps ?? [])
    .find((step: any, index: number) => String(step.id ?? index) === String(trace.step));
  const params: { key: string; label?: string; kind?: string }[] = effect?.params ?? [];
  const sheetHeads = new Set([
    ...params.filter(p => p.kind === 'sheet').map(p => p.key),
    ...(effect?.steps ?? []).filter((step: any) => splitsTargets(step)).map((step: any) => loopOf(params as never, step)?.key).filter(Boolean) as string[],
    NAMES.holder,
  ]);
  const known = new Map<string, Map<string, string>>();
  const labelsFor = (id: string): Map<string, string> => {
    if (!known.has(id)) {
      const one = system.effects?.[id];
      known.set(id, one ? labelsAt(system, id, { part: 'steps', index: (one.steps ?? []).length }) : new Map());
    }
    return known.get(id)!;
  };
  const labels = labelsFor(String(entry.report.effect));
  const nameLabel = (name: string): string => {
    const dot = name.indexOf('.');
    const rest = dot > 0 ? name.slice(dot + 1) : '';
    const sheet = dot > 0 && !hasField(system, name) && (sheetHeads.has(name.slice(0, dot)) || hasField(system, rest));
    if (sheet) return nameLabel(rest);
    if (name.includes('.') && !hasField(system, name)) {
      const known = labels.get(name);
      if (known) return known;
      const output = outputLabel(name);
      return output !== name ? output : name.split('.').map(labelOf).join(' · ');
    }
    const param = params.find(p => p.key === name);
    if (param) return String(param.label ?? name);
    const source = (effect?.steps ?? []).find((step: any) => String(step.id) === name);
    if (source?.type === 'roll') return rollTitle(system, ((source.tags ?? []) as unknown[]).filter((tag): tag is string => typeof tag === 'string'), source.by || source.field ? tr`бросок` : tr`расчёт`);
    if (typeof source?.label === 'string' && source.label) return source.label;
    return labelOf(name);
  };
  const outputLabel = (name: string): string => {
    const [head, ...path] = name.split('.');
    const source = (effect?.steps ?? []).find((step: any) => String(step.id) === head);
    const outputs = (stepRegistry.get(String(source?.type)) as any)?.outputs as
      { path: string; label: string }[] | undefined;
    const found = outputs?.find(o => o.path === (path.length ? `.${path.join('.')}` : ''));
    return found?.label ?? name;
  };
  const refLabel = (ref: any, within?: unknown): string | null => {
    const own = within ? system.effects[String(within)] as any : null;
    const local = own && ref && typeof ref === 'object' && 'expr' in ref ? /^[@#]([\p{L}\p{N}_]+)((?:\.[\p{L}\p{N}_]+)*)$/u.exec(String(ref.expr).trim()) : null;
    if (local) {
      const param = ((own.params ?? []) as { key: string; label?: string; kind?: string }[]).find(p => p.key === local[1]);
      const tail = local[2] ? local[2].slice(1).split('.') : [];
      if (param && !tail.length) return String(param.label ?? param.key);
      if (param?.kind === 'sheet' && tail.length) return labelsFor(String(within)).get(tail.join('.'))?.split(' → ').pop() ?? labelOf(tail[tail.length - 1]!);
      if (param && tail.length) {
        const path = labelsFor(String(within)).get(`${local[1]}${local[2]}`);
        if (path) return path;
      }
    }
    if (typeof ref === 'string') return system.constants?.[ref]?.label ?? system.effects?.[ref]?.label ?? system.tables?.[ref]?.label ?? ref;
    if (!ref || typeof ref !== 'object') return null;
    if ('expr' in ref) {
      const exact = /^[@#]([\p{L}\p{N}_.-]+)$/u.exec(String(ref.expr).trim());
      if (exact) return nameLabel(exact[1]!);
      if (String(ref.expr).includes('(')) return null;
      const needs = new Map<string, string>(
        ((effect?.params ?? []) as { key: string; label?: string }[]).map(p => [String(p.key), String(p.label ?? p.key)]));
      return translateFormula(String(ref.expr), NEUTRAL_WORDS, RU_WORDS).replace(/[@#]([\p{L}\p{N}_.-]+)|[\p{L}\p{N}_-]+/gu,
        (word: string, name?: string) => (name ? nameLabel(name) : needs.get(word) ?? word));
    }
    return null;
  };
  const thrown = (trace: Record<string, any>): boolean => trace.type === 'roll' && Boolean(trace.by);
  const rollRow = (trace: Record<string, any>): CardRoll => {
    const step = stepOf(trace);
    const raw: number[] = Array.isArray(trace.raw) ? trace.raw : [];
    const faces = (trace.rolls ?? []) as number[];
    const verdict = verdictText({ threshold: trace.threshold, under: trace.under === true, success: trace.success, margin: trace.said, degree: trace.degree });
    const gone = CALL_WORDS.roll.canceled(trace.canceled ?? []);
    return {
      kind: 'roll',
      title: rollTitle(system, tagsOfStep(step, trace), tr`Бросок`),
      dice: faces.map((value, i) => (raw.length === faces.length && raw[i] !== value ? { value, was: raw[i]! } : { value })),
      ...(trace.read !== 'count' && trace.kept != null && faces.length > 1 ? { kept: trace.kept as number } : {}),
      ...(trace.read === 'count' ? { hits: trace.total - trace.bonus - addedOf(trace) } : {}),
      edits: [...((trace.edits ?? []) as string[])],
      adds: addsOf(trace).map(one => ({ label: one.label, value: one.value, ...(one.dice?.length ? { dice: one.dice.map(die => ({ sides: die.sides, value: die.value })) } : {}) })),
      ...(step?.bonus ? { bonus: { label: refLabel(step.bonus, trace.within) ?? tr`Бонус`, value: trace.bonus as number } } : trace.bonus ? { bonus: { value: trace.bonus as number } } : {}),
      total: trace.total as number,
      parts: Object.entries((trace.parts ?? {}) as Record<string, number>).map(([key, value]) => ({ label: partSaid(system, key), value })),
      ...(verdict ? { verdict } : {}),
      ...(gone ? { gone } : {}),
    };
  };
  const namedTrace = (trace: Record<string, any>): string | null => {
    const step = stepOf(trace);
    if (thrown(trace)) return rollLine(rollRow(trace));
    if (trace.type === 'check' && trace.blind) {
      const words = outcomeWords(system, (trace.tags as string[] | undefined) ?? []);
      const tags = (trace.tags as string[] | undefined) ?? [];
      const title = tags.length ? rollTitle(system, tags, tr`Проверка`) : refLabel(step?.value, trace.within) ?? tr`Проверка`;
      const told = trace.success === undefined ? tr`исход не выяснен`
        : `${trace.success ? words.success : words.fail} ${trace.forced != null ? `(${forcedWords(trace.forced, Boolean(trace.success))})` : tr`(по ответу)`}`;
      return `${title}: ${trace.total} — ${told}`;
    }
    if (trace.type === 'check') {
      const versus = typeof trace.versusTag === 'string' ? labelOf(trace.versusTag) : refLabel(step?.versus, trace.within) ?? tr`порог`;
      const degree = trace.degree !== undefined && trace.degree !== null ? tr`, степень ${trace.degree}` : '';
      const words = outcomeWords(system, (trace.tags as string[] | undefined) ?? []);
      const forced = trace.forced != null ? ` (${forcedWords(trace.forced, Boolean(trace.success))})` : '';
      const verdict = (trace.success ? words.success : words.fail) + forced + degree;
      const tags = (trace.tags as string[] | undefined) ?? [];
      const title = tags.length ? rollTitle(system, tags, tr`Проверка`) : refLabel(step?.value, trace.within) ?? tr`Проверка`;
      const faced = Array.isArray(trace.faced) ? (trace.faced as FacedTrace[]).map(facedText) : [];
      const secret = typeof trace.versusTag === 'string' && isSecret(fieldOf(system, trace.versusTag));
      const closed = typeof trace.of === 'string' && isSecret(fieldOf(system, trace.of));
      return [...faced, tr`${title}${closed ? '' : `: ${trace.total}`} против ${versus}${secret ? '' : `: ${trace.versus}`} — ${verdict}`].join(' · ');
    }
    return null;
  };
  const eventLabel = (id: string) => system.effects?.[id]?.label ?? id;
  const idle = (trace: Record<string, unknown>): boolean =>
    (trace.type === 'apply' && trace.from === trace.to) || stepRegistry.get(String(trace.type))?.idle?.(trace, system) === true;
  const secret = (trace: Record<string, unknown>): boolean => typeof trace.target === 'string' && isSecret(fieldOf(system, trace.target));
  const rowsOf = (traces: Record<string, unknown>[]): CardRow[] => traces.flatMap((trace: Record<string, unknown>): CardRow[] => {
    if (!trace.skipped && !trace.landed && !idle(trace) && !secret(trace) && !trace.unknown && thrown(trace)) return [rollRow(trace)];
    return linesOf([trace]).map(text => ({ kind: 'text' as const, text }));
  });
  const linesOf = (traces: Record<string, unknown>[]): string[] => traces.flatMap((trace: Record<string, unknown>) => {
    if (trace.skipped || trace.landed || idle(trace) || secret(trace)) return [];
    if (trace.unknown) {
      if (trace.within) return [];
      const blind = isNobody(entry.toId);
      if (flowOf(trace.type)) return blind ? [] : [tr`условие не выяснено — ветка пропущена`];
      const step = stepOf(trace);
      const said = typeof step?.label === 'string' && step.label ? step.label : null;
      return said ? [tr`«${said}»: не выяснено — шаг пропущен`] : blind ? [] : [tr`не выяснено — шаг пропущен`];
    }
    const named = trace.within && !rolled(trace) ? null : namedTrace(trace);
    if (named) return [named];
    const line = stepRegistry.get(String(trace.type))?.traceLine;
    if (!line) return [];
    const helpers = {
      labelOf, eventLabel, tagSaid: (tag: string) => tagSaid(system, tag), cellSaid: (table: string, column: string, value: unknown) => cellSaid(system, table, column, value),
      tableLabel: (id: string) => system.tables?.[id]?.label ?? id,
      effectLabel: (id: string) => effectLabelOf(system, id),
    };
    try { return [String((line as any)(trace, helpers))]; }
    catch { return []; }
  });

  const paramOf = (id: string, key: string) => (system.effects?.[id]?.params ?? []).find(one => one.key === key);
  const wouldPart = (one: Would): CardLanded => {
    if ('effect' in one) {
      const own = new Set(system.effects?.[one.effect]?.tags ?? []);
      const tags = one.tags.filter(tag => !own.has(tag)).map(tag => tagSaid(system, tag));
      const more = Object.entries(one.values).flatMap(([key, value]) => {
        const param = paramOf(one.effect, key);
        if (param?.kind === 'choice' || param?.kind === 'effect' || value === false || typeof value === 'string') return [];
        return [value === true ? String(param?.label ?? key) : `${param?.label ?? key} ${value}`];
      });
      return { label: eventLabel(one.effect), ...(one.amount === undefined ? {} : { amount: String(one.amount) }), details: [...(tags.length ? [tags.join(', ')] : []), ...more] };
    }
    if ('field' in one) {
      const sign = one.direction === 'add' ? '+' : one.direction === 'subtract' ? '−' : '=';
      return { label: labelOf(one.field), ...(one.amount === undefined ? {} : { amount: `${sign}${one.amount}` }), details: [] };
    }
    if ('status' in one) return { label: one.mode === 'remove' ? tr`снять «${effectLabelOf(system, one.status)}»` : `«${effectLabelOf(system, one.status)}»`, details: [] };
    return { label: tr`бросает цель: ${one.roll ? labelOf(one.roll) : rollTitle(system, one.tags, tr`бросок`)}`, details: [] };
  };
  const landedSaid = (part: CardLanded): string => [`${part.label}${part.amount === undefined ? '' : ` ${part.amount}`}`, ...part.details].join(' · ');
  const wouldSaid = (one: Would): string => landedSaid(wouldPart(one));
  const landedOf = (list: readonly string[]): string => (list.length ? tr`на цель легло бы: ${list.join('; ')}` : '');
  interface Said { text: string; would: boolean }
  const saidOf = (trace: Record<string, unknown>[], would: Would[]): Said[] =>
    [...linesOf(trace).map(text => ({ text, would: false })), ...would.map(one => ({ text: wouldSaid(one), would: true }))];
  const joined = (list: readonly Said[]): string[] =>
    [...list.filter(one => !one.would).map(one => one.text), landedOf(list.filter(one => one.would).map(one => one.text))].filter(Boolean);
  const worlds = ((entry.report.worlds ?? []) as { label: string; trace: Record<string, unknown>[]; would: Would[] }[])
    .map(one => ({ label: one.label, said: saidOf(one.trace, one.would) }));
  const calc = (list: readonly Said[]): Said[] => list.filter(one => !one.would);
  const lays = (list: readonly Said[]): Said[] => list.filter(one => one.would);
  const common = (lists: readonly Said[][]): number => {
    let at = 0;
    while (lists.length && lists.every(list => list[at] !== undefined && list[at]!.text === lists[0]![at]!.text)) at++;
    return at;
  };
  const sameCalc = common(worlds.map(one => calc(one.said)));
  const sameLays = common(worlds.map(one => lays(one.said)));
  const split = new Map<string, string[]>();
  for (const one of worlds) {
    const rest = [...calc(one.said).slice(sameCalc), ...lays(one.said).slice(sameLays)].map(piece => piece.text).join('; ') || '—';
    split.set(rest, [...(split.get(rest) ?? []), one.label]);
  }
  const calculation = worlds.length
    ? [
      ...joined([...calc(worlds[0]!.said).slice(0, sameCalc), ...lays(worlds[0]!.said).slice(0, sameLays)]),
      ...[...split].map(([rest, labels]) => `${labels.join(' / ')}: ${rest}`),
    ]
    : linesOf(entry.report.trace ?? []);
  const landed = worlds.length ? '' : landedOf(((entry.report.would ?? []) as Would[]).map(wouldSaid));

  const reactions = (entry.report.reactions ?? []) as {
    label: string; stopped?: { reason?: string } | null; effects?: string[];
  }[];
  const told = reactions
    .filter(r => !r.stopped)
    .map(r => {
      const hung = (r.effects ?? []).map(id => effectLabelOf(system, id)).join(', ');
      const lay = landedOf(((r as { would?: Would[] }).would ?? []).map(wouldSaid));
      return [hung ? `${r.label}: ${hung}` : r.label, lay].filter(Boolean).join(' — ');
    });

  const stopped = entry.report.stopped as { type: string; reason: string; note?: string } | null;
  const stop = stopped ? (stopped.note || breakReasonWord(stopped.type, stopped.reason)) : '';

  const lines = [...calculation, landed, shown.join(', '), told.join('; '), stop].filter(Boolean);
  const landedParts = ((entry.report.would ?? []) as Would[]).map(wouldPart);
  const traced = worlds.length ? [] : rowsOf(entry.report.trace ?? []);
  const changed = shown.join(', ');
  const lastSaid = traced.reduce((found, row, at) => (row.kind === 'text' ? at : found), -1);
  const rows: CardRow[] = worlds.length ? [] : [
    ...traced.map((row, at) => (row.kind === 'text' && at === lastSaid && !changed && !stop ? { ...row, outcome: true as const } : row)),
    ...(landedParts.length ? [{ kind: 'landed' as const, items: landedParts }] : []),
    ...(changed ? [{ kind: 'text' as const, text: changed, outcome: true as const }] : []),
    ...(told.length ? [{ kind: 'text' as const, text: told.join('; ') }] : []),
    ...(stop ? [{ kind: 'text' as const, text: stop, ...(changed ? {} : { outcome: true as const }) }] : []),
  ];
  const traces = (entry.report.trace ?? []) as Record<string, any>[];
  const ahead = ((): Ahead | null => {
    const first = traces.findIndex(trace => thrown(trace) && trace.by === entry.fromId && !trace.skipped && !trace.unknown && !trace.landed);
    const rolled = first < 0 ? null : traces[first]!;
    const check = traces.slice(first + 1).find(trace => trace.type === 'check' && !trace.skipped && (!rolled || trace.within === rolled.within));
    const tag = typeof check?.versusTag === 'string' ? check.versusTag : undefined;
    const known = check && !check.blind && !check.unknown && typeof check.versus === 'number' && !(tag && isSecret(fieldOf(system, tag)));
    const versusLabel = (): { label?: string } => {
      const said = tag ? labelOf(tag) : refLabel(stepOf(check!)?.versus, check!.within);
      return said && said !== String(check!.versus) ? { label: said } : known ? {} : { label: tr`порог` };
    };
    const rowOf = (one: Record<string, any>): Ahead['roll'] => {
      const row = rollRow(one);
      const shifted = typeof one.shifted === 'number' ? one.shifted : 0;
      const added = typeof one.added === 'number' ? one.added : 0;
      const field = typeof one.field === 'string' ? one.field : null;
      const bonus = field && row.bonus ? { label: labelOf(field), value: row.bonus.value - shifted - added } : row.bonus;
      const adds = [
        ...(shifted ? [{ label: refLabel(stepOf(one)?.shift, one.within) ?? tr`поправка`, value: shifted }] : []),
        ...(added ? [{ label: refLabel(stepOf(one)?.bonus, one.within) ?? tr`Бонус`, value: added }] : []),
        ...row.adds,
      ];
      return { ...row, adds, ...(bonus ? { bonus } : {}), ...(typeof one.spec === 'string' && one.spec ? { spec: one.spec } : {}) };
    };
    return rolled || check ? {
      ...(rolled ? { roll: rowOf(rolled) } : {}),
      ...(check ? { versus: { ...versusLabel(), ...(known ? { value: check.versus as number } : {}), ...(tag ? { tag } : {}) } } : {}),
    } : null;
  })();
  const steps = traces.flatMap(trace => {
    const text = linesOf([trace]).join(' · ');
    return text ? [{ trace, text }] : [];
  });
  return { head, lines, card: rows.some(row => row.kind !== 'text') ? { rows } : null, ahead, steps };
}

export interface Ahead {
  roll?: CardRoll & { spec?: string };
  versus?: { label?: string; value?: number; tag?: string };
}
