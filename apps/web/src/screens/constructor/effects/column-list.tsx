import type { ReactNode } from 'react';
import { Button } from '../../../ui/primitives.tsx';
import { useDragList } from '../../../ui/drag-list.ts';
import { useT } from '../../../i18n/author.ts';

export function ColumnList<T extends { key: string; label?: string }>({ items, isOpen, onToggle, summary, after, head, form, onDrop, onMove, dropTitle, tiles = false }: {
  items: T[];
  isOpen: (key: string) => boolean;
  onToggle: (key: string) => void;
  summary: (item: T) => ReactNode;
  after?: (item: T) => ReactNode;
  head?: readonly string[];
  form: (item: T) => ReactNode;
  onDrop: (key: string) => void;
  onMove: (from: string, to: string, after: boolean) => void;
  dropTitle: string;
  tiles?: boolean;
}) {
  const t = useT('effects');
  const drag = useDragList(onMove);
  return (
    <div className={`param-list${tiles ? ' param-list--tiles' : head ? ' param-list--table' : ''}`}>
      {head && !tiles ? (
        <div className="param-head" aria-hidden>
          {head.map(word => <span key={word}>{word}</span>)}
        </div>
      ) : null}
      {items.map(item => {
        const open = isOpen(item.key);
        return (
          <div key={item.key} className={`param-item${open ? ' param-item--open' : ''}`}>
            <div className={`param-line${drag.mark(item.key)}`} {...(items.length > 1 ? drag.props(item.key) : {})}>
              {items.length > 1 ? <span className="drag-grip" aria-hidden title={t('columnList.drag')}>⋮⋮</span> : null}
              <button type="button" className="param-line__sum" aria-expanded={open} onClick={() => onToggle(item.key)}>
                <span className="param-line__name">{item.label || item.key}</span>
                <span className="faint">{summary(item)}</span>
              </button>
              {after ? after(item) : null}
              <Button size="sm" variant="ghost" title={dropTitle} onClick={() => onDrop(item.key)}>×</Button>
            </div>
            {open ? form(item) : null}
          </div>
        );
      })}
    </div>
  );
}
