import { useState } from 'react';
import { asDice, toDice, fieldOf } from '@vtt/engine';
import type { TrialInput } from '@vtt/engine';
import type { Effect, System } from '@vtt/schema';
import { Input, Select } from '../../../ui/primitives.tsx';
import { useTrialStore } from '../../../engine/trial.ts';
import { useT } from '../../../i18n/author.ts';

export const valueText = (input: Pick<TrialInput, 'kind' | 'options'> | undefined, value: unknown): string => {
  if (value === undefined || value === null) return '—';
  const option = input?.options?.find(one => one.value === value);
  if (option) return option.label;
  if (input?.kind === 'dice') return asDice(String(value));
  return String(value);
};

export const boundWords = (system: System, bound: TrialInput['low'], effect?: Effect): string => {
  if (bound === undefined) return '';
  if (typeof bound === 'number') return String(bound);
  return effect?.params?.find(one => one.key === bound.tag)?.label ?? fieldOf(system as never, bound.tag)?.label ?? '…';
};

const parsed = (kind: string, text: string): unknown => {
  const trimmed = text.trim();
  if (kind === 'number') {
    const number = Number(trimmed.replace(',', '.'));
    return trimmed && Number.isFinite(number) ? number : undefined;
  }
  if (kind === 'dice') return trimmed ? toDice(trimmed) : undefined;
  return trimmed ? trimmed : undefined;
};

export function LockIcon({ closed }: { closed: boolean }) {
  return closed ? (
    <svg width="14" height="14" viewBox="0 0 14 14" aria-hidden>
      <rect x="2.5" y="6" width="9" height="6.5" rx="1.5" fill="currentColor" />
      <path d="M4.5 6V4.5a2.5 2.5 0 0 1 5 0V6" fill="none" stroke="currentColor" strokeWidth="1.6" />
    </svg>
  ) : (
    <svg width="14" height="14" viewBox="0 0 14 14" aria-hidden>
      <rect x="2.5" y="6" width="9" height="6.5" rx="1.5" fill="none" stroke="currentColor" strokeWidth="1.4" />
      <path d="M4.5 6V4.5a2.5 2.5 0 0 1 4.6-1.3" fill="none" stroke="currentColor" strokeWidth="1.4" />
    </svg>
  );
}

export function useKeep(effectId: string, key: string) {
  const keep = useTrialStore(store => store.keep);
  const free = useTrialStore(store => store.free);
  return { keep: (value: unknown) => keep(effectId, key, value), free: () => free(effectId, key) };
}

export function TrialValue({ effectId, k, name, kind, options, value, text, kept, editing, onEditing }: {
  effectId: string;
  k: string;
  name: string;
  kind: string;
  options?: TrialInput['options'];
  value: unknown;
  text: string;
  kept: boolean;
  editing?: boolean;
  onEditing?: (on: boolean) => void;
}) {
  const t = useT('effects');
  const [own, setOwn] = useState(false);
  const open = editing ?? own;
  const setOpen = (on: boolean) => { if (onEditing) onEditing(on); else setOwn(on); };
  const { keep } = useKeep(effectId, k);
  const [draft, setDraft] = useState('');
  const commit = () => {
    const next = parsed(kind, draft);
    setOpen(false);
    if (next !== undefined && next !== value) keep(next);
  };
  if (open && options?.length) {
    const index = options.findIndex(one => one.value === value);
    return (
      <span
        className="trial-value trial-value--edit"
        onClick={event => event.stopPropagation()}
        onBlur={event => { if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setOpen(false); }}
      >
        <Select<string>
          label={t('trial.edit', { name })}
          value={String(Math.max(0, index))}
          options={options.map((one, at) => [String(at), one.label] as const)}
          onChange={next => { setOpen(false); const chosen = options[Number(next)]; if (chosen) keep(chosen.value); }}
        />
      </span>
    );
  }
  if (open) {
    return (
      <span className="trial-value trial-value--edit" onClick={event => event.stopPropagation()}>
        <Input
          autoFocus
          mono={kind === 'number'}
          value={draft}
          placeholder={text}
          onChange={setDraft}
          onBlur={commit}
          onKeyDown={event => {
            if (event.key === 'Enter') commit();
            if (event.key === 'Escape') setOpen(false);
          }}
        />
      </span>
    );
  }
  return (
    <button
      type="button"
      className={`trial-value${kept ? ' trial-value--kept' : ''}`}
      title={t('trial.edit', { name })}
      onClick={event => {
        event.stopPropagation();
        setDraft(text === '—' ? '' : kind === 'dice' ? text : String(value ?? ''));
        setOpen(true);
      }}
    >
      {text}
    </button>
  );
}

export function TrialLock({ effectId, k, name, value, kept }: { effectId: string; k: string; name: string; value: unknown; kept: boolean }) {
  const t = useT('effects');
  const { keep, free } = useKeep(effectId, k);
  return (
    <button
      type="button"
      className={`trial-lock${kept ? ' trial-lock--on' : ''}`}
      aria-pressed={kept}
      aria-label={kept ? t('trial.unlock', { name }) : t('trial.lock', { name })}
      title={kept ? t('trial.unlock', { name }) : t('trial.lock', { name })}
      onClick={event => { event.stopPropagation(); if (kept) free(); else keep(value); }}
    >
      <LockIcon closed={kept} />
    </button>
  );
}

export function TrialChip({ effectId, k, name, kind, options, value, text, kept, labeled }: {
  effectId: string;
  k: string;
  name: string;
  kind: string;
  options?: TrialInput['options'];
  value: unknown;
  text: string;
  kept: boolean;
  labeled?: string;
}) {
  return (
    <span className={`trial-chip${kept ? ' trial-chip--kept' : ''}`} onClick={event => event.stopPropagation()}>
      {labeled ? <span className="trial-chip__label">{labeled}</span> : null}
      <TrialValue effectId={effectId} k={k} name={name} kind={kind} {...(options ? { options } : {})} value={value} text={text} kept={kept} />
      <TrialLock effectId={effectId} k={k} name={name} value={value} kept={kept} />
    </span>
  );
}
