import { useState } from 'react';
import type { ReactNode } from 'react';
import { Button, Segmented } from '../../../../ui/primitives.tsx';
import { useT } from '../../../../i18n/author.ts';

export function BodyRow({ label, hint, needed, children }: { label: ReactNode; hint?: ReactNode; needed?: boolean; children: ReactNode }) {
  const t = useT('ui');
  return (
    <div className={`field body-row${needed ? ' field--needed' : ''}`}>
      <span className="field__label">{label}{needed ? <span aria-hidden>{t('field.needed')}</span> : null}</span>
      {children}
      {hint ? <span className="body-row__hint">{hint}</span> : null}
    </div>
  );
}

export function BodyNote({ children }: { children: ReactNode }) {
  return <span className="body-note">{children}</span>;
}

export function NameRow({ input, trouble }: { input: ReactNode; trouble: ReactNode }) {
  const t = useT('stepCards');
  return (
    <div className="body-name">
      <span className="body-name__label">{t('name.label')}</span>
      {input}
      {trouble}
    </div>
  );
}

export function SegPick<T extends string>({ value, options, onChange, label }: {
  value: T;
  options: readonly { key: T; label: string; disabled?: boolean }[];
  onChange: (next: T) => void;
  label?: string;
}) {
  return (
    <span className="seg-pick" data-values={options.map(one => one.key).join('|')}>
      <Segmented<T> value={value} options={options} onChange={onChange} {...(label ? { label } : {})} />
    </span>
  );
}

export function MoreBox({ names, open, children }: { names: readonly string[]; open?: boolean; children: ReactNode }) {
  const t = useT('stepCards');
  const [opened, setOpened] = useState(Boolean(open));
  if (!names.length) return null;
  if (opened || open) return <>{children}</>;
  return (
    <div className="body-more">
      <Button size="sm" variant="ghost" onClick={() => setOpened(true)}>{t('body.more', { names: names.join(', ') })}</Button>
    </div>
  );
}
