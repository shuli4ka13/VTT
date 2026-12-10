import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Combo } from './combo.tsx';
import { createPortal } from 'react-dom';
import type { ReactNode, ChangeEvent, FocusEvent, KeyboardEvent } from 'react';
import { useFocusNew } from './focus-new.ts';
import { useT } from '../i18n/index.ts';
import { useFrozen } from './frozen.ts';

export function Card({ children, tone, className = '', label }: {
  children: ReactNode;
  tone?: 'bad' | 'flat' | 'check' | 'change' | 'number' | 'table';
  className?: string;
  label?: string;
}) {
  return <div className={`card ${tone ? `card--${tone}` : ''} ${className}`} {...(label ? { role: 'group', 'aria-label': label } : {})}>{children}</div>;
}

export function CardHead({ title, sub, badge, actions }: {
  title: ReactNode;
  sub?: ReactNode;
  badge?: ReactNode;
  actions?: ReactNode;
}) {
  return (
    <div className="card__headline">
      <div className="card__head">
        <div className="card__lead">
          <h3 className="card__title">{title}{badge}</h3>
          {sub ? <p className="card__sub card__sub--inline">{sub}</p> : null}
        </div>
        {actions ? <div className="inline inline--tight">{actions}</div> : null}
      </div>
    </div>
  );
}

export function Field({ label, hint, tip, error, needed, children }: {
  label: ReactNode;
  hint?: ReactNode;
  tip?: string;
  error?: ReactNode;
  needed?: boolean;
  children: ReactNode;
}) {
  const t = useT('ui');
  return (
    <label className={`field ${needed ? 'field--needed' : ''}`} {...(tip ? { title: tip } : {})}>
      <span className="field__label">{label}{needed ? <span aria-hidden>{t('field.needed')}</span> : null}</span>
      {children}
      {hint ? <span className="field__hint">{hint}</span> : null}
      {error ? <span className="field__error">{error}</span> : null}
    </label>
  );
}

export function Input({ value, onChange, placeholder, mono, invalid, type = 'text', onBlur, onFocus, onKeyDown, autoFocus }: {
  autoFocus?: boolean;
  onFocus?: (e: FocusEvent<HTMLInputElement>) => void;
  value: string | number;
  onChange: (value: string) => void;
  placeholder?: string;
  mono?: boolean;
  invalid?: boolean;
  type?: string;

  onBlur?: (e: FocusEvent<HTMLInputElement>) => void;
  onKeyDown?: (e: KeyboardEvent<HTMLInputElement>) => void;
}) {
  const ref = useRef<HTMLInputElement>(null);
  useFocusNew(ref);
  return (
    <input
      ref={ref}
      className={`input ${mono ? 'input--mono' : ''} ${invalid ? 'input--bad' : ''}`}
      type={type}
      value={value}
      placeholder={placeholder}
      onChange={(e: ChangeEvent<HTMLInputElement>) => onChange(e.target.value)}
      onBlur={onBlur}
      onFocus={onFocus}
      onKeyDown={onKeyDown}
      autoFocus={autoFocus}
    />
  );
}

export function TextArea({ value, onChange, placeholder, invalid, rows = 2, max, onBlur }: {
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  invalid?: boolean;
  rows?: number;
  max?: number;
  onBlur?: (e: FocusEvent<HTMLTextAreaElement>) => void;
}) {
  const ref = useRef<HTMLTextAreaElement>(null);
  useLayoutEffect(() => {
    const node = ref.current;
    if (!node) return;
    node.style.height = 'auto';
    if (node.scrollHeight) node.style.height = `${node.scrollHeight}px`;
  }, [value]);
  return (
    <textarea
      ref={ref}
      className={`input textarea textarea--auto ${invalid ? 'input--bad' : ''}`}
      rows={rows}
      value={value}
      placeholder={placeholder}
      {...(max ? { maxLength: max } : {})}
      onChange={(e: ChangeEvent<HTMLTextAreaElement>) => onChange(e.target.value)}
      onBlur={onBlur}
    />
  );
}

