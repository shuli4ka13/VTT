import { kindsFor, kindWord, asDice, toDice, ASKABLE, fieldOf } from '@vtt/engine';
import { literalSaid, defaultSaid } from '../../../ui/formula-labels.ts';
import { freeId } from '../../../store/world.ts';
import { BoundField } from '../bound-field.tsx';
import { Field, Input, Select } from '../../../ui/primitives.tsx';
import type { Effect, Param, System, ValueKind } from '@vtt/schema';
import { shownDice } from '../../../ui/formula-lang.ts';
import { dataT, t, useT } from '../../../i18n/author.ts';
import { KEYS } from '../factory.ts';

export const SHEETS = 'sheet+many';
export const paramKinds = () => [...kindsFor('param'), [SHEETS, t('params:kind.sheets')] as const];

export type Mode = 'must' | 'empty' | 'value' | 'actor' | 'gm';

export const modeOf = (param: { ask?: { by?: string }; default?: unknown; optional?: boolean }): Mode =>
  param.ask ? (param.ask.by === 'gm' ? 'gm' : 'actor') : param.default !== undefined ? 'value' : param.optional ? 'empty' : 'must';

export const modesFor = (kind: string, askable: boolean): (readonly [Mode, string])[] => [
  ['must', t('params:mode.must')],
  ['empty', t('params:mode.empty')],
  ...(kind === 'sheet' || kind === 'field' ? [] : [['value', t('params:mode.value')] as const]),
  ...(askable ? [['actor', t('params:mode.actor')] as const, ['gm', t('params:mode.gm')] as const] : []),
];

export type Loose = Param & { role?: string; optional?: boolean };

export const isAskable = (kind: string): boolean => (ASKABLE as readonly string[]).includes(kind);

export const kindWords = (param: Loose, system: System): string => {
  const kind = String(param.kind ?? 'number');
  if (kind === 'sheet') return param.many ? t('params:kind.eachNamed', { name: param.item?.label ?? param.item?.key ?? t('params:each.name') }) : t('params:kind.sheet');
  if (kind === 'choice') {
    const table = param.from ? system.tables?.[param.from] : undefined;
    if (table || param.from) return t(param.many ? 'params:kind.rowsNamed' : 'params:kind.rowNamed', { name: table?.label || param.from });
    return t(param.many ? 'params:kind.rows' : 'params:kind.row');
  }
  return kindWord(kind);
};

export const defaultWords = (param: Loose, system: System): string => {
  const value = param.default;
  if (value === undefined || value === '') return '—';
  if (typeof value === 'string' && String(param.kind) === 'effect') return system.effects?.[value]?.label || value || t('params:nothing');
  if (typeof value === 'string' && typeof param.from !== 'string' && system.effects?.[value] === undefined && !literalSaid(system, value)) return shownDice(value);
  return defaultSaid(system, param, value);
};

const capital = (text: string): string => text.charAt(0).toUpperCase() + text.slice(1);

export const summaryOf = (param: Loose, system: System, effect: Effect): string => {
  const mode = modeOf(param);
  const tail = mode === 'value' ? t('params:pop.sum.value', { value: defaultWords(param, system) }) : t(`params:pop.sum.${mode}`);
  return `${capital(kindShort(param, system, effect))}. ${tail}`;
};

export const missingWord = (param: Loose, system: System): string => {
  const mode = modeOf(param);
  if (String(param.kind) === 'sheet' && mode === 'must') {
    if (param.role === 'actor') return t('params:table.self');
    if (param.role === 'target' || param.many) return t('params:table.pressed');
  }
  if (mode === 'value') return t('params:table.value', { value: defaultWords(param, system) });
  return t(`params:mode.${mode}`);
};

export const missingTone = (param: Loose): 'ok' | 'warn' | 'plain' => {
  const mode = modeOf(param);
  if (String(param.kind) === 'sheet' && modeOf(param) === 'must' && (param.role === 'actor' || param.role === 'target' || param.many)) return 'ok';
  return mode === 'actor' || mode === 'gm' ? 'warn' : 'plain';
};

const boundWord = (system: System, effect: Effect, bound: unknown): string => {
  if (bound === undefined || bound === null) return '';
  if (typeof bound === 'number') return String(bound);
  const expr = String((bound as { expr?: unknown }).expr ?? '').trim();
  const bare = /^@([\p{L}\p{N}_]+)$/u.exec(expr)?.[1];
  if (!bare) return '…';
  const own = (effect.params ?? []).find(one => one.key === bare);
  return own?.label ?? fieldOf(system as never, bare)?.label ?? '…';
};

export const boundsWords = (param: Loose, system: System, effect: Effect): string => {
  const low = boundWord(system, effect, param.min);
  const high = boundWord(system, effect, param.max);
  if (!low && !high) return '';
  if (low && high) return `${low}–${high}`;
  return low ? t('params:table.from', { n: low }) : t('params:table.to', { n: high });
};

export const kindShort = (param: Loose, system: System, effect: Effect): string => {
  const base = kindWords(param, system);
  const bounds = String(param.kind ?? 'number') === 'number' ? boundsWords(param, system, effect) : '';
  return bounds ? `${base} ${bounds}` : base;
};

