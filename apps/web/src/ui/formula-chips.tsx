import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import type { System } from '@vtt/schema';
import { matchTagQuery } from './tag-suggest.tsx';
import { fieldPaths, sheetPathLabel } from './paths.ts';
import { DESK_ID, NAME_LABELS, fieldsOf, readableFields, hasField, fieldLinkOf, ROW, tagWords, typeColumns, callAt, partAt, FUNCTION_SPECS, NEUTRAL_WORDS, tableColumnsOf, formOfRef, columnsOfRead } from '@vtt/engine';
import type { FunctionSpec, NameAt } from '@vtt/engine';
import { plainLabel, pickTail, literalSaid, pathSaid } from './formula-labels.ts';
import { formulaWords, useFormulaWords, shownFormula, storedFormula, functionIdOf, localName, localSpec, everyFunction } from './formula-lang.ts';
import { tablesOf, choiceTableOf, rowLabelOf, picksOf } from './formula-words.ts';
import { resolveNames, plain, NO_NAME } from './formula-resolve.ts';
import { valueSpot, rowPiece, choiceWords, choiceRanges, settleChoices } from './formula-values.ts';
import type { RowChoice } from './formula-values.ts';
import { t, useT } from '../i18n/index.ts';

function Signature({ at }: { at: { spec: FunctionSpec; index: number } }) {
  const { spec, index } = at;
  const current = partAt(spec, index);
  const lastMany = spec.parts[spec.parts.length - 1]?.many;
  return (
    <div className="chips__sig" aria-live="polite">
      <span className="chips__sig-call">
        {spec.name}(
        {spec.parts.map((part, at) => (
          <span key={at}>
            {at ? ', ' : ''}
            <span className={`chips__sig-part${part === current && (at === index || (part.many && index >= at)) ? ' is-on' : ''}${part.optional ? ' is-optional' : ''}`}>{part.label}</span>
          </span>
        ))}
        {lastMany ? ', …' : ''})
      </span>
      {current ? <span className="chips__sig-hint">{current.label} — {current.hint}</span> : <span className="chips__sig-hint">{spec.hint}</span>}
    </div>
  );
}


const statesOf = (system: System): { tag: string; label: string }[] =>
  Object.entries(system.effects ?? {})
    .filter(([, effect]) => effect.activation === 'passive')
    .map(([tag, effect]) => ({ tag, label: effect.label ?? tag }));

export type SheetNames = ReadonlyMap<string, string>;

function shortOf(label: string, base: string, baseLabel?: string): string {
  for (const name of [baseLabel, base.replace(/_/g, ' ')]) {
    const head = `${name} — `;
    if (name && label.startsWith(head)) return label.slice(head.length);
  }
  return label;
}

function typedPath(text: string, caret: number): { base: string; at: number; needle: string } | null {
  const found = text.slice(0, caret).match(/@([\p{L}\p{N}_]+(?:\.[\p{L}\p{N}_]+)*)\.([\p{L}\p{N}_]*)$/u);
  if (!found) return null;
  return { base: found[1]!, at: caret - found[0].length, needle: found[2]!.trim().toLowerCase() };
}

export function lookupNames(system: System, value: string): Map<string, string> {
  const out = new Map<string, string>();
  const call = new RegExp(`(?:${everyFunction('table', 'rows')})\\(\\s*"([^"]+)"`, 'gu');
  for (const found of value.matchAll(call)) {
    const table = system.tables?.[found[1]!];
    if (!table) continue;
    out.set(found[1]!, table.label || found[1]!);
    for (const column of typeColumns(system, found[1]!)) out.set(column.key, column.label || column.key);
  }
  return out;
}

const spoken = (text: string, names: Map<string, string>, system: System): string =>
  text.replace(/"([^"]+)"/gu, (whole, key: string) => { const said = names.get(key) ?? literalSaid(system, key); return said ? `«${said}»` : whole; });

const withSheets = (names?: Map<string, string>, sheets?: SheetNames): Map<string, string> => new Map([...(sheets ?? []), ...(names ?? [])]);

const onSheet = (tag: string, sheets?: SheetNames): { head: string; rest: string } | null => {
  const dot = tag.indexOf('.');
  if (dot <= 0) return null;
  const head = tag.slice(0, dot);
  return head === DESK_ID || sheets?.has(head) ? { head, rest: tag.slice(dot + 1) } : null;
};

const labelOfTag = (system: System, tag: string, extra?: Map<string, string>, sheets?: SheetNames): string => {
  const owned = onSheet(tag, sheets);
  const label = owned ? plainLabel(system, owned.rest, extra) : plainLabel(system, tag, withSheets(extra, sheets));
  return !owned && label === tag && sheets?.has(tag) ? sheets.get(tag)! : label;
};

const knownSheetName = (system: System, tag: string): boolean =>
  hasField(system, tag) || sheetPathLabel(system, tag) !== null || Boolean(system.effects?.[tag]);

export type Part = { text: string } | { tag: string; lit?: boolean; label?: string; by?: string; rest?: string };

