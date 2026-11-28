import { useEffect, useState } from 'react';
import { Input, Button } from '../../ui/primitives.tsx';
import { FormulaField } from '../../ui/formula-field.tsx';
import type { System } from '@vtt/schema';
import { useT } from '../../i18n/author.ts';

export type Bound = number | { expr: string };

export const boundText = (bound: unknown): string =>
  (bound === undefined || bound === null ? '' : typeof bound === 'number' ? String(bound) : String((bound as { expr?: unknown }).expr ?? ''));

export const boundOf = (text: string): Bound | null =>
  (!text.trim() ? null : /^-?\d+(\.\d+)?$/.test(text.trim()) ? Number(text.trim()) : { expr: text.trim() });

export function BoundField({ value, onChange, placeholder }: {
  value: unknown;
  onChange: (next: Bound | null) => void;
  placeholder?: string;
}) {
  const t = useT('fields');
  return <Input mono value={boundText(value)} placeholder={placeholder ?? t('bound.placeholder')} onChange={text => onChange(boundOf(text))} />;
}

const isNumberText = (text: string): boolean => /^-?\d+(\.\d+)?$/.test(text.trim());

function NumberBound({ value, onChange, placeholder }: { value: string; onChange: (next: Bound | null) => void; placeholder: string }) {
  const [draft, setDraft] = useState(value);
  useEffect(() => { setDraft(value); }, [value]);
  return (
    <Input type="number" mono value={draft} placeholder={placeholder} onChange={text => {
      setDraft(text);
      if (!text.trim() || isNumberText(text)) onChange(boundOf(text));
    }} />
  );
}

export function BoundFormula({ value, onChange, system, where, table, names, placeholder, only }: {
  only?: 'formula';
  value: unknown;
  onChange: (next: Bound | null) => void;
  system: System;
  where: string;
  table?: string;
  names?: Map<string, string>;
  placeholder?: string;
}) {
  const t = useT('fields');
  const text = boundText(value);
  const [formula, setFormula] = useState(typeof value === 'object' && value !== null);
  const plain = !text.trim() || isNumberText(text);
  const hint = placeholder ?? t('bound.placeholder');
  if (only === 'formula') {
    return (
      <FormulaField
        value={text}
        system={system}
        where={where}
        placeholder={hint}
        {...(table ? { table } : {})}
        {...(names ? { extraNames: names } : {})}
        onCommit={next => onChange(boundOf(next))}
      />
    );
  }
  return (
    <div className="inline inline--tight bound">
      {formula ? (
        <FormulaField
          value={text}
          system={system}
          where={where}
          placeholder={hint}
          {...(table ? { table } : {})}
          {...(names ? { extraNames: names } : {})}
          onCommit={next => onChange(boundOf(next))}
        />
      ) : <NumberBound value={text} placeholder={hint} onChange={onChange} />}
      <Button size="sm" variant="ghost" disabled={formula && !plain} title={formula && !plain ? t('bound.numberTip') : undefined}
        onClick={() => setFormula(!formula)}>{formula ? t('bound.asNumber') : t('bound.asFormula')}</Button>
    </div>
  );
}