export const applyKind = (target: Loose, next: string, keys: string[], system: System): void => {
  const td = dataT(system);
  target.kind = (next === SHEETS ? 'sheet' : next) as ValueKind;
  if (next === SHEETS) { target.many = true; target.item ??= { key: freeId(keys, KEYS.each), label: td('params:each.name') }; } else { delete target.many; delete target.item; }
  if (next !== 'number') { if (target.role === 'amount') delete target.role; delete (target as { stages?: unknown }).stages; }
  if (next !== 'sheet' && (target.role === 'target' || target.role === 'actor')) delete target.role;
  if (next !== 'choice' && next !== 'record' && next !== 'sheet' && next !== SHEETS) delete target.from;
  if (!isAskable(next)) delete target.ask;
  if (next !== 'number' && next !== 'choice' && next !== 'boolean') delete target.measure;
  if (next !== SHEETS) { delete target.count; delete target.repeat; }
};

export const applyMode = (target: Loose, next: Mode, kind: string): void => {
  delete target.ask; delete target.default; delete target.optional; delete target.measure;
  if (next === 'empty') target.optional = true;
  if (next === 'value') target.default = (kind === 'number' ? 0 : kind === 'boolean' ? false : '') as never;
  if (next === 'actor' || next === 'gm') target.ask = { by: next };
};

export function KindSelect({ param, keys, system, change, onKind }: {
  param: Loose; keys: string[]; system: System; change: (fn: (target: Loose) => void) => void; onKind?: () => void;
}) {
  const kind = String(param.kind ?? 'number');
  return (
    <Select
      value={kind === 'sheet' && param.many ? SHEETS : kind}
      options={paramKinds()}
      onChange={next => { onKind?.(); change(target => applyKind(target, next, keys, system)); }}
    />
  );
}

export function KindField({ param, keys, system, change, onKind }: {
  param: Loose; keys: string[]; system: System; change: (fn: (target: Loose) => void) => void; onKind?: () => void;
}) {
  const t = useT('params');
  return (
    <Field label={t('field.kind')}>
      <KindSelect param={param} keys={keys} system={system} change={change} {...(onKind ? { onKind } : {})} />
    </Field>
  );
}

export function BoundsPair({ param, change }: { param: Loose; change: (fn: (target: Loose) => void) => void }) {
  const t = useT('params');
  return (
    <span className="param-form__pair">
      <BoundField value={param.min} placeholder={t('bounds.min')} onChange={next => change(target => { if (next === null) delete target.min; else target.min = next; })} />
      <BoundField value={param.max} placeholder={t('bounds.max')} onChange={next => change(target => { if (next === null) delete target.max; else target.max = next; })} />
    </span>
  );
}

export function BoundsField({ param, change }: { param: Loose; change: (fn: (target: Loose) => void) => void }) {
  const t = useT('params');
  return (
    <Field label={t('bounds.label')} tip={t('bounds.hint')}>
      <BoundsPair param={param} change={change} />
    </Field>
  );
}

export function MissingSelect({ param, system, change }: { param: Loose; system: System; change: (fn: (target: Loose) => void) => void }) {
  const t = useT('params');
  const kind = String(param.kind ?? 'number');
  const name = param.label ?? param.key;
  return (
    <span className="param-form__pair">
      <Select<string>
        label={t('missing.aria', { name })}
        value={modeOf(param)}
        options={modesFor(kind, isAskable(kind))}
        onChange={next => change(target => applyMode(target, next as Mode, kind))}
      />
      {modeOf(param) === 'value' ? (
        <DefaultCell param={param} system={system} onChange={next => change(target => { target.default = (next ?? '') as never; })} />
      ) : null}
    </span>
  );
}

export function Tick({ label, tip, aria, checked, onChange }: { label: string; tip: string; aria: string; checked: boolean; onChange: (on: boolean) => void }) {
  return (
    <label className="field param-tick" title={tip}>
      <input type="checkbox" aria-label={aria} checked={checked} onChange={e => onChange(e.target.checked)} />
      <span className="field__label">{label}</span>
    </label>
  );
}

export function DefaultCell({ param, system, onChange }: { param: Loose; system: System; onChange: (next: string | number | boolean | undefined) => void }) {
  const t = useT('params');
  const kind = String(param.kind ?? 'number');
  const value = param.default;
  if (kind === 'sheet' || kind === 'field') return <span className="faint">—</span>;
  if (kind === 'effect') {
    return (
      <Select<string> label={t('missing.aria', { name: param.label ?? param.key })} value={typeof value === 'string' ? value : ''}
        options={[['', t('nothing')], ...Object.entries(system.effects).map(([id, effect]) => [id, effect.label || id] as const)]}
        onChange={next => onChange(next || undefined)} />
    );
  }
  if (kind === 'boolean') {
    return (
      <Select<string> label={t('missing.aria', { name: param.label ?? param.key })} value={value === true ? 'yes' : value === false ? 'no' : ''}
        options={[['', '—'], ['yes', t('common:yes')], ['no', t('common:no')]]}
        onChange={next => onChange(next === 'yes' ? true : next === 'no' ? false : undefined)} />
    );
  }
  return (
    <Input value={value === undefined ? '' : kind === 'dice' ? asDice(String(value)) : String(value)} placeholder="—"
      onChange={text => {
        const trimmed = text.trim();
        if (!trimmed) { onChange(undefined); return; }
        const number = Number(trimmed.replace(',', '.'));
        onChange(kind === 'number' && Number.isFinite(number) ? number : kind === 'dice' ? toDice(trimmed) : trimmed);
      }} />
  );
}
