import { blockOf, flattenSystem, recordKinds, recordsOf, tableColumnsOf } from '@vtt/engine';
import type { RecordKind } from '@vtt/engine';
import type { System } from '@vtt/schema';
import { useWorld, useBook } from '../../store/world.ts';
import { blockTree, type BlockNode } from './block-tree.tsx';
import { Button } from '../../ui/primitives.tsx';
import { useT } from '../../i18n/author.ts';
import './effects/effects.css';

type Row = [string, RecordKind];
type Shelf = { key: string; title: string; rows: Row[] };

const SHOWN_PROPS = 4;

const flat = (nodes: BlockNode<Row>[], trail: string[] = []): Shelf[] => nodes.flatMap(node => {
  const path = [...trail, node.label];
  return [
    ...(node.items.length ? [{ key: node.name, title: path.join(' › '), rows: node.items }] : []),
    ...flat(node.children, path),
  ];
});

export function RecordsOverview({ onAdd }: { onAdd: () => void }) {
  const t = useT('records');
  const system = useWorld(s => s.system);
  const pick = useWorld(s => s.pick);
  const book = useBook();
  const kinds = recordKinds(system) as Row[];
  const whole = flattenSystem(system, true);
  const records = recordsOf(book);
  const shelves = flat(blockTree<Row>(system, kinds, ([, kind]) => blockOf(system, kind)));

  const sheetOf = (key: string, kind: RecordKind): string | null => {
    const full = (whole.tables?.[key] as RecordKind | undefined) ?? kind;
    const buttons = (full.bindings ?? []).map(binding => t('overview.button', {
      name: binding.label || system.effects[binding.effect]?.label || binding.effect,
      effect: system.effects[binding.effect]?.label ?? binding.effect,
    }));
    if (buttons.length) return buttons.join(' · ');
    if (records.some(record => record.table === key && record.bindings?.length)) return t('overview.ownButtons');
    return null;
  };

  const propsOf = (key: string, kind: RecordKind): string[] => {
    const full = (whole.tables?.[key] as RecordKind | undefined) ?? kind;
    return (tableColumnsOf(system as System, full) ?? []).map(column => column.label ?? column.key);
  };

  return (
    <div className="effects-page">
      <div className="effects-page__head">
        <h1 className="effects-page__title">{t('overview.title')}</h1>
        <span className="effects-page__sub">{t('overview.sub')}</span>
        <span className="spacer" />
        <Button variant="primary" onClick={onAdd}>{t('overview.add')}</Button>
      </div>
      <section className="effects-table records-table" role="table" aria-label={t('list.head')}>
        <div className="effects-table__row effects-table__row--head" role="row">
          <span>{t('overview.col.kind')}</span>
          <span>{t('overview.col.basis')}</span>
          <span>{t('overview.col.props')}</span>
          <span>{t('overview.col.sheet')}</span>
          <span>{t('overview.col.book')}</span>
        </div>
        {kinds.length === 0 ? <p className="records-table__empty faint">{t('list.emptyHint')}</p> : null}
        {shelves.map(shelf => (
          <div key={shelf.key} role="rowgroup">
            <div className="effects-table__group">{shelf.title}</div>
            {shelf.rows.map(([key, kind]) => {
              const props = propsOf(key, kind);
              const onSheet = sheetOf(key, kind);
              const count = records.filter(record => record.table === key).length;
              const use = kind.use ?? 'item';
              return (
                <button key={key} type="button" role="row" className="effects-table__row" onClick={() => pick({ activeRecordKind: key })}>
                  <span className="list__name effects-table__name">{kind.label ?? key}</span>
                  <span><span className={`kind-plate kind-plate--${use === 'action' ? 'act' : 'when'}`}>{t(`overview.use.${use}`)}</span></span>
                  <span className="records-table__props">
                    {props.length
                      ? <>
                          {props.slice(0, SHOWN_PROPS).map(name => <span key={name} className="records-table__prop">{name}</span>)}
                          {props.length > SHOWN_PROPS ? <span className="faint">{t('overview.moreProps', { count: props.length - SHOWN_PROPS })}</span> : null}
                        </>
                      : <span className="faint">{t('overview.noProps')}</span>}
                  </span>
                  <span className={onSheet ? 'effects-table__links' : 'effects-table__links faint'}>{onSheet ?? t('overview.noButtons')}</span>
                  <span className="effects-table__links">{t('overview.inBook', { count })}</span>
                </button>
              );
            })}
          </div>
        ))}
      </section>
    </div>
  );
}