const LONE_REF = /^\s*[@#]([\p{L}\p{N}_.]+)\s*$/u;

export function pickWords(system: System, part: { tag: string; by?: string; rest?: string }, table?: string, extra?: Map<string, string>, sheets?: SheetNames): string {
  const lone = LONE_REF.exec(part.by ?? '');
  const inner = lone?.[1];
  const own = inner?.startsWith(`${ROW}.`) && table
    ? tableColumnsOf(system, system.tables?.[table]).find(c => c.key === inner.slice(ROW.length + 1))
    : undefined;
  const by = own ? own.label || own.key : inner ? shortLabel(labelOfTag(system, inner, extra, sheets)) : (part.by ?? '').trim();
  return `${t('ui:chips.pickBy', { name: shortLabel(labelOfTag(system, part.tag, extra, sheets)), by })}${part.rest ? ` · ${pickTail(system, part.tag, part.rest)}` : ''}`;
}

export function pickOptions(system: System, table: string | undefined): { tag: string; label: string; group: string }[] {
  const own = table ? tableColumnsOf(system, system.tables?.[table]) : [];
  return own.filter(c => c.kind === 'column' && c.from).flatMap(column => fieldsOf(system)
    .filter(field => fieldLinkOf(system, field) === column.from)
    .map(field => ({
      tag: `${field.tag}.[@${ROW}.${column.key}]`,
      label: t('ui:chips.pickBy', { name: field.label ?? field.tag, by: column.label || column.key }),
      group: t('ui:chips.pickGroup'),
    })));
}

interface Op { label: string; hint: string; open: string; close?: string; word?: boolean }

const fn = (id: string, close: string): Op => {
  const name = localName(id);
  return { label: name, hint: localSpec(id)?.hint ?? '', open: `${name}(`, close, word: true };
};

const opsOf = (): Op[] => {
  const words = formulaWords();
  return [
    { label: '+', hint: t('ui:chips.op.add'), open: ' + ' },
    { label: '−', hint: t('ui:chips.op.sub'), open: ' - ' },
    { label: '×', hint: t('ui:chips.op.mul'), open: ' * ' },
    { label: '÷', hint: t('ui:chips.op.div'), open: ' / ' },
    { label: '( )', hint: t('ui:chips.op.parens'), open: '(', close: ')' },
    fn('floor', ')'),
    fn('ceil', ')'),
    fn('max', ', )'),
    fn('min', ', )'),
    fn('if', ', , )'),
    { label: words.and, hint: t('ui:chips.op.and'), open: ` ${words.and} `, word: true },
    { label: words.or, hint: t('ui:chips.op.or'), open: ` ${words.or} `, word: true },
    { label: words.not, hint: t('ui:chips.op.not'), open: `${words.not} `, word: true },
    { ...fn('has', ', "")'), label: words.functions.has === NEUTRAL_WORDS.functions.has ? words.functions.has : t('ui:chips.inList') },
  ];
};

const PICK = '[@#]([\\p{L}\\p{N}_]+(?:\\.[\\p{L}\\p{N}_]+)*)\\.\\[([^\\[\\]]*)\\]((?:\\.[\\p{L}\\p{N}_]+)*)';

const LAST_BARE = /[@#]([\p{L}\p{N}_]+)\s*$/u;

const PART = new RegExp(`${PICK}|[@#]([\\p{L}\\p{N}_.]+)|"([^"]*)"`, 'u');

function lookupArgs(value: string, open: number): { start: number; text: string }[] {
  const args: { start: number; text: string }[] = [];
  let depth = 0;
  let quote: string | null = null;
  let start = open + 1;
  for (let i = open; i < value.length; i++) {
    const ch = value[i]!;
    if (quote) { if (ch === quote) quote = null; continue; }
    if (ch === '"') { quote = ch; continue; }
    if (ch === '(') depth++;
    if (ch === ')') { depth--; if (depth === 0) { args.push({ start, text: value.slice(start, i) }); return args; } }
    if (ch === ',' && depth === 1) { args.push({ start, text: value.slice(start, i) }); start = i + 1; }
  }
  return args;
}

const quoted = (arg: { start: number; text: string } | undefined): { at: number; id: string } | null => {
  if (!arg) return null;
  const lead = arg.text.length - arg.text.trimStart().length;
  const m = /^"([^"]+)"$/u.exec(arg.text.trim());
  return m ? { at: arg.start + lead, id: m[1]! } : null;
};

export function columnsOfFirst(system: System, text: string, tables?: ReadonlyMap<string, string>): { key: string; label: string }[] | null {
  const lone = /^"([^"]+)"$/u.exec(text.trim());
  if (lone) {
    const id = lone[1]!;
    const form = system.tableForms?.[id];
    const found = form ? form.columns : system.tables?.[id] ? typeColumns(system, id) : null;
    return found ? found.map(c => ({ key: c.key, label: c.label || c.key })) : null;
  }
  if (!text.trim().startsWith('@') && !text.trim().startsWith('#')) return null;
  const names: NameAt[] = [...(tables ?? [])].map(([name, from]) => ({
    name, label: name, kind: 'choice', group: 'input', from,
    children: tableColumnsOf(system, system.tables?.[from]).filter(c => c.kind === 'table').map(c => ({ path: `.${c.key}`, label: c.label || c.key, kind: 'table', ...(c.from ? { from: c.from } : {}) })),
  }));
  const found = columnsOfRead(system, formOfRef(system, { expr: text.trim() }, names));
  return found ? found.map(c => ({ key: c.key, label: c.label || c.key })) : null;
}

const LOOKUP_COLUMN: Record<string, number> = { table: 2, rows: 1 };

export function columnSpot(system: System, before: string, tables?: ReadonlyMap<string, string>): { options: { key: string; label: string }[]; at: number } | null {
  const words = formulaWords().functions;
  let best: { options: { key: string; label: string }[]; at: number; open: number } | null = null;
  for (const [id, columnAt] of Object.entries(LOOKUP_COLUMN)) {
    const name = words[id as 'table' | 'rows'];
    for (const found of before.matchAll(new RegExp(`${name}\\(`, 'gu'))) {
      const open = found.index! + name.length;
      const args = lookupArgs(before, open);
      if (args.length !== columnAt || (best && best.open > open)) continue;
      if (before[args[columnAt - 1]!.start + args[columnAt - 1]!.text.length] !== ',') continue;
      const rest = before.slice(args[columnAt - 1]!.start + args[columnAt - 1]!.text.length + 1);
      if (rest.includes(')') || rest.includes('(')) continue;
      const options = columnsOfFirst(system, args[0]!.text, tables);
      if (!options) continue;
      const lead = rest.length - rest.trimStart().length;
      best = { options, at: before.length - rest.length + lead, open };
    }
  }
  return best ? { options: best.options, at: best.at } : null;
}

export function lookupLits(system: System, value: string, tables?: ReadonlyMap<string, string>): Map<number, string> {
  const out = new Map<number, string>();
  const words = formulaWords().functions;
  for (const [LOOKUP, columnAt] of [[words.table, 2], [words.rows, 1]] as const) {
    for (const found of value.matchAll(new RegExp(`${LOOKUP}\\(`, 'gu'))) {
      const args = lookupArgs(value, found.index! + LOOKUP.length);
      const table = quoted(args[0]);
      const owner = table ? system.tables?.[table.id] : undefined;
      if (table && owner) out.set(table.at, owner.label || table.id);
      const column = quoted(args[columnAt]);
      if (!column) continue;
      const hit = args[0] ? columnsOfFirst(system, args[0].text, tables)?.find(one => one.key === column.id) : undefined;
      if (hit) out.set(column.at, hit.label || column.id);
    }
  }
  return out;
}