export function LabelInput({ value, onCommit, placeholder }: {
  value: string;
  onCommit: (next: string) => void;
  placeholder?: string;
}) {
  const [draft, setDraft] = useState<string | null>(null);
  return (
    <Input
      value={draft ?? value}
      placeholder={placeholder}
      onChange={setDraft}
      onFocus={e => e.currentTarget.select()}
      onBlur={() => {
        if (draft !== null && draft !== value) onCommit(draft);
        setDraft(null);
      }}
      onKeyDown={e => { if (e.key === 'Enter') (e.target as HTMLInputElement).blur(); }}
    />
  );
}

export function Tip({ text, children }: { text: string; children?: ReactNode }) {
  return (
    <span className="tip" title={text} aria-label={text}>
      {children}
      <span className="tip__mark" aria-hidden>ⓘ</span>
    </span>
  );
}

export function NumInput({ value, onCommit, int, least, mono, placeholder }: {
  value: number;
  onCommit: (n: number) => void;

  int?: boolean;

  least?: number;
  mono?: boolean;
  placeholder?: string;
}) {
  const [draft, setDraft] = useState<string | null>(null);
  return (
    <Input
      mono={mono}
      placeholder={placeholder}
      value={draft ?? String(value)}
      onChange={text => {
        setDraft(text);
        const n = Number(text);
        if (!Number.isFinite(n) || text.trim() === '') return;
        if (int && !Number.isInteger(n)) return;
        if (least !== undefined && n < least) return;
        onCommit(n);
      }}
      onBlur={() => setDraft(null)}
    />
  );
}

export function Select<T extends string>({ value, options, onChange, disabled, title, label }: {
  value: T;
  label?: string;
  options: readonly (readonly [T, string] | readonly [T, string, string])[];
  onChange: (value: T) => void;
  disabled?: boolean;
  title?: string;
}) {

  const blank = options.find(([key]) => key === '')?.[1];
  return (
    <Combo
      look="select"
      value={value}
      {...(blank ? { blank } : {})}
      {...(label ? { label } : {})}
      {...(title ? { title } : {})}
      {...(disabled ? { disabled } : {})}
      options={options.map(([key, text, group]) => ({ value: key, label: text, ...(group ? { group } : {}) }))}
      onChange={next => { if (next !== value) onChange(next as T); }}
    />
  );
}

export function Button({ children, onClick, onMouseEnter, variant, size, wide, disabled, title, ariaLabel }: {
  children: ReactNode;
  ariaLabel?: string;
  onClick?: () => void;
  onMouseEnter?: () => void;
  variant?: 'primary' | 'secondary' | 'danger' | 'task' | 'add' | undefined;
  size?: 'sm';
  wide?: boolean;
  disabled?: boolean;
  title?: string;
}) {
  const frozen = useFrozen();
  const classes = ['btn'];
  if (variant) classes.push(`btn--${variant}`);
  if (size) classes.push(`btn--${size}`);
  if (wide) classes.push('btn--wide');
  return (
    <button type="button" className={classes.join(' ')} onClick={onClick} onMouseEnter={onMouseEnter} disabled={disabled || frozen} title={title} aria-label={ariaLabel}>
      {children}
    </button>
  );
}

export function DangerButton({ children, onConfirm, size, title, keep }: {
  children: ReactNode;
  onConfirm: () => void;
  size?: 'sm';
  title?: string;
  keep?: { label: string; run: () => void } | undefined;
}) {
  const t = useT('ui');
  const common = useT('common');
  const [armed, setArmed] = useState(false);
  if (!armed) {
    return (
      <Button size={size} variant="danger" title={title} onClick={() => setArmed(true)}>
        {children}
      </Button>
    );
  }
  return (
    <span className="danger-confirm">
      <Button size={size} variant="danger" onClick={onConfirm}>{keep ? t('danger.withSteps') : t('danger.sure')}</Button>
      {keep ? <Button size={size} onClick={keep.run}>{keep.label}</Button> : null}
      <Button size={size} onClick={() => setArmed(false)}>{common('cancel')}</Button>
    </span>
  );
}

