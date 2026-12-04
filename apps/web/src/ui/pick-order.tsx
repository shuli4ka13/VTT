import { useState, type ReactNode } from 'react';
import { useDragList } from './drag-list.ts';
import { Input, Select, Button } from './primitives.tsx';
import { useT } from '../i18n/index.ts';
import './pick-order.css';

export function moveKey(list: readonly string[], key: string, target: string, after: boolean): string[] {
  const next = list.filter(one => one !== key);
  const at = next.indexOf(target);
  if (at < 0) return [...list];
  next.splice(at + (after ? 1 : 0), 0, key);
  return next;
}

export const SEARCH_FROM = 10;

export function PickOrder({ keys, chosen, labelOf, onChange, extra, note, groups }: {
  keys: readonly string[];
  chosen: readonly string[];
  labelOf: (key: string) => string;
  onChange: (next: string[]) => void;
  extra?: (key: string, shown: readonly string[]) => ReactNode;
  note?: (key: string) => string | undefined;
  groups?: readonly { title: string; keys: readonly string[] }[];
}) {
  const t = useT('ui');
  const [query, setQuery] = useState('');
  const shown = chosen.filter(key => keys.includes(key));
  const rest = keys.filter(key => !shown.includes(key));
  const drag = useDragList((key, to, after) => onChange(moveKey(shown, key, to, after)), 'x');
  const needle = query.trim().toLowerCase();
  const seen = (key: string) => !needle || labelOf(key).toLowerCase().includes(needle);
  const marked = (more: readonly string[]) => [...shown, ...more.filter(key => !shown.includes(key))];
  const pickable = (groups ?? []).filter(group => group.keys.some(key => rest.includes(key)));
  return (
    <div className="pick">
      <div className="pick__bar">
        {keys.length > SEARCH_FROM ? <Input value={query} onChange={setQuery} placeholder={t('pickOrder.search')} /> : null}
        <div className="pick__acts">
          <Button size="sm" variant="ghost" disabled={!rest.length} onClick={() => onChange(marked(rest))}>{t('pickOrder.all')}</Button>
          <Button size="sm" variant="ghost" disabled={!shown.length} onClick={() => onChange([])}>{t('pickOrder.none')}</Button>
          {pickable.length ? (
            <Select<string> label={t('pickOrder.groupAria')} value=""
              options={[['', t('pickOrder.group')], ...pickable.map((group, at) => [String(at), group.title] as const)]}
              onChange={next => { if (next) onChange(marked(pickable[Number(next)]!.keys)); }} />
          ) : null}
        </div>
      </div>
      <div className="pick__head">{t('pickOrder.shown')}{shown.length > 1 ? <span className="faint">{t('pickOrder.reorder')}</span> : null}</div>
      <div className="pick__list">
        {shown.length === 0 ? <span className="faint">{t('pickOrder.nothing')}</span> : null}
        {shown.filter(seen).map(key => (
          <div key={key} className="pick__line">
            <span className={`pick__item drag-item${drag.mark(key)}`} {...drag.props(key)}>
              <span className="drag-grip" aria-hidden>⋮⋮</span>
              <label className="pick__name" title={labelOf(key)}>
                <input type="checkbox" checked onChange={() => onChange(shown.filter(one => one !== key))} />
                <span>{labelOf(key)}</span>
              </label>
            </span>
            {extra ? extra(key, shown) : null}
          </div>
        ))}
      </div>
      {rest.length ? (
        <>
          <div className="pick__head">{t('pickOrder.hidden')}</div>
          <div className="pick__list">
            {rest.filter(seen).map(key => (
              <div key={key} className="pick__line">
                <label className="pick__name" title={labelOf(key)}>
                  <input type="checkbox" checked={false} onChange={() => onChange([...shown, key])} />
                  <span>{labelOf(key)}</span>
                </label>
                {note?.(key) ? <span className="pick__note faint" title={note(key)}>{note(key)}</span> : null}
              </div>
            ))}
          </div>
        </>
      ) : null}
    </div>
  );
}