const CHOICE_LITS = [
  /@([\p{L}\p{N}_.]+)\s*(?:==|!=)\s*(")/gu,
  new RegExp(`(?:${everyFunction('has')})\\(\\s*@([\\p{L}\\p{N}_.]+)\\s*,\\s*(")`, 'gu'),
];

export function choiceLits(system: System, value: string, tables?: ReadonlyMap<string, string>): Map<number, string> {
  const out = new Map<number, string>();
  const put = (tag: string, at: number) => {
    const end = value.indexOf('"', at + 1);
    if (end < 0) return;
    const label = rowLabelOf(system, choiceTableOf(system, tag, tables), value.slice(at + 1, end));
    if (label) out.set(at, label);
  };
  for (const pattern of CHOICE_LITS) for (const found of value.matchAll(pattern)) put(found[1]!, found.index! + found[0].length - 1);
  for (const found of value.matchAll(/"([^"]*)"\s*(?:==|!=)\s*@([\p{L}\p{N}_.]+)/gu)) {
    const label = rowLabelOf(system, choiceTableOf(system, found[2]!, tables), found[1]!);
    if (label) out.set(found.index!, label);
  }
  for (const found of value.matchAll(/"([A-Za-z][A-Za-z0-9_]*)"/gu)) {
    if (out.has(found.index!)) continue;
    const label = literalSaid(system, found[1]!);
    if (label) out.set(found.index!, label);
  }
  return out;
}

export function partsOf(value: string, known?: (tag: string) => boolean, lits?: Map<number, string>): Part[] {
  const out: Part[] = [];
  let text = '';
  let rest = value;
  let offset = 0;
  for (;;) {
    const m = rest.match(PART);
    if (!m || m.index === undefined) break;
    const cut = m.index + m[0].length;
    const lit = m[5] !== undefined;
    const picked = m[1] !== undefined;
    const keep = lit ? Boolean(lits?.has(offset + m.index)) : !known || known(picked ? m[1]! : m[4]!);
    if (!keep) {
      text += rest.slice(0, cut);
      rest = rest.slice(cut);
      offset += cut;
      continue;
    }
    out.push({ text: text + rest.slice(0, m.index) });
    out.push(lit ? { tag: m[5]!, lit: true, ...(lits?.get(offset + m.index) ? { label: lits.get(offset + m.index)! } : {}) }
      : picked ? { tag: m[1]!, by: m[2]!, ...(m[3] ? { rest: m[3].slice(1) } : {}) }
        : { tag: m[4]! });
    text = '';
    rest = rest.slice(cut);
    offset += cut;
  }
  out.push({ text: text + rest });
  return out;
}

interface Keyword { word: string; hint: string }

const keywords = (): Keyword[] => {
  const words = formulaWords();
  return [
    ...FUNCTION_SPECS.map(spec => ({ word: localName(spec.name, words), hint: spec.hint })),
    { word: `${words.not} ${localName('empty', words)}`, hint: t('ui:chips.op.notSet') },
    { word: words.and, hint: t('ui:chips.op.and') },
    { word: words.or, hint: t('ui:chips.op.or') },
    { word: words.not, hint: t('ui:chips.op.not') },
    { word: words.yes, hint: t('ui:chips.op.yes') },
    { word: words.no, hint: t('ui:chips.op.no') },
  ];
};

const rankOf = (f: { tag: string; label: string }, needle: string): number => {
  if (!needle) return 0;
  const label = f.label.toLowerCase();
  const tag = f.tag.toLowerCase();
  if (label === needle || tag === needle) return -1;
  if (label.startsWith(needle) || tag.startsWith(needle)) return 0;
  if (label.split(' → ').some((part, at) => at > 0 && part.startsWith(needle))) return 0;
  if (new RegExp(`\\b${needle.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}`, 'u').test(label)) return 1;
  if (label.includes(needle) || tag.includes(needle)) return 2;
  return 3;
};

export const shortLabel = (label: string): string => label.split(',')[0]!.trim();

export function joinParts(parts: Part[]): string {
  return parts.map(p => ('tag' in p
    ? (p.lit ? `"${p.tag}"` : p.by !== undefined ? `@${p.tag}.[${p.by}]${p.rest ? `.${p.rest}` : ''}` : `@${p.tag}`)
    : p.text)).join('');
}

const LONE_NUMBER = /^\s*-?\d+(?:[.,]\d+)?\s*$/;

export type NameOption = { tag: string; label: string; group: string };

export function namesOf(system: System, scope: { extraNames?: Map<string, string> | undefined; extraOptions?: { name?: string }[] | undefined; sheets?: SheetNames | undefined; table?: string | undefined }): NameOption[] {
  const { extraNames, extraOptions, sheets, table } = scope;
  const paths = fieldPaths(system);
  const desk = readableFields(system).filter(f => f.lives === 'desk').map(f => ({ tag: `${DESK_ID}.${f.tag}`, label: f.label ?? f.tag, group: NAME_LABELS.desk }));
  const sheet = [
    ...readableFields(system).filter(f => f.lives !== 'desk').map(f => ({ tag: f.tag, label: f.label ?? f.tag, via: false })),
    ...[...paths].map(([tag, label]) => ({ tag, label, via: true })),
  ];
  const offered = new Set((extraOptions ?? []).map(o => o.name).filter(Boolean));
  const viaSheet = (tag: string) => [...(sheets?.keys() ?? [])].some(name => extraNames?.has(`${name}.${tag}`));
  const ownerOf = (tag: string): string | undefined => {
    const head = tag.split('.')[0]!;
    return tag.includes('.') ? sheets?.get(head) : undefined;
  };
  const local = [...(extraNames ?? [])].filter(([tag]) => !offered.has(tag) && !viaSheet(tag) && !sheets?.has(tag)).map(([tag, label]) => {
    const owner = ownerOf(tag);
    return owner
      ? { tag, label: label.endsWith(` (${owner})`) ? label.slice(0, -` (${owner})`.length) : label, group: t('ui:chips.group.owner', { owner }) }
      : { tag, label, group: t('ui:chips.group.local') };
  }).sort((a, b) => a.label.split(' → ').length - b.label.split(' → ').length);
  const states = statesOf(system);
  if (!sheets?.size) {
    return [
      ...local, ...pickOptions(system, table), ...sheet.map(f => ({ tag: f.tag, label: f.label, group: f.via ? t('ui:chips.group.link') : t('ui:chips.group.field') })),
      ...states.map(s => ({ ...s, group: t('ui:chips.group.state') })), ...desk,
    ];
  }
  const named = [...sheets];
  return [
    ...local,
    ...named.map(([name, label]) => ({ tag: name, label, group: t('ui:chips.group.sheet') })),
    ...named.flatMap(([name, label]) => sheet.map(f => ({ tag: `${name}.${f.tag}`, label: f.label, group: t('ui:chips.group.owner', { owner: label }) }))),
    ...named.flatMap(([name, label]) => states.map(s => ({ tag: `${name}.${s.tag}`, label: s.label, group: t('ui:chips.group.stateOf', { owner: label }) }))),
    ...desk,
  ];
}