export function Segmented<T extends string>({ value, options, onChange, label }: {
  value: T;
  options: readonly { key: T; label: string; icon?: string; title?: string; dim?: boolean; disabled?: boolean }[];
  onChange: (value: T) => void;
  label?: string;
}) {
  return (
    <div className="segmented" role="group" aria-label={label}>
      {options.map(option => (
        <button
          key={option.key}
          type="button"
          className={option.dim ? 'segmented__item segmented__item--dim' : 'segmented__item'}
          aria-pressed={option.key === value}
          title={option.title}
          disabled={option.disabled}
          onClick={() => { if (option.key !== value) onChange(option.key); }}
        >
          {option.icon ? <span aria-hidden>{option.icon}</span> : null}
          {option.label}
        </button>
      ))}
    </div>
  );
}

export function Toggle({ on, onChange, label, disabled }: {
  on: boolean;
  onChange: (on: boolean) => void;
  label: string;
  disabled?: boolean;
}) {
  const frozen = useFrozen();
  return (
    <button
      type="button" role="switch" aria-checked={on} aria-label={label}
      className={on ? 'toggle toggle--on' : 'toggle'}
      disabled={disabled || frozen}
      onClick={() => onChange(!on)}
    >
      <span className="toggle__knob" />
    </button>
  );
}

export function SettingRow({ label, hint, children }: {
  label: ReactNode;
  hint?: ReactNode;
  children: ReactNode;
}) {
  return (
    <div className="setting-row">
      <span className="setting-row__label">{label}</span>
      <span className="setting-row__control">{children}</span>
      {hint ? <span className="setting-row__hint">{hint}</span> : null}
    </div>
  );
}

export function NamePill({ children, onClick, title }: {
  children: ReactNode;
  onClick?: () => void;
  title?: string;
}) {
  if (!onClick) return <span className="name-pill" title={title}>{children}</span>;
  return <button type="button" className="name-pill name-pill--action" title={title} onClick={onClick}>{children}</button>;
}

export function DialogStep({ n, title, hint, children }: { n: number; title: string; hint?: string; children: ReactNode }) {
  return (
    <section className="dialog-step">
      <div className="dialog-step__head"><span className="dialog-step__n">{n}</span><span>{title}</span></div>
      {hint ? <div className="dialog-step__hint">{hint}</div> : null}
      {children}
    </section>
  );
}

export function ChoiceCards<K extends string>({ value, options, onChange, label }: {
  value: K;
  options: readonly { key: K; label: string; hint?: string }[];
  onChange: (next: K) => void;
  label?: string;
}) {
  const frozen = useFrozen();
  return (
    <div className="choice-cards" role="group" aria-label={label}>
      {options.map(option => (
        <button key={option.key} type="button" className="choice-card" aria-pressed={option.key === value} disabled={frozen}
          onClick={() => { if (option.key !== value) onChange(option.key); }}>
          <span className="choice-card__title">{option.label}</span>
          {option.hint ? <span className="choice-card__hint">{option.hint}</span> : null}
        </button>
      ))}
    </div>
  );
}

export function SoWill({ children }: { children: ReactNode }) {
  const t = useT('ui');
  return <p className="so-will"><b>{t('soWill')}</b> {children}</p>;
}

export function SummaryRow({ name, said, tags, bad, onClick }: {
  name: ReactNode;
  said?: ReactNode;
  tags?: readonly string[];
  bad?: string;
  onClick: () => void;
}) {
  return (
    <button type="button" className={bad ? 'summary-row summary-row--bad' : 'summary-row'} onClick={onClick}>
      <span className="summary-row__head"><span className="summary-row__name">{name}</span>{bad ? <span className="summary-row__bad">{bad}</span> : null}</span>
      {said ? <span className="summary-row__said">{said}</span> : null}
      {tags?.length ? <span className="summary-row__tags">{tags.map(tag => <span key={tag} className="summary-row__tag">{tag}</span>)}</span> : null}
    </button>
  );
}

