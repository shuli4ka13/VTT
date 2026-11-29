import { useState } from 'react';
import type { ReactNode } from 'react';
import { VIEW_KINDS, VIEW_LABELS } from '@vtt/engine';
import type { ControlKind } from '@vtt/schema';
import { Button, Field, Input, NumInput, Select, TextArea } from '../../ui/primitives.tsx';
import { useT } from '../../i18n/author.ts';
import { POINT_FIELDS, fits, getAt, setAt } from './fields.ts';
import type { FieldDef } from './fields.ts';
import { dropEmpty } from './manifest.ts';
import type { Element, Manifest } from './manifest.ts';

interface Context { manifest: Manifest; point: string }

const textOf = (value: unknown): string => (typeof value === 'string' ? value : '');

function SaidFields({ label, value, onChange }: { label: string; value: unknown; onChange: (next: { ru: string; en: string } | undefined) => void }) {
  const t = useT('workshop');
  const now = (value && typeof value === 'object' ? value : {}) as { ru?: string; en?: string };
  const set = (lang: 'ru' | 'en', text: string) => {
    const next = { ru: now.ru ?? '', en: now.en ?? '', [lang]: text };
    onChange(next.ru || next.en ? next : undefined);
  };
  return (
    <div className="workshop__pair">
      <Field label={`${label} · ${t('lang.ru')}`}><Input value={now.ru ?? ''} onChange={text => set('ru', text)} /></Field>
      <Field label={`${label} · ${t('lang.en')}`}><Input value={now.en ?? ''} onChange={text => set('en', text)} /></Field>
    </div>
  );
}

function FilePick({ value, kind, ctx, onChange }: { value: string; kind: NonNullable<FieldDef['assets']>; ctx: Context; onChange: (next: string) => void }) {
  const t = useT('workshop');
  const options = (ctx.manifest.assets ?? []).filter(asset => fits(kind, asset.type)).map(asset => [asset.path, asset.path] as const);
  const known = options.some(([path]) => path === value);
  return (
    <Select value={value} onChange={onChange}
      options={[['', t('file.none')] as const, ...(value && !known ? [[value, value] as const] : []), ...options]} />
  );
}

function SettingPick({ value, ctx, onChange }: { value: string; ctx: Context; onChange: (next: string) => void }) {
  const t = useT('workshop');
  const options = (ctx.manifest.settings ?? []).map((setting, at) => [setting.key, settingName(setting.label?.ru || setting.label?.en, at, t('setting.untitled'))] as const);
  return <Select value={value} onChange={onChange} options={[['', t('setting.pick')] as const, ...options]} />;
}

export const settingName = (label: string | undefined, at: number, fallback: string): string => label || `${fallback} ${at + 1}`;

function JsonField({ value, onChange }: { value: unknown; onChange: (next: unknown) => void }) {
  const t = useT('workshop');
  const [draft, setDraft] = useState(value === undefined ? '' : JSON.stringify(value, null, 1));
  const [bad, setBad] = useState(false);
  return (
    <>
      <TextArea value={draft} rows={4} onChange={setDraft} invalid={bad}
        onBlur={() => {
          if (!draft.trim()) { setBad(false); onChange(undefined); return; }
          try { onChange(JSON.parse(draft)); setBad(false); } catch { setBad(true); }
        }} />
      {bad ? <span className="field__error">{t('json.bad')}</span> : null}
    </>
  );
}