export function FormulaChips(props: Parameters<typeof LocalChips>[0]) {
  const words = useFormulaWords();
  const { value, onChange, onFinal } = props;
  return (
    <LocalChips
      {...props}
      value={shownFormula(value, words)}
      onChange={next => onChange(storedFormula(next, words))}
      {...(onFinal ? { onFinal: (text: string) => onFinal(storedFormula(text, words)) } : {})}
    />
  );
}

function LocalChips({ value, onChange, onFinal, system, table, placeholder, onKeyDown, onBlur, onFocus, prefix, suffix, names, extraNames, badges, sheets, extraOptions, calculator, readOnly, autoFocus, onChipPick, whole, notes = true, strict }: {
  value: string;
  onChange: (next: string) => void;
  system: System;
  table?: string;
  placeholder?: string;
  onFinal?: (text: string) => void;
  onKeyDown?: (e: React.KeyboardEvent) => void;
  onBlur?: () => void;

  onFocus?: () => void;

  onQuery?: (active: boolean) => void;

  prefix?: ReactNode;

  suffix?: ReactNode;

  names?: Record<string, ReactNode>;

  extraNames?: Map<string, string>;

  sheets?: SheetNames;

  extraOptions?: { group: string; label: string; name?: string; onPick: (insert: (piece: string) => string) => void }[];

  calculator?: boolean;

  readOnly?: boolean;

  autoFocus?: boolean;

  badges?: Map<string, string>;

  onChipPick?: (tag: string, label: string) => void;
  whole?: boolean;
  notes?: boolean;
  strict?: boolean;
}) {
  const t = useT('ui');
  const [active, setActive] = useState<number | null>(null);
  const paths = useMemo(() => fieldPaths(system), [system]);
  const marks = useMemo(() => tagWords(system), [system]);
  const lits = useMemo(() => new Map([...choiceLits(system, value, tablesOf(extraNames)), ...lookupLits(system, value, tablesOf(extraNames))]), [system, value, extraNames]);
  const parts = useMemo(
    () => partsOf(value, tag => {
      const owned = onSheet(tag, sheets);
      if (owned) return knownSheetName(system, owned.rest) || Boolean(extraNames?.has(owned.rest)) || pathSaid(system, owned.rest, withSheets(extraNames, sheets), true) !== null;
      return knownSheetName(system, tag) || Boolean(names?.[tag]) || Boolean(extraNames?.has(tag)) || Boolean(sheets?.has(tag)) || marks.has(tag) || ((tag.includes('.') || active === null || !LAST_BARE.test(value) || LAST_BARE.exec(value)?.[1] !== tag) && pathSaid(system, tag, withSheets(extraNames, sheets), true) !== null);
    }, lits),
    [value, system, names, extraNames, paths, sheets, marks, lits, active],
  );
  const host = useRef<HTMLDivElement>(null);
  const inputs = useRef(new Map<number, HTMLInputElement>());
  const leaving = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => { if (leaving.current) clearTimeout(leaving.current); }, []);
  const [caret, setCaret] = useState(0);
  const [highlight, setHighlight] = useState(0);
  const [closed, setClosed] = useState(false);
  const [swap, setSwap] = useState<number | null>(null);
  const [dot, setDot] = useState<{ index: number; text: string; offered?: boolean; base?: string; typed?: boolean } | null>(null);
  const signature = useMemo(() => {
    if (active === null || !parts[active] || !('text' in parts[active]!)) return null;
    const own = dot?.index === active ? dot.text : (parts[active] as { text: string }).text;
    const found = callAt(`${joinParts(parts.slice(0, active))}${own.slice(0, caret)}`, formulaWords(), name => functionIdOf(name));
    return found ? { ...found, spec: { ...found.spec, name: localName(found.spec.name) } } : null;
  }, [active, caret, parts, dot]);
  const menuRef = useRef<HTMLDivElement>(null);
  const focusOnce = useRef(Boolean(autoFocus));
  const sideOf = (tag: string) => {
    const owned = onSheet(tag, sheets);
    if (!owned) return null;
    return (
      <span className={`chips__side chips__side--${owned.head === DESK_ID ? 'desk' : 'sheet'}`} title={owned.head === DESK_ID ? t('chips.sideDesk', { name: NAME_LABELS.desk }) : t('chips.sideSheet', { name: sheets?.get(owned.head) ?? owned.head })}>
        {owned.head === DESK_ID ? NAME_LABELS.desk : sheets?.get(owned.head) ?? owned.head}
      </span>
    );
  };
  const badge = (tag: string) => (badges?.has(tag)
    ? <span className="chips__side chips__side--input" title={t('chips.inputTitle')}>{badges.get(tag)}</span>
    : marks.has(tag) && !hasField(system, tag) && !extraNames?.has(tag)
      ? <span className="chips__side chips__side--mark" title={t('chips.markTitle', { table: marks.get(tag) })}>{t('chips.mark')}</span>
      : null);

  const fields = useMemo(() => namesOf(system, { extraNames, extraOptions, sheets, table }), [system, extraNames, extraOptions, paths, sheets, table]);

  const pendingFocus = useRef<{ index: number; caret: number; value: string; offer?: boolean | 'dot' } | { offset: number; skip: string[]; offer?: boolean | 'dot' } | null>(null);
  useLayoutEffect(() => {
    const want = pendingFocus.current;
    if (!want) return;
    let index = -1;
    let at = 0;
    if ('offset' in want) {
      if (want.skip.includes(value)) return;
      let start = 0;
      for (const [i, part] of parts.entries()) {
        const length = 'tag' in part ? joinParts([part]).length : part.text.length;
        if (!('tag' in part) && want.offset <= start + length) { index = i; at = Math.max(0, want.offset - start); break; }
        start += length;
      }
    } else {
      if (want.value !== value) return;
      index = want.index;
      at = want.caret;
    }
    const el = inputs.current.get(index);
    if (!el) return;
    pendingFocus.current = null;
    el.focus();
    el.setSelectionRange(at, at);
    const formed = want.offer && at === 0 ? chipBefore(index) : null;
    if (formed && (deeper(formed).fields.length || deeper(formed).extras.length)) {
      const preferred = whole ? undefined : picksOf(extraNames)?.get(formed);
      setDot({ index, text: '', offered: true, ...(want.offer === 'dot' ? { typed: true } : {}) });
      setCaret(0);
      setHighlight(Math.max(0, [formed, ...deeper(formed).fields.map(f => f.tag)].indexOf(preferred ?? formed)));
      setClosed(false);
    }
  });

  const commitParts = (next: Part[], focusAt?: { index: number; caret: number }) => {
    const joined = joinParts(next);
    if (focusAt) pendingFocus.current = { ...focusAt, value: joined };
    onChange(joined);
    const tables = tablesOf(extraNames);
    const named = resolveNames(joined, fields, { final: true, skip: choiceRanges(choiceWords(system, joined, tables)) });
    onFinal?.(settleChoices(system, named.text, tables));
  };

  const chipBefore = (index: number): string | null => {
    const before = parts[index - 1];
    return index > 0 && before && 'tag' in before && !before.lit && before.by === undefined ? before.tag : null;
  };
  const deeper = (base: string) => {
    const prefix = `${base}.`;
    const through = [...(sheets?.keys() ?? [])].filter(name => name !== base).map(name => `${name}.${base}.`);
    return {
      fields: fields.filter(f => f.tag.startsWith(prefix) || through.some(via => f.tag.startsWith(via))),
      extras: (extraOptions ?? []).filter(o => o.name?.startsWith(prefix)),
    };
  };
  const tail = (label: string): string => label.split(' · ').pop() ?? label;
  const dotted = dot && active === dot.index ? dot.base ?? chipBefore(dot.index) : null;

  const bareQuery = (text: string, at: number): { at: number; needle: string } | null => {
    const found = matchTagQuery(text, at);
    if (!found || text[found.at] === '@') return found;
    const words = (/(?:[\p{L}\p{N}_]+ )+$/u.exec(text.slice(0, found.at))?.[0] ?? '').split(' ').filter(Boolean);
    const labels = [...fields.map(f => f.label), ...(extraOptions ?? []).map(o => o.label)].map(plain);
    for (let size = words.length; size >= 1; size -= 1) {
      const lead = `${words.slice(-size).join(' ')} `;
      if (labels.some(label => label.startsWith(plain(`${lead}${found.needle}`)))) return { at: found.at - lead.length, needle: `${lead}${found.needle}`.toLowerCase() };
    }
    return found;
  };

  const typed = !dotted && active !== null && 'text' in (parts[active] ?? {})
    ? typedPath((parts[active] as { text: string }).text, caret)
    : null;
  const through = typed && (deeper(typed.base).fields.length || deeper(typed.base).extras.length) ? typed : null;
  const query = dotted
    ? { at: 0, needle: dot!.offered ? '' : dot!.text.slice(1, caret).trim().toLowerCase() }
    : through
      ? { at: through.at, needle: through.needle }
      : active !== null && 'text' in (parts[active] ?? {})
        ? bareQuery((parts[active] as { text: string }).text, caret)
        : null;
  const tags = new Set(fields.map(f => f.tag));
  const inside = (tag: string): string | null => {
    const at = tag.indexOf('.');
    const base = at > 0 ? tag.slice(0, at) : '';
    return base && tags.has(base) ? base : null;
  };
  const below = (base: string): number => fields.filter(f => inside(f.tag) === base).length;
  const hidden = (f: { tag: string }, needle: string): boolean => {
    const base = inside(f.tag);
    if (!base) return false;
    const label = (fields.find(one => one.tag === base)?.label ?? '').toLowerCase();
    return !needle || base.toLowerCase().startsWith(needle) || label.startsWith(needle);
  };
  const wholeRow = dotted && dot!.offered ? fields.filter(f => f.tag === dotted).slice(0, 1) : [];
  const baseMatches = dotted || through
    ? [...wholeRow, ...deeper(dotted ?? through!.base).fields
      .filter(f => !query!.needle || rankOf({ tag: '', label: tail(f.label) }, query!.needle) < 3)
      .sort((a, b) => rankOf({ tag: '', label: tail(a.label) }, query!.needle) - rankOf({ tag: '', label: tail(b.label) }, query!.needle))
      .slice(0, 12)]
    : query
      ? fields.filter(f => (!query.needle || rankOf(f, query.needle) < 3) && !hidden(f, query.needle))
        .sort((a, b) => rankOf(a, query.needle) - rankOf(b, query.needle))
        .slice(0, 12)
      : [];
  const baseExtras = dotted || through
    ? deeper(dotted ?? through!.base).extras
      .filter(o => !query!.needle || rankOf({ tag: '', label: tail(o.label) }, query!.needle) < 3)
      .sort((a, b) => rankOf({ tag: '', label: tail(a.label) }, query!.needle) - rankOf({ tag: '', label: tail(b.label) }, query!.needle))
    : query
      ? (extraOptions ?? [])
        .filter(o => (!query.needle || rankOf({ tag: '', label: o.label }, query.needle) < 3) && !(o.name && hidden({ tag: o.name }, query.needle)))
        .sort((a, b) => rankOf({ tag: '', label: a.label }, query.needle) - rankOf({ tag: '', label: b.label }, query.needle))
      : [];
  const bare = query && active !== null && 'text' in (parts[active] ?? {})
    ? (parts[active] as { text: string }).text[query.at] !== '@'
    : false;
  const baseWords = query && bare && !dotted && !through
    ? keywords().filter(one => query.needle !== '' && rankOf({ tag: '', label: one.word }, query.needle) < 1)
      .sort((a, b) => rankOf({ tag: '', label: a.word }, query.needle) - rankOf({ tag: '', label: b.word }, query.needle))
      .slice(0, 8)
    : [];
  const tables = tablesOf(extraNames);
  const textAt = active !== null && 'text' in (parts[active] ?? {}) ? (parts[active] as { text: string }).text : null;
  const heard = textAt === null ? null : `${joinParts(parts.slice(0, active!))}${(dot?.index === active ? dot.text : textAt).slice(0, caret)}`;
  const columnFound = heard === null ? null : columnSpot(system, heard, tables);
  const columnNeedle = columnFound && heard !== null ? heard.slice(columnFound.at).replace(/^"/, '').toLowerCase() : '';
  const columnList: RowChoice[] = columnFound
    ? columnFound.options.filter(c => !columnNeedle || c.label.toLowerCase().includes(columnNeedle) || c.key.toLowerCase().startsWith(columnNeedle)).map(c => ({ key: c.key, label: c.label, raw: false }))
    : [];
  const swapping = swap !== null && active === swap + 1;
  const choiceHit = columnList.length ? null : swapping
    ? valueSpot(system, joinParts(parts.slice(0, swap!)), joinParts(parts.slice(swap! + 1)), tables)
    : heard !== null && textAt !== null ? valueSpot(system, heard, textAt.slice(caret) + joinParts(parts.slice(active! + 1)), tables) : null;
  const spotOptions: RowChoice[] = columnList.length ? columnList : choiceHit?.options ?? [];
  const spotGroup = columnList.length ? t('chips.columnGroup') : t('chips.rowGroup');
  const pickColumn = (key: string) => {
    if (!columnFound || active === null) return;
    const part = parts[active] as { text: string };
    const lead = joinParts(parts.slice(0, active)).length;
    const before = part.text.slice(0, Math.max(0, columnFound.at - lead));
    const rest = part.text.slice(caret).replace(/^[^,)]*"/u, m => (m.includes('"') ? '' : m));
    const piece = `"${key}"`;
    commitParts(parts.map((p, i) => (i === active ? { text: before + piece + rest } : p)), { index: active, caret: before.length + piece.length });
  };
  const pickValue = (row: RowChoice) => {
    if (!choiceHit || active === null) return;
    const piece = rowPiece(row);
    if (swapping) {
      const start = joinParts(parts.slice(0, swap!)).length;
      const at = swap!;
      setSwap(null);
      setClosed(true);
      pendingFocus.current = { offset: start + piece.length, skip: [] };
      commitParts(parts.map((p, i) => (i === at ? { text: piece } : p)));
      return;
    }
    const part = parts[active] as { text: string };
    const lead = joinParts(parts.slice(0, active)).length;
    const before = part.text.slice(0, Math.max(0, choiceHit.at - lead));
    const rest = part.text.slice(caret + choiceHit.tail(part.text.slice(caret)));
    pendingFocus.current = { offset: lead + before.length + piece.length, skip: [] };
    commitParts(parts.map((p, i) => (i === active ? { text: before + piece + rest } : p)));
  };
  const pickSpot = (key: string) => {
    if (columnList.length) pickColumn(key);
    else { const row = spotOptions.find(one => one.key === key); if (row) pickValue(row); }
  };
  const extras: typeof baseExtras = spotOptions.length ? spotOptions.map(c => ({ group: spotGroup, label: c.label, name: c.key, onPick: () => undefined })) : baseExtras;
  const matches = spotOptions.length ? [] : baseMatches;
  const words = spotOptions.length ? [] : baseWords;
  const shownMenu = !closed && (words.length > 0 || matches.length > 0 || extras.length > 0);
  const total = words.length + extras.length + matches.length;
  const lit = total ? Math.min(highlight, total - 1) : 0;
  const pickDotted = (tag: string) => {
    if (!dot) return;
    const rest = dot.offered ? (parts[dot.index] as { text: string }).text : dot.text.slice(caret);
    const next = parts.map((p, i) => (i === dot.index - 1 ? { tag } : i === dot.index ? { text: rest } : p));
    setDot(null);
    commitParts(next, { index: dot.index, caret: 0 });
  };
  const baseOf = (tag: string): string | null => {
    for (let base = tag; base; base = base.includes('.') ? base.slice(0, base.lastIndexOf('.')) : '') {
      if (fields.some(f => f.tag === base) && (deeper(base).fields.length || deeper(base).extras.length)) return base;
    }
    return null;
  };
  const offerAt = (chipIndex: number, tag: string): void => {
    const base = baseOf(tag);
    const input = inputs.current.get(chipIndex + 1);
    if (!base || !input) return;
    input.focus();
    input.setSelectionRange(0, 0);
    const list = [base, ...deeper(base).fields.map(f => f.tag)];
    setDot({ index: chipIndex + 1, text: '', offered: true, base });
    setCaret(0);
    setHighlight(Math.max(0, list.indexOf(tag)));
    setClosed(false);
  };
  const chooseExtra = (option: (typeof extras)[number]) => {
    if (spotOptions.length) pickSpot(option.name!); else if (dotted && option.name) pickDotted(option.name); else if (through && option.name) pick(option.name); else pickExtra(option.onPick);
  };
  const chooseField = (tag: string) => {
    if (dotted) pickDotted(tag); else pick(tag);
  };
  const pickAt = (index: number) => {
    if (index < extras.length) chooseExtra(extras[index]!);
    else if (index < extras.length + matches.length) chooseField(matches[index - extras.length]!.tag);
    else pickWord(words[index - extras.length - matches.length]!.word);
  };

  const pickWord = (word: string) => {
    if (active === null || !query) return;
    const part = parts[active] as { text: string };
    const before = part.text.slice(0, query.at);
    const after = part.text.slice(caret);
    const piece = localSpec(word) ? `${word}(` : word.includes(' ') ? `${word}(` : `${word} `;
    const text = before + piece + after;
    commitParts(parts.map((p, i) => (i === active ? { text } : p)), { index: active, caret: before.length + piece.length });
  };

  const pickExtra = (onPick: (insert: (piece: string) => string) => void) => {
    if (active === null || !query) return;
    const part = parts[active] as { text: string };
    const before = part.text.slice(0, query.at);
    const after = part.text.slice(caret);
    const start = joinParts(parts.slice(0, active)).length + before.length;
    const emptied = joinParts(parts.map((p, i) => (i === active ? { text: before + after } : p)));
    const insert = (piece: string) => {
      pendingFocus.current = { offset: start + piece.length, skip: [value, emptied] };
      return joinParts(parts.map((p, i) => (i === active
        ? { text: before + piece + after }
        : p)));
    };
    onChange(emptied);
    setClosed(true);
    onPick(insert);
  };

  const pick = (tag: string) => {
    if (active === null || !query) return;
    const part = parts[active] as { text: string };

    const before = part.text.slice(0, query.at);
    const after = part.text.slice(caret);
    const next = [
      ...parts.slice(0, active),
      { text: before }, { tag }, { text: after },
      ...parts.slice(active + 1),
    ];
    commitParts(next, { index: active + 2, caret: 0 });
    if (pendingFocus.current && baseOf(tag) === tag) pendingFocus.current = { ...pendingFocus.current, offer: true };
  };

  const insertOp = (open: string, close = '') => {
    const index = active !== null && 'text' in (parts[active] ?? {}) ? active : parts.length - 1;
    const part = parts[index] as { text: string };
    const at = index === active ? Math.min(caret, part.text.length) : part.text.length;
    const text = part.text.slice(0, at) + open + close + part.text.slice(at);
    const next = parts.map((p, i) => (i === index ? { text } : p));
    setCaret(at + open.length);
    commitParts(next, { index, caret: at + open.length });
  };


  const OPS = opsOf();
  const opButton = (op: Op) => (
    <button
      key={op.label} type="button"
      className={op.word ? 'chips__op chips__op--word' : 'chips__op'}
      title={op.hint}
      onMouseDown={e => { e.preventDefault(); insertOp(op.open, op.close); }}
    >{op.label}</button>
  );

  const editText = (index: number, entered: string, enteredAt: number) => {
    const continued = dot?.index === index && dot.offered && dot.typed && /^[\p{L}\p{N}_]/u.test(entered);
    const typed = continued ? `.${entered}` : entered;
    const typedAt = continued ? enteredAt + 1 : enteredAt;
    const base = chipBefore(index);
    if (base && typed.startsWith('.') && (dot?.index === index || !(parts[index] as { text: string }).text.startsWith('.'))) {
      const below = deeper(base);
      if (below.fields.length || below.extras.length) {
        setDot({ index, text: typed });
        setCaret(typedAt);
        setHighlight(0);
        setClosed(false);
        return;
      }
    }
    if (dot?.index === index) setDot(null);
    setSwap(null);
    const glued = index > 0 && 'tag' in (parts[index - 1] ?? {}) && /^[\p{L}\p{N}_.]/u.test(typed);
    const text = glued ? ` ${typed}` : typed;
    const at = glued ? typedAt + 1 : typedAt;
    setHighlight(0);
    setClosed(false);
    const staying = text.includes('@') || valueSpot(system, joinParts(parts.slice(0, index)) + text.slice(0, at), text.slice(at) + joinParts(parts.slice(index + 1)), tablesOf(extraNames)) !== null;
    const seen = staying ? { text, caret: at } : resolveNames(text, fields, { caret: at });
    const opened = staying ? null : /@([\p{L}\p{N}_]+(?:\.[\p{L}\p{N}_]+)*)\.$/u.exec(seen.text.slice(0, seen.caret));
    if (opened && (deeper(opened[1]!).fields.length || deeper(opened[1]!).extras.length)) {
      const split = [
        ...parts.slice(0, index),
        { text: seen.text.slice(0, opened.index) }, { tag: opened[1]! }, { text: seen.text.slice(seen.caret) },
        ...parts.slice(index + 1),
      ];
      commitParts(split, { index: index + 2, caret: 0 });
      if (pendingFocus.current) pendingFocus.current = { ...pendingFocus.current, offer: 'dot' };
      return;
    }
    const next = parts.map((p, i) => (i === index ? { text: seen.text } : p));
    setCaret(seen.caret);
    if (seen.text.includes('@')) pendingFocus.current = { offset: joinParts(parts.slice(0, index)).length + seen.caret, skip: [], offer: true };
    commitParts(next);
  };

  const dropChip = (chipIndex: number) => {

    const before = parts[chipIndex - 1] as { text: string } | undefined;
    const after = parts[chipIndex + 1] as { text: string } | undefined;
    const merged = { text: `${before?.text ?? ''}${after?.text ?? ''}` };
    const next = [
      ...parts.slice(0, Math.max(0, chipIndex - 1)),
      merged,
      ...parts.slice(chipIndex + 2),
    ];
    commitParts(next, { index: Math.max(0, chipIndex - 1), caret: (before?.text ?? '').length });
  };

  const leave = () => {
    setDot(null);

    if (leaving.current) clearTimeout(leaving.current);
    leaving.current = setTimeout(() => {
      leaving.current = null;
      if (host.current && !host.current.contains(document.activeElement)) {
        setActive(null);
        setSwap(null);
        onBlur?.();
      }
    }, 120);
  };

  const chipText = (part: { tag: string; by?: string; rest?: string }): string => (part.by !== undefined
    ? pickWords(system, part, table, extraNames, sheets)
    : shortLabel(labelOfTag(system, part.tag, extraNames, sheets)));

  const unknownLine = notes && !readOnly
    ? (() => {
      const own = !strict && active !== null && 'text' in (parts[active] ?? {}) ? joinParts(parts.slice(0, active)).length + Math.min(caret, (parts[active] as { text: string }).text.length) : undefined;
      const tables = tablesOf(extraNames);
      const words = choiceWords(system, value, tables, own);
      const found = resolveNames(value, fields, { ...(own === undefined ? { final: true } : { caret: own }), skip: choiceRanges(words) }).unknown[0];
      if (found) return NO_NAME(found);
      const miss = words.find(word => word.put === null && !word.typing);
      return miss ? t('resolve.noRow', { owner: shortLabel(labelOfTag(system, miss.tag, extraNames, sheets)), word: miss.typed }) : null;
    })()
    : null;

  const swapable = (index: number): boolean => !readOnly && valueSpot(system, joinParts(parts.slice(0, index)), joinParts(parts.slice(index + 1)), tablesOf(extraNames)) !== null;

  const empty = parts.length === 1 && !(parts[0] as { text: string }).text;

  const lookups = lookupNames(system, value);
  if (readOnly) {
    return (
      <span className="chips chips--read" data-value={value}>
        {prefix}
        {empty ? <span className="chips__placeholder">{placeholder}</span> : parts.map((part, index) => ('tag' in part ? (
          part.lit ? (
            <span key={index} className="chips__chip chips__chip--lookup" title={t('chips.fromTable')}>{part.label ?? lookups.get(part.tag) ?? part.tag}</span>
          ) : names?.[part.tag] !== undefined ? (
            <span key={index} className="chips__group">{names[part.tag]}</span>
          ) : (
            <span
              key={index}
              className={`chips__chip${onChipPick ? ' chips__chip--pick' : ''}`}
              title={onChipPick ? t('chips.whence') : undefined}
              onClick={onChipPick ? e => { e.stopPropagation(); onChipPick(part.tag, labelOfTag(system, part.tag, extraNames, sheets)); } : undefined}
            >
              {sideOf(part.tag)}
              <span>{chipText(part)}</span>
              {badge(part.tag)}
            </span>
          )
        ) : <span key={index} className="chips__word">{spoken(part.text, lookups, system)}</span>))}
      </span>
    );
  }

  return (
    <div className="chips" ref={host} onKeyDown={onKeyDown} data-value={value}>
      <div className="chips__row" onMouseDown={e => {
        if (e.target === e.currentTarget) {
          e.preventDefault();
          inputs.current.get(parts.length - 1)?.focus();
        }
      }}>
        {prefix}
        {parts.map((part, index) => 'tag' in part ? (
          part.lit ? (
            <span key={index} className="chips__chip chips__chip--lookup" title={t('chips.fromTable')}>
              <span
                className={swapable(index) ? 'chips__name--pick' : undefined}
                onMouseDown={swapable(index) ? e => {
                  e.preventDefault();
                  setSwap(index);
                  setClosed(false);
                  setHighlight(0);
                  inputs.current.get(index + 1)?.focus();
                  setActive(index + 1);
                } : undefined}
              >{part.label ?? lookups.get(part.tag) ?? part.tag}</span>
              <button type="button" className="chips__x" aria-label={t('common:removeLower')}
                onMouseDown={e => { e.preventDefault(); dropChip(index); }}>×</button>
            </span>
          ) : names?.[part.tag] !== undefined ? (
            <span key={index} className="chips__group">{names[part.tag]}</span>
          ) : (
          <span key={index} className="chips__chip">
            {sideOf(part.tag)}
            <span
              title={onChipPick ? t('chips.whenceOf', { name: labelOfTag(system, part.tag, extraNames, sheets) }) : labelOfTag(system, part.tag, extraNames, sheets)}
              className={onChipPick || (part.by === undefined && baseOf(part.tag)) ? 'chips__name--pick' : undefined}
              onMouseDown={e => {
                if (part.by !== undefined) { if (onChipPick) { e.preventDefault(); onChipPick(part.tag, labelOfTag(system, part.tag, extraNames, sheets)); } return; }
                if (!onChipPick && !baseOf(part.tag)) return;
                e.preventDefault();
                offerAt(index, part.tag);
                onChipPick?.(part.tag, labelOfTag(system, part.tag, extraNames, sheets));
              }}
            >
              {chipText(part)}
            </span>
            {badge(part.tag)}
            <button
              type="button" className="chips__x" aria-label={t('chips.removeField')}
              onMouseDown={e => { e.preventDefault(); dropChip(index); }}
            >×</button>
          </span>
          )
        ) : (
          <input
            key={index}
            ref={el => {
              if (!el) { inputs.current.delete(index); return; }
              inputs.current.set(index, el);
              if (focusOnce.current && index === parts.length - 1) {
                focusOnce.current = false;
                el.focus();
                el.setSelectionRange(parts.length === 1 && LONE_NUMBER.test(el.value) ? 0 : el.value.length, el.value.length);
              }
            }}

            className={`chips__text ${!part.text && index !== parts.length - 1 ? 'chips__text--ghost' : ''}`}
            value={dot?.index === index && !dot.offered ? dot.text : part.text}
            placeholder={empty ? placeholder : undefined}
            size={Math.max(1, (dot?.index === index && !dot.offered ? dot.text : part.text).length || (empty ? (placeholder?.length ?? 8) : 1))}
            spellCheck={false}
            onFocus={e => { setActive(index); setCaret(e.currentTarget.selectionStart ?? 0); setClosed(false); onFocus?.(); }}
            onBlur={leave}
            onChange={e => { setCaret(e.currentTarget.selectionStart ?? e.target.value.length); editText(index, e.target.value, e.currentTarget.selectionStart ?? e.target.value.length); }}
            onKeyUp={e => { setCaret(e.currentTarget.selectionStart ?? 0); if (['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(e.key)) setClosed(false); }}
            onClick={e => { setCaret(e.currentTarget.selectionStart ?? 0); setClosed(false); }}
            onKeyDown={e => {
              if (shownMenu && (e.key === 'ArrowDown' || e.key === 'ArrowUp')) {
                e.preventDefault();
                const step = e.key === 'ArrowDown' ? 1 : -1;
                const next = (lit + step + total) % total;
                setHighlight(next);
                menuRef.current?.children[next]?.scrollIntoView?.({ block: 'nearest' });
                return;
              }
              if (shownMenu && (e.key === 'Enter' || e.key === 'Tab') && wholeRow.length && lit === extras.length && chipBefore(dot!.index) === dotted) {
                setDot(null);
              } else if (shownMenu && (e.key === 'Enter' || e.key === 'Tab')) {
                e.preventDefault();
                e.stopPropagation();
                pickAt(lit);
                return;
              }
              if (shownMenu && e.key === 'Escape') {
                e.preventDefault();
                e.stopPropagation();
                setClosed(true);
                return;
              }
              const el = e.currentTarget;
              const hop = (to: number, at: 'start' | 'end') => {
                const next = inputs.current.get(to);
                if (!next) return;
                e.preventDefault();
                next.focus();
                const where = at === 'end' ? next.value.length : 0;
                next.setSelectionRange(where, where);
              };
              if (e.key === 'ArrowLeft' && el.selectionStart === 0 && el.selectionEnd === 0 && index > 1) { hop(index - 2, 'end'); return; }
              if (e.key === 'ArrowRight' && el.selectionStart === el.value.length && index < parts.length - 2) { hop(index + 2, 'start'); return; }
              if (e.key === 'Backspace' && e.currentTarget.selectionStart === 0
                && e.currentTarget.selectionEnd === 0 && index > 0) {
                e.preventDefault();
                dropChip(index - 1);
              }
            }}
          />
        ))}
        {suffix}
      </div>
      {signature ? <Signature at={signature} /> : null}
      {unknownLine ? <div className="chips__note" role="status">{unknownLine}</div> : null}
      {calculator && active !== null ? (
        <div className="chips__ops">
          {OPS.filter(op => !op.word).map(opButton)}
          <span className="chips__ops-split" aria-hidden />
          {OPS.filter(op => op.word).map(opButton)}
        </div>
      ) : null}
      {shownMenu ? (
        <div className="slot__menu" ref={menuRef} role="listbox">
          {extras.map((option, i) => (
            <button
              key={`extra-${i}`} type="button" role="option" aria-selected={i === lit}
              className={`slot__option${i === lit ? ' slot__option--lit' : ''}`}
              onMouseEnter={() => setHighlight(i)}
              onMouseDown={e => { e.preventDefault(); chooseExtra(option); }}
            >
              <span className="slot__group slot__group--record">{option.group}</span>
              {option.label}
            </button>
          ))}
          {matches.map((f, j) => (
            <button
              key={f.tag} type="button" role="option" aria-selected={extras.length + j === lit}
              className={`slot__option${extras.length + j === lit ? ' slot__option--lit' : ''}`}
              onMouseEnter={() => setHighlight(extras.length + j)}
              onMouseDown={e => { e.preventDefault(); chooseField(f.tag); }}
            >
              <span className="slot__group">{f.group}</span>
              {dotted && f.tag === dotted ? t('chips.whole', { label: f.label }) : dotted || through ? shortOf(f.label, dotted ?? through!.base, fields.find(one => one.tag === (dotted ?? through!.base))?.label) : f.label}
              {!dotted && !through && below(f.tag) ? <span className="slot__more" title={t('chips.dotHint')}>{t('chips.more', { n: below(f.tag) })}</span> : null}
            </button>
          ))}
          {words.map((word, k) => (
            <button
              key={`word-${word.word}`} type="button" role="option" aria-selected={extras.length + matches.length + k === lit}
              className={`slot__option${extras.length + matches.length + k === lit ? ' slot__option--lit' : ''}`}
              onMouseEnter={() => setHighlight(extras.length + matches.length + k)}
              onMouseDown={e => { e.preventDefault(); pickWord(word.word); }}
            >
              <span className="slot__group slot__group--record">{t('chips.formula')}</span>
              {word.word}
              <span className="slot__more" title={word.hint}>{word.hint}</span>
            </button>
          ))}
        </div>
      ) : null}
    </div>
  );
}