export function Chip({ children, onClick, onRemove, active, title }: {
  children: ReactNode;
  onClick?: () => void;
  onRemove?: () => void;
  active?: boolean;
  title?: string;
}) {
  const t = useT('common');
  const frozen = useFrozen();
  const classes = ['chip'];
  if (onClick) classes.push('chip--action');
  if (frozen && onClick) classes.push('chip--frozen');
  if (active) classes.push('chip--on');
  return (
    <span
      className={classes.join(' ')} title={title} onClick={frozen ? undefined : onClick}
      {...(onClick && frozen ? { role: 'button', 'aria-disabled': true } : onClick ? {
        role: 'button', tabIndex: 0,
        onKeyDown: (e: KeyboardEvent) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onClick(); } },
      } : {})}
    >
      <span className="nowrap">{children}</span>
      {onRemove ? (
        <button type="button" className="chip__x" aria-label={t('removeLower')} onClick={e => { e.stopPropagation(); onRemove(); }}>
          ×
        </button>
      ) : null}
    </span>
  );
}

export function Verdict({ tone, action, children }: {
  tone: 'ok' | 'warn' | 'bad';

  action?: ReactNode;
  children: ReactNode;
}) {
  const mark = tone === 'ok' ? '✓' : tone === 'warn' ? '!' : '×';
  return (
    <div className={`verdict verdict--${tone}`} role={tone === 'bad' ? 'alert' : undefined}>
      <span className="verdict__mark" aria-hidden>{mark}</span>
      <span className="verdict__text">{children}</span>
      {action ? <span className="verdict__action">{action}</span> : null}
    </div>
  );
}

export function Fold({ title, count, summary, open, lazy, children, rename, actions }: {
  title: ReactNode;
  count?: number;
  summary?: ReactNode;
  open?: boolean;
  lazy?: boolean;
  children: ReactNode;
  rename?: { value: string; placeholder?: string; onCommit: (next: string) => void };
  actions?: ReactNode;
}) {
  const [shown, setShown] = useState(Boolean(open));
  return (
    <details className="fold" open={open} onToggle={e => setShown((e.currentTarget as HTMLDetailsElement).open)}>
      <summary className="fold__head">
        {rename && shown ? (
          <span
            className="fold__title fold__title--edit"
            onClick={e => e.preventDefault()}
            onKeyUp={e => { if (e.key === ' ') e.preventDefault(); }}
          >
            <LabelInput value={rename.value} onCommit={rename.onCommit} {...(rename.placeholder ? { placeholder: rename.placeholder } : {})} />
          </span>
        ) : <span className="fold__title">{title}</span>}
        {summary ? <span className="summary">{summary}</span> : null}
        {count === undefined ? null : <span className="fold__count num">{count}</span>}
        {actions ? <span className="fold__actions" onClick={e => e.preventDefault()}>{actions}</span> : null}
      </summary>
      <div className="fold__body">{lazy && !shown ? null : children}</div>
    </details>
  );
}

export const DRAWER_LEAVE_MS = 200;

