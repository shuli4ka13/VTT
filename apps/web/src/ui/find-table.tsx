import { useState } from 'react';
import type { ReactNode } from 'react';
import { RowsTable } from './layout.tsx';
import type { RowsLine } from './layout.tsx';
import { Button, Empty } from './primitives.tsx';
import { findRows, flipOrder, groupRows, marks } from './find-rows.ts';
import type { FindColumn, Order } from './find-rows.ts';
import { useT } from '../i18n/index.ts';

export type Mark = (text: string) => ReactNode;

export interface TableColumn<T> extends FindColumn<T> {
  head: string;
  width: string;
  minor?: boolean;
  cell?: (item: T, mark: Mark) => ReactNode;
}

export interface TableGroup {
  key: string;
  label: string;
}

export function Pill({ tone, children }: { tone?: 'ok' | 'warn'; children: ReactNode }) {
  return <span className={`pill${tone ? ` pill--${tone}` : ''}`}>{children}</span>;
}

export function FindTable<T>({ items, columns, rowKey, onOpen, acts, groups, groupOf, count, placeholder, initial, empty, className, busy }: {
  items: readonly T[];
  columns: readonly TableColumn<T>[];
  rowKey: (item: T) => string;
  onOpen?: ((item: T) => void) | undefined;
  acts?: ((item: T) => ReactNode) | undefined;
  groups?: readonly TableGroup[];
  groupOf?: (item: T) => string;
  count: (n: number) => string;
  placeholder: string;
  initial: Order;
  empty?: ReactNode;
  className?: string;
  busy?: boolean;
}) {
  const t = useT('ui');
  const [query, setQuery] = useState('');
  const [order, setOrder] = useState<Order | null>(initial);
  if (!items.length && empty) return <>{empty}</>;

  const shown = findRows(items, columns, query, order);
  const typed = query.trim().length > 0;
  const mark: Mark = text => marks(text, query).map((piece, at) => (piece.hit ? <mark key={at} className="find-mark">{piece.text}</mark> : piece.text));
  const parts = groups && groupOf ? groupRows(shown, groupOf, groups.map(group => group.key)) : [{ key: '', items: shown }];
  const banded = parts.length > 1 && Boolean(groups);

  const lines: RowsLine[] = parts.flatMap(part => [
    ...(banded ? [{ key: `band:${part.key}`, band: groups!.find(group => group.key === part.key)!.label, cells: [] }] : []),
    ...part.items.map(item => ({
      key: rowKey(item),
      onOpen: onOpen && !busy ? () => onOpen(item) : undefined,
      cells: [
        ...columns.map(column => (column.cell ? column.cell(item, mark) : mark(column.text(item)))),
        acts ? acts(item) : null,
      ],
    })),
  ]);

  return (
    <div className={`find${className ? ` ${className}` : ''}`}>
      <div className="find__bar">
        <label className="find__field">
          <span aria-hidden className="find__glass">⌕</span>
          <input className="find__input" value={query} placeholder={placeholder} aria-label={t('find.label')}
            onChange={event => setQuery(event.target.value)} />
          {typed ? <button type="button" className="find__x" aria-label={t('find.clearAria')} onClick={() => setQuery('')}>×</button> : null}
        </label>
        <span className="find__count">{typed ? t('find.of', { shown: shown.length, all: items.length }) : count(items.length)}</span>
        <span className="find__hint">{t('find.hint')}</span>
      </div>
      <section className="find__table">
        <RowsTable
          columns={[
            ...columns.map(column => ({
              head: column.head, width: column.width, ...(column.minor ? { minor: true } : {}),
              sort: {
                dir: order?.key === column.key ? order.dir : null,
                onClick: () => setOrder(flipOrder(order, column.key, column.kind)),
              },
            })),
            { head: '', width: 'auto' },
          ]}
          rows={lines}
        />
        {shown.length === 0 ? (
          <Empty title={t('find.none')} hint={t('find.noneHint', { query: query.trim() })}
            action={<Button variant="secondary" size="sm" onClick={() => setQuery('')}>{t('find.clear')}</Button>} />
        ) : null}
      </section>
    </div>
  );
}
