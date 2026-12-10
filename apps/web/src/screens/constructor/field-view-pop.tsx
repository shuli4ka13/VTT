import type { Column, Control, ControlKind, System } from '@vtt/schema';
import { blockLabel, cellSource, isSingle, rowKeyOf } from '@vtt/engine';
import { useWorld } from '../../store/world.ts';
import { VIEWS, columnFamily, viewsFor, viewNeeds, TAKES_STEP } from '../../sheet/views/index.tsx';
import { holds } from './table-field.tsx';
import { useT } from '../../i18n/author.ts';

type Pick = ControlKind | 'plain';

const GROUPS: readonly { key: 'number' | 'stock' | 'steps' | 'other'; kinds: readonly Pick[] }[] = [
  { key: 'number', kinds: ['plain', 'signed', 'big', 'stepper'] },
  { key: 'stock', kinds: ['bar', 'pips', 'slider', 'charges', 'animated'] },
  { key: 'steps', kinds: ['ring', 'choice'] },
  { key: 'other', kinds: ['plain', 'toggle', 'chips', 'die'] },
];

export function FieldViewPop({ tableId, column, system, block, row }: { tableId: string; column: Column; system: System; block: string; row?: string }) {
  const t = useT('sheetTab');
  const tr = useT('records');
  const editSystem = useWorld(s => s.editSystem);
  const table = system.tables![tableId]!;
  const single = isSingle(table);
  const own = row ? (table.rows ?? []).find(r => rowKeyOf(r) === row) : undefined;
  const stored = single ? column.expr === undefined : own ? cellSource(column, own).kind === 'input' : (table.rows ?? []).some(r => cellSource(column, r).kind === 'input');
  const part = (system.blocks ?? []).find(b => b.key === block)?.parts.find(p => holds(p, tableId, column.key, row));
  const rowKey = row ? `${row}.${column.key}` : column.key;
  const key = row && part?.views?.[rowKey] ? rowKey : column.key;
  const control = part?.views?.[key];
  const current: Pick = control?.kind ?? 'plain';
  const family = columnFamily(column);
  if (column.kind === 'note') return <span className="faint">{tr('table.note')}</span>;
  const fits = new Set<Pick>(viewsFor(family, !stored));
  const plainIn = family === 'number' || family === null ? 'number' : 'other';

  const choose = (next: Pick) => editSystem(draft => {
    const target = (draft.blocks ?? []).find(b => b.key === block)?.parts.find(p => holds(p, tableId, column.key, row));
    if (!target) return;
    const views: Record<string, Control> = { ...target.views };
    if (next === 'plain') delete views[key];
    else views[key] = { kind: next, ...(TAKES_STEP.includes(next) && control?.step !== undefined ? { step: control.step } : {}) } as Control;
    if (Object.keys(views).length) target.views = views; else delete target.views;
  });

  const nameOf = (kind: Pick) => (kind === 'plain' ? tr('table.plain') : VIEWS[kind].label);
  const needsOf = (kind: Pick) => (kind === 'plain' ? [] : viewNeeds(kind, column));

  const groups = GROUPS.map(group => ({
    key: group.key,
    kinds: group.kinds.filter(kind => (kind === 'plain' ? plainIn === group.key : fits.has(kind) && (kind !== 'animated' || current === 'animated'))),
  })).filter(group => group.kinds.length);

  return (
    <div className="view-pop" aria-label={t('view.popAria', { block: blockLabel(system, block) })}>
      {groups.map(group => {
        const lacking = group.kinds.filter(kind => needsOf(kind).length && kind !== current);
        const label = groups.length > 1 ? <span className="view-pop__group">{t(`view.group.${group.key}`)}</span> : null;
        if (lacking.length === group.kinds.length) {
          const what = [...new Set(group.kinds.flatMap(needsOf))].join(', ');
          return (
            <div key={group.key} className="view-pop__section">
              {label}
              <p className="view-pop__later">{t('view.later', { views: group.kinds.map(kind => `«${nameOf(kind)}»`).join(', '), what })}</p>
            </div>
          );
        }
        return (
          <div key={group.key} className="view-pop__section">
            {label}
            <div className="view-pop__tiles" role="radiogroup" aria-label={t(`view.group.${group.key}`)}>
              {group.kinds.map(kind => {
                const needs = needsOf(kind);
                const on = kind === current;
                return (
                  <button key={kind} type="button" role="radio" aria-checked={on} aria-label={nameOf(kind)}
                    title={needs.length ? t('view.needs', { what: needs.join(', ') }) : kind === 'plain' ? '' : VIEWS[kind].hint}
                    className={`view-pop__tile${on ? ' view-pop__tile--on' : ''}${needs.length ? ' view-pop__tile--lacking' : ''}`}
                    onClick={() => choose(kind)}>
                    <span className="view-pop__preview" aria-hidden="true"><Mini kind={kind} die={t('view.miniDie')} /></span>
                    <span className="view-pop__name">{nameOf(kind)}</span>
                  </button>
                );
              })}
            </div>
          </div>
        );
      })}
    </div>
  );
}

function Mini({ kind, die }: { kind: Pick; die: string }) {
  switch (kind) {
    case 'plain': return <span className="mini mini--num">6</span>;
    case 'signed': return <span className="mini mini--num">+6</span>;
    case 'big': return <span className="mini mini--big">6</span>;
    case 'stepper': return <span className="mini mini--num mini--tight">−6+</span>;
    case 'bar': return <span className="mini mini--bar"><span /></span>;
    case 'pips': return <span className="mini mini--pips"><i className="on" /><i className="on" /><i /></span>;
    case 'slider': return <span className="mini mini--slider"><span /><i /></span>;
    case 'charges': return <span className="mini mini--charges" />;
    case 'animated': return <span className="mini mini--num">✦</span>;
    case 'ring': return <span className="mini mini--ring"><i className="on" /><i className="on" /><i /></span>;
    case 'choice': return <span className="mini mini--choice"><i /><i className="on" /><i /></span>;
    case 'toggle': return <span className="mini mini--toggle"><i /></span>;
    case 'chips': return <span className="mini mini--chips"><i /><i /></span>;
    case 'die': return <span className="mini mini--num">{die}</span>;
    default: return null;
  }
}