export function Drawer({ open, title, sub, onClose, children, footer }: {
  open: boolean;
  title: ReactNode;
  sub?: ReactNode;
  onClose: () => void;
  children: ReactNode;
  footer?: ReactNode;
}) {
  const t = useT('common');
  const [leaving, setLeaving] = useState(false);

  const leave = useCallback(() => {
    setLeaving(gone => {
      if (gone) return gone;
      window.setTimeout(() => { setLeaving(false); onClose(); }, DRAWER_LEAVE_MS);
      return true;
    });
  }, [onClose]);

  useEffect(() => {
    if (!open) return undefined;
    const onKey = (e: globalThis.KeyboardEvent) => { if (e.key === 'Escape') leave(); };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [open, leave]);

  if (!open) return null;

  return createPortal(
    <div className={`drawer${leaving ? ' drawer--leaving' : ''}`}>
      <div className="drawer__veil" onClick={leave} />
      <aside className="drawer__panel" role="dialog" aria-modal="true" aria-label={String(title)}>
        <header className="drawer__head">
          <div className="stack stack--tight">
            <span className="drawer__title">{title}</span>
            {sub ? <span className="faint">{sub}</span> : null}
          </div>
          <button type="button" className="drawer__x" aria-label={t('close')} onClick={leave}>×</button>
        </header>
        <div className="drawer__body">{children}</div>
        {footer ? <footer className="drawer__foot">{footer}</footer> : null}
      </aside>
    </div>,
    document.body,
  );
}

const escapes: object[] = [];

function useEscape(open: boolean, close: () => void) {
  const latest = useRef(close);
  latest.current = close;
  useEffect(() => {
    if (!open) return undefined;
    const mine = {};
    escapes.push(mine);
    const onKey = (e: globalThis.KeyboardEvent) => {
      if (e.key !== 'Escape' || e.defaultPrevented || escapes[escapes.length - 1] !== mine) return;
      e.preventDefault();
      latest.current();
    };
    document.addEventListener('keydown', onKey);
    return () => { document.removeEventListener('keydown', onKey); escapes.splice(escapes.indexOf(mine), 1); };
  }, [open]);
}

export function Dialog({ open, eyebrow, title, label, sub, onClose, onSave, saveLabel, onDelete, deleteLocked, live, wide, children, footer }: {
  open: boolean;
  eyebrow?: ReactNode;
  title: ReactNode;
  label?: string;
  sub?: ReactNode;
  onClose: () => void;
  onSave?: () => void;
  saveLabel?: string;
  onDelete?: () => void;
  deleteLocked?: string;
  live?: boolean;
  wide?: boolean;
  children: ReactNode;
  footer?: ReactNode;
}) {
  const t = useT('ui');
  useEscape(open, onClose);
  if (!open) return null;
  const remove = deleteLocked
    ? <Button variant="danger" disabled title={deleteLocked}>{t('dialog.delete')}</Button>
    : onDelete ? <DangerButton onConfirm={onDelete}>{t('dialog.delete')}</DangerButton> : null;
  const foot = footer ?? (live ? (
    <>
      {remove}
      <span className="spacer" />
      <span className="dialog__live">{t('dialog.live')}</span>
      <Button variant="primary" onClick={onClose}>{t('dialog.done')}</Button>
    </>
  ) : onSave || onDelete ? (
    <>
      {onDelete ? <DangerButton onConfirm={onDelete}>{t('dialog.delete')}</DangerButton> : null}
      <span className="spacer" />
      <Button variant="secondary" onClick={onClose}>{t('dialog.cancel')}</Button>
      {onSave ? <Button variant="primary" onClick={onSave}>{saveLabel ?? t('dialog.save')}</Button> : null}
    </>
  ) : null);
  return createPortal(
    <div className="dialog">
      <div className="dialog__veil" onClick={onClose} />
      <section className={wide ? 'dialog__panel dialog__panel--wide' : 'dialog__panel'} role="dialog" aria-modal="true" aria-label={label ?? (typeof title === 'string' ? title : undefined)}>
        <header className="dialog__head">
          <div className="stack stack--tight">
            {eyebrow ? <span className="dialog__eyebrow">{eyebrow}</span> : null}
            <h2 className="dialog__title">{title}</h2>
            {sub ? <p className="dialog__sub">{sub}</p> : null}
          </div>
          <button type="button" className="drawer__x" aria-label={t('dialog.close')} onClick={onClose}>×</button>
        </header>
        <div className="dialog__body">{children}</div>
        {foot ? <footer className="dialog__foot">{foot}</footer> : null}
      </section>
    </div>,
    document.body,
  );
}

const POPOVER_W = 360;
const POPOVER_GAP = 6;

export function Popover({ anchor, open, onClose, title, sub, onMore, more, children }: {
  anchor: HTMLElement | null;
  open: boolean;
  onClose: () => void;
  title?: ReactNode;
  sub?: ReactNode;
  onMore?: () => void;
  more?: string;
  children: ReactNode;
}) {
  const t = useT('ui');
  const box = useRef<HTMLDivElement>(null);
  const [at, setAt] = useState<{ left: number; top: number } | null>(null);
  useEscape(open, onClose);

  useLayoutEffect(() => {
    if (!open || !anchor) return;
    const place = () => {
      const rect = anchor.getBoundingClientRect();
      const height = box.current?.offsetHeight ?? 0;
      const left = Math.max(8, Math.min(rect.left, window.innerWidth - POPOVER_W - 8));
      const below = rect.bottom + POPOVER_GAP;
      const room = window.innerHeight - 8;
      const top = below + height <= room ? below
        : rect.top - POPOVER_GAP - height >= 8 ? rect.top - POPOVER_GAP - height
          : Math.max(8, room - height);
      setAt({ left, top });
    };
    place();
    window.addEventListener('resize', place);
    window.addEventListener('scroll', place, true);
    return () => { window.removeEventListener('resize', place); window.removeEventListener('scroll', place, true); };
  }, [open, anchor]);

  useEffect(() => {
    if (!open) return undefined;
    const onDown = (e: MouseEvent) => {
      const target = e.target as Node;
      if (box.current?.contains(target) || anchor?.contains(target) || (target instanceof Element && target.closest('.guide, .dialog'))) return;
      onClose();
    };
    document.addEventListener('mousedown', onDown);
    return () => document.removeEventListener('mousedown', onDown);
  }, [open, anchor, onClose]);

  if (!open || !anchor) return null;
  return createPortal(
    <div
      ref={box} className="popover" role="dialog"
      aria-label={typeof title === 'string' ? title : undefined}
      style={at ? { left: at.left, top: at.top } : { visibility: 'hidden' }}
    >
      {title && onMore && more ? (
        <div className="popover__head">
          <h3 className="popover__title">{title}</h3>
          <button type="button" className="popover__more" onClick={onMore}>{more}</button>
        </div>
      ) : title ? <h3 className="popover__title">{title}</h3> : null}
      {sub ? <p className="popover__sub">{sub}</p> : null}
      {children}
      {onMore && !(title && more) ? <Button onClick={onMore}>{more ?? t('dialog.allSettings')}</Button> : null}
    </div>,
    document.body,
  );
}

const DOCK_W = 460;

export function Dock({ anchor, label, head, onClose, children }: {
  anchor: HTMLElement | null;
  label: string;
  head: ReactNode;
  onClose: () => void;
  children: ReactNode;
}) {
  const t = useT('ui');
  const box = useRef<HTMLDivElement>(null);
  const [at, setAt] = useState<{ left: number; top: number; arrow: number } | null>(null);
  useEscape(true, onClose);
  useLayoutEffect(() => {
    if (!anchor) return;
    const place = () => {
      const rect = anchor.getBoundingClientRect();
      const left = Math.max(8, Math.min(rect.left, window.innerWidth - DOCK_W - 8));
      setAt({ left, top: rect.bottom + POPOVER_GAP, arrow: Math.max(12, Math.min(DOCK_W - 24, rect.left + Math.min(rect.width, 120) / 2 - left)) });
    };
    place();
    window.addEventListener('resize', place);
    window.addEventListener('scroll', place, true);
    return () => { window.removeEventListener('resize', place); window.removeEventListener('scroll', place, true); };
  }, [anchor]);
  if (!anchor) return null;
  return createPortal(
    <section ref={box} className={anchor.closest('.dialog') ? 'dock dock--over' : 'dock'} role="region" aria-label={label}
      style={at ? { left: at.left, top: at.top, maxHeight: `calc(100vh - ${at.top + 8}px)` } : { visibility: 'hidden' }}>
      {at ? <span className="dock__arrow" style={{ left: at.arrow }} aria-hidden="true" /> : null}
      <div className="dock__head">
        <div className="dock__title">{head}</div>
        <button type="button" className="dock__x" aria-label={t('dialog.close')} title={t('dialog.close')} onClick={onClose}>×</button>
      </div>
      {children}
    </section>,
    document.body,
  );
}

export function AddDashed({ children, onClick }: { children: ReactNode; onClick: () => void }) {
  return <button type="button" className="add-dashed" onClick={onClick}>{children}</button>;
}

export function Empty({ title, hint, action }: {
  title: ReactNode;
  hint?: ReactNode;
  action?: ReactNode;
}) {
  return (
    <div className="empty">
      <div className="empty__title">{title}</div>
      {hint ? <div className="empty__hint">{hint}</div> : null}
      {action}
    </div>
  );
}