function Control({ def, value, ctx, set }: { def: FieldDef; value: unknown; ctx: Context; set: (next: unknown) => void }) {
  const t = useT('workshop');
  switch (def.kind) {
    case 'text': return <Input value={textOf(value)} onChange={set} />;
    case 'color': return <Input value={textOf(value)} placeholder="#4ade80" onChange={text => set(text || undefined)} />;
    case 'int': return <NumInput int value={typeof value === 'number' ? value : 0} least={def.least ?? 0} onCommit={set} />;
    case 'choice': return <Select value={textOf(value)} onChange={set} options={(def.options ?? []).map(one => [one, t(`opt.${one}`)] as const)} />;
    case 'viewChoice':
      return <Select value={textOf(value)} onChange={set}
        options={[['', t('file.none')] as const, ...VIEW_KINDS.map(kind => [kind, VIEW_LABELS[kind as ControlKind]] as const)]} />;
    case 'file': return <FilePick value={textOf(value)} kind={def.assets ?? 'any'} ctx={ctx} onChange={next => set(next || undefined)} />;
    case 'files': {
      const list = Array.isArray(value) ? value as string[] : [];
      return (
        <div className="workshop__stack">
          {list.map((one, at) => (
            <div key={at} className="inline">
              <FilePick value={one} kind={def.assets ?? 'any'} ctx={ctx} onChange={next => set(list.map((was, i) => (i === at ? next : was)))} />
              <Button size="sm" variant="ghost" onClick={() => set(list.filter((_, i) => i !== at))}>{t('remove')}</Button>
            </div>
          ))}
          <div><Button size="sm" onClick={() => set([...list, ''])}>{t('addFile')}</Button></div>
        </div>
      );
    }
    case 'ints': {
      const list = Array.isArray(value) ? value as number[] : [];
      return <Input value={list.join(', ')} placeholder="0, 50, 100"
        onChange={text => set(text.split(/[\s,;]+/u).filter(Boolean).map(Number).filter(n => Number.isInteger(n) && n >= 0))} />;
    }
    case 'pairs': {
      const record = (value && typeof value === 'object' ? value : {}) as Record<string, string>;
      const rows = Object.entries(record);
      const write = (next: [string, string][]) => set(Object.fromEntries(next));
      return (
        <div className="workshop__stack">
          {rows.map(([name, file], at) => (
            <div key={at} className="inline">
              <Input value={name} onChange={text => write(rows.map((row, i) => (i === at ? [text, row[1]] : row)))} />
              <FilePick value={file} kind={def.assets ?? 'any'} ctx={ctx} onChange={next => write(rows.map((row, i) => (i === at ? [row[0], next] : row)))} />
              <Button size="sm" variant="ghost" onClick={() => write(rows.filter((_, i) => i !== at))}>{t('remove')}</Button>
            </div>
          ))}
          <div><Button size="sm" onClick={() => write([...rows, [`n${rows.length + 1}`, '']])}>{t('addIcon')}</Button></div>
        </div>
      );
    }
    case 'json': return <JsonField value={value} onChange={set} />;
    case 'said': return null;
    case 'valueOrSetting':
    case 'choiceOrSetting': {
      const bound = value && typeof value === 'object' && 'setting' in value;
      const mode = bound ? 'setting' : 'value';
      return (
        <div className="workshop__stack">
          <Select value={mode} onChange={next => set(next === 'setting' ? { setting: '' } : undefined)}
            options={[['value', t('bind.value')], ['setting', t('bind.setting')]] as const} />
          {bound
            ? <SettingPick value={textOf((value as { setting: unknown }).setting)} ctx={ctx} onChange={next => set({ setting: next })} />
            : def.kind === 'choiceOrSetting'
              ? <Select value={textOf(value)} onChange={next => set(next || undefined)}
                options={[['', t('file.none')] as const, ...(def.options ?? []).map(one => [one, t(`opt.${one}`)] as const)]} />
              : <Input value={textOf(value)} onChange={text => set(text || undefined)} />}
        </div>
      );
    }
  }
}

export function ElementForm({ point, element, manifest, onChange }: {
  point: string; element: Element; manifest: Manifest; onChange: (next: Element) => void;
}) {
  const t = useT('workshop');
  const ctx: Context = { manifest, point };
  const defs = POINT_FIELDS[point] ?? [];
  const write = (def: FieldDef, value: unknown) => onChange(dropEmpty(setAt(element, def.path, value)) as Element);
  const draw = (def: FieldDef): ReactNode => {
    const value = getAt(element, def.path);
    if (def.kind === 'said') {
      return <SaidFields key={def.name} label={t(`field.${def.name}`)} value={value} onChange={next => write(def, next)} />;
    }
    return (
      <Field key={def.name} label={t(`field.${def.name}`)} needed={def.needed && (value === undefined || value === null || value === '')}>
        <Control def={def} value={value} ctx={ctx} set={next => write(def, next)} />
      </Field>
    );
  };
  const main = defs.filter(def => !def.more);
  const more = defs.filter(def => def.more);
  return (
    <div className="workshop__element">
      {main.map(draw)}
      {more.length ? (
        <details className="fold">
          <summary className="fold__head"><span className="fold__title">{t('more')}</span></summary>
          <div className="fold__body">{more.map(draw)}</div>
        </details>
      ) : null}
    </div>
  );
}
