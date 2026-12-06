import { useMemo, useState } from 'react';
import type { ReactNode } from 'react';
import { Button, Field, Input, Select, Verdict } from '../../ui/primitives.tsx';
import { asksOf, askKindOf, checkInputs, choicesOf, isPerTarget, normalizeInputs, YES_NO, newPass, distanceOf, distanceWords, measuredValue } from '@vtt/engine';
import type { AskedParam, Inputs } from '@vtt/engine';
import type { System, Compendium, Sheet, Places } from '@vtt/schema';
import type { aimOf, Forecast } from '@vtt/engine';
import { useT } from '../../i18n/play.ts';

export interface ActionRequest {
  actionId: string;
  inputs?: Inputs;
  waive?: boolean;
}

type Answer = string | Record<string, string>;

export function ActionForm({ system, compendium, actor, targets = [], actionId, label, disabled, blocked, strict, soft, note, canWaive, manual, refuse, onAct, expect, places, aim, forecast, picked = 0, open: openProp, onOpen, wrap, quiet, heading }: {
  system: System;
  compendium: Compendium;
  actor?: Sheet;
  targets?: readonly { id: string; name: string }[];
  actionId: string;
  label: string;
  disabled?: boolean;
  blocked?: string | null;
  strict?: boolean;
  soft?: string | null;
  note?: string | null;
  canWaive?: boolean;
  manual?: boolean;
  refuse?: (request: ActionRequest) => string | null;
  onAct: (request: ActionRequest) => void;
  expect?: (request: ActionRequest) => string | null;
  places?: Places;
  aim?: (request: ActionRequest) => ReturnType<typeof aimOf>;
  forecast?: (request: ActionRequest) => Forecast | null;
  picked?: number;
  open?: boolean;
  onOpen?: (open: boolean) => void;
  wrap?: (body: ReactNode, close: () => void) => ReactNode;
  quiet?: boolean;
  heading?: string;
}) {
  const t = useT('play');
  const asked = useMemo<AskedParam[]>(() => {
    if (manual) return [];
    try { return asksOf(actionId, { system, compendium }); } catch { return []; }
  }, [system, compendium, actionId, manual]);

  const [answers, setAnswers] = useState<Record<string, Answer>>({});
  const ids = targets.map(target => target.id);

  const measured = useMemo(() => {
    const out: Record<string, { value: Answer; words: Record<string, string> }> = {};
    if (!actor || !system.grid) return out;
    for (const param of asked) {
      if (!param.measure) continue;
      const each: Record<string, string> = {};
      const words: Record<string, string> = {};
      for (const target of targets) {
        const distance = distanceOf(system, places, actor.id, target.id);
        if (distance === null) continue;
        const value = measuredValue(system, param, distance);
        if (value === null) continue;
        each[target.id] = String(value);
        words[target.id] = distanceWords(system, distance);
      }
      const first = targets[0] ? each[targets[0].id] : undefined;
      if (isPerTarget(param)) { if (Object.keys(each).length) out[param.key] = { value: each, words }; }
      else if (param.kind === 'boolean') {
        if (!targets.length || targets.some(target => each[target.id] === undefined)) continue;
        const near = targets.every(target => each[target.id] === YES_NO[0]);
        out[param.key] = { value: near ? YES_NO[0] : YES_NO[1], words: targets.length === 1 ? { '': words[targets[0]!.id]! } : {} };
      }
      else if (first !== undefined && targets[0]) out[param.key] = { value: first, words: { '': words[targets[0].id]! } };
    }
    return out;
  }, [asked, system, places, actor, targets]);

  const answerOf = (param: AskedParam): Answer | undefined => {
    const own = answers[param.key];
    const auto = measured[param.key]?.value;
    if (isPerTarget(param)) return { ...((auto as Record<string, string> | undefined) ?? {}), ...((own as Record<string, string> | undefined) ?? {}) };
    return own ?? auto;
  };

  const collect = (): Inputs => {
    const given: Inputs = {};
    for (const param of asked) {
      const value = answerOf(param);
      if (isPerTarget(param)) {
        const each = Object.fromEntries(ids.map(id => [id, (value as Record<string, string> | undefined)?.[id] ?? '']).filter(([, one]) => one !== ''));
        given[param.key] = each;
      } else if (typeof value === 'string' && value !== '') given[param.key] = value;
    }
    return given;
  };
  const problemOf = (given: Inputs): string | null => {
    try {
      return checkInputs(asked, given, system, actor ? newPass(system, actor, { compendium }) : undefined, ids);
    } catch (err) {
      return (err as Error).message;
    }
  };
  const [trouble, setTrouble] = useState<string | null>(null);
  const [innerOpen, setInnerOpen] = useState(false);
  const open = openProp ?? innerOpen;
  const setOpen = (next: boolean) => { setInnerOpen(next); onOpen?.(next); };
  const [tip, setTip] = useState<string | null>(null);

  const send = (waive = false) => {
    const given = collect();
    const problem = problemOf(given);
    if (problem) { setTrouble(problem); return; }
    setTip(null);
    setTrouble(null);
    onAct({ actionId, ...(asked.length ? { inputs: normalizeInputs(asked, given) } : {}), ...(waive ? { waive: true } : {}) });
    setAnswers({});
    setOpen(false);
  };

  const guess = () => {
    if (!expect) return;
    const given = collect();
    if (problemOf(given)) { setTip(null); return; }
    const text = expect({ actionId, ...(asked.length ? { inputs: normalizeInputs(asked, given) } : {}) });
    setTip(text ? t('form.expect', { text }) : null);
  };

  const max = (() => {
    if (!aim) return null;
    try { return aim({ actionId, ...(asked.length ? { inputs: normalizeInputs(asked, collect()) } : {}) }).count; } catch { return null; }
  })();
  const over = max !== null && picked > max;
  const count = max === null || (quiet && !over) ? null : (
    <span className={over ? 'aim-count aim-count--over' : 'aim-count faint'}>
      {t('form.aimCount', { n: picked, max })}
    </span>
  );

  const ahead = (() => {
    if (!forecast) return null;
    const given = collect();
    if (problemOf(given)) return null;
    const found = forecast({ actionId, ...(asked.length ? { inputs: normalizeInputs(asked, given) } : {}) });
    return found ? t('form.forecast', { text: forecastText(found, what => t('form.versus', { what })) }) : null;
  })();

  const pending = blocked ?? soft ?? null;
  const waiver = (why: string | null) => (canWaive && why
    ? <Button size="sm" variant="ghost" disabled={disabled} onClick={() => send(true)}>{t('form.waive')}</Button>
    : null);

  if (!asked.length) {
    return <>
      <Button variant={soft ? 'ghost' : 'primary'} disabled={disabled || Boolean(blocked) || over} onClick={() => send()} onMouseEnter={guess} title={pending ?? tip ?? ahead ?? undefined}>{label}</Button>
      {waiver(pending)}
      {count}
    </>;
  }

  if (!open) {
    return (
      <>
        <Button
          variant={soft ? 'ghost' : 'primary'} disabled={disabled || Boolean(blocked) || over}
          title={blocked ?? soft ?? t('form.willAsk', { list: asked.map(p => p.label ?? p.key).join(', ') })}
          onClick={() => setOpen(true)}
        >
          {label}…
        </Button>
        {count}
      </>
    );
  }

  const given = collect();
  const asking = refuse && !problemOf(given) ? refuse({ actionId, inputs: normalizeInputs(asked, given) }) : null;
  const unpaid = asking ?? pending;
  const hard = Boolean(blocked) || (Boolean(asking) && Boolean(strict));

  const body = (
    <div className="stack stack--tight action-form">
      <div className="inline inline--tight">
        <span className="field__label spacer">{t('form.beforeRoll', { label: heading ?? label })}</span>
        <Button size="sm" variant="ghost" onClick={() => setOpen(false)}>{t('common:collapse')}</Button>
      </div>
      {asked.map(param => {
        const base = param.label ?? param.key;
        const title = param.ask.by === 'gm' ? t('form.titleGm', { label: base }) : base;
        const hintFor = (key: string): string | undefined => {
          const words = measured[param.key]?.words[key];
          return [param.ask.hint, words ? t('form.byField', { words }) : ''].filter(Boolean).join(' · ') || undefined;
        };
        if (!isPerTarget(param)) {
          return (
            <Field key={param.key} label={title} hint={hintFor('')}>
              <AskInput system={system} param={param} value={(answerOf(param) as string | undefined) ?? ''}
                onChange={next => setAnswers(all => ({ ...all, [param.key]: next }))} />
            </Field>
          );
        }
        if (!targets.length) {
          return <Field key={param.key} label={title} hint={t('form.perTargetFirst')}>{null}</Field>;
        }
        const each = (answerOf(param) as Record<string, string> | undefined) ?? {};
        return targets.map(target => (
          <Field key={`${param.key}|${target.id}`} label={`${title} · ${target.name}`} hint={hintFor(target.id)}>
            <AskInput system={system} param={param} value={each[target.id] ?? ''}
              onChange={next => setAnswers(all => ({ ...all, [param.key]: { ...((all[param.key] as Record<string, string> | undefined) ?? {}), [target.id]: next } }))} />
          </Field>
        ));
      })}
      {trouble ? <Verdict tone="bad">{trouble}</Verdict> : null}
      {unpaid ? <Verdict tone="bad">{unpaid}</Verdict> : null}
      {unpaid && note ? <span className="faint">{note}</span> : null}
      {count}
      <div className="inline inline--tight">
        {ahead ? <span className="action-forecast">{ahead}</span> : null}
        <Button variant={unpaid && !hard ? 'ghost' : 'primary'} disabled={disabled || hard || over} onClick={() => send()} onMouseEnter={guess} title={unpaid ?? tip ?? undefined}>{label}</Button>
        {waiver(unpaid)}
      </div>
    </div>
  );
  return wrap ? <>{wrap(body, () => setOpen(false))}</> : body;
}

export function forecastText(found: Forecast, versus: (what: string) => string): string {
  const signed = (value: number): string => (value < 0 ? `− ${-value}` : `+ ${value}`);
  const terms = [
    found.bonus ? (found.bonus.label ? `+ ${found.bonus.label} ${found.bonus.value}` : signed(found.bonus.value)) : '',
    ...found.adds.map(one => (one.dice ? `+ ${one.label} ${one.dice}` : (one.value ?? 0) < 0 ? `− ${one.label} ${-(one.value ?? 0)}` : `+ ${one.label} ${one.value ?? 0}`)),
  ].filter(Boolean);
  const dice = [found.dice, ...terms].filter(Boolean).join(' ').replace(/^\+ /u, '');
  const edits = found.edits.length ? ` (${found.edits.join(', ')})` : '';
  const what = found.versus ? [found.versus.label, found.versus.value].filter(part => part !== undefined && part !== '').join(' ') : '';
  return `${dice}${edits}${what ? ` ${versus(what)}` : ''}`;
}

function AskInput({ system, param, value, onChange }: {
  system: System; param: AskedParam; value: string; onChange: (next: string) => void;
}) {
  const t = useT('play');
  const kind = askKindOf(param);
  const said = kind === 'boolean'
    ? new Map<string, string>([[YES_NO[0], t('common:yes')], [YES_NO[1], t('common:no')]])
    : new Map((system.tables?.[String(param.from ?? '')]?.rows ?? []).map(row => [String(row.value), row.label || String(row.value)] as const));
  return kind === 'choice' || kind === 'boolean'
    ? (
      <Select
        value={value}
        options={[['', t('form.pickOption')],
          ...(kind === 'boolean' ? [...YES_NO] : choicesOf(system, param)).map((option: string) => [option, said.get(option) ?? option] as const)] as never}
        onChange={onChange}
      />
    )
    : <Input type={kind === 'number' ? 'number' : 'text'} value={value} onChange={onChange} />;
}
