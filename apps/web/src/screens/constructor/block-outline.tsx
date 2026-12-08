import { useEffect, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { noBlockLabel, blockLabel, sheetKinds, hasDesk, DESK_ID, fieldsOf, livesOn, pagesOf, pageOfBlock, pageLabel, cellHead } from '@vtt/engine';
import type { System, SheetBlock } from '@vtt/schema';
import { useWorld, freeId } from '../../store/world.ts';
import { DangerButton, Dialog, LabelInput, Select } from '../../ui/primitives.tsx';
import { useDragList } from '../../ui/drag-list.ts';
import { focusNew } from '../../ui/focus-new.ts';
import { useT, dataT, t as tPlain } from '../../i18n/author.ts';
import { SheetKindEditor } from './records-tab.tsx';
import { GrantsEditor } from './grants-editor.tsx';
import { createEffect } from './effects/factory.ts';
import { addColumnToBlock, moveBlockTo } from './block-panel.tsx';
import { addSheetBlock } from './rules/character-section.tsx';

interface BlockNode { block: SheetBlock; children: BlockNode[] }

function treeOf(blocks: SheetBlock[]): BlockNode[] {
  const names = new Set(blocks.map(b => b.key));
  const make = (block: SheetBlock, seen: string[]): BlockNode => ({
    block,
    children: blocks.filter(b => b.parent === block.key && !seen.includes(b.key)).map(b => make(b, [...seen, b.key])),
  });
  return blocks.filter(b => !b.parent || !names.has(b.parent) || b.parent === b.key).map(b => make(b, [b.key]));
}

const PAGE = 'page:';

export function moveInOutline(draft: System, name: string, target: string, after: boolean): void {
  const blocks = draft.blocks ?? [];
  const moving = blocks.find(b => b.key === name);
  if (!moving) return;
  if (target.startsWith(PAGE)) {
    const page = target.slice(PAGE.length);
    if (!draft.pages?.some(one => one.key === page)) return;
    blocks.splice(blocks.indexOf(moving), 1);
    delete moving.parent;
    delete moving.under;
    delete moving.page;
    if (pageOfBlock(draft, name) !== page) moving.page = page;
    blocks.push(moving);
    return;
  }
  moveBlockTo(draft, name, target, after);
  if (moving.parent || !draft.pages?.length) return;
  const page = pageOfBlock(draft, target);
  delete moving.page;
  if (page && pageOfBlock(draft, name) !== page) moving.page = page;
}

export function BlockOutline({ system, shown, onPick, onOpen }: { system: System; shown: string | null; onPick: (name: string) => void; onOpen: (name: string) => void }) {
  const t = useT('sheetTab');
  const td = dataT(system);
  const pick = useWorld(s => s.pick);
  const editSystem = useWorld(s => s.editSystem);
  const of = useWorld(s => s.activeSheetKind) ?? '';
  const [kindOpen, setKindOpen] = useState<string | null>(of || null);
  const [grantsOpen, setGrantsOpen] = useState(false);
  const scroller = useRef<HTMLDivElement>(null);
  useEffect(() => { scroller.current?.querySelector('.outline__row--on')?.scrollIntoView?.({ block: 'nearest' }); }, [shown]);
  const kinds = sheetKinds(system);
  const kind = of ? system.sheets?.[of] : undefined;
  const blocks = system.blocks ?? [];
  const names = blocks.map(b => b.key);
  const pages = pagesOf(system);
  const tree = treeOf(blocks);
  const fields = fieldsOf(system);

  const isOn = (block: string) => !kind?.blocks || kind.blocks.includes(block);
  const toggle = (block: string) => editSystem(draft => {
    const target = draft.sheets?.[of];
    if (!target) return;
    const now = target.blocks ?? names;
    const next = now.includes(block) ? now.filter(b => b !== block) : [...now, block];
    if (names.every(name => next.includes(name))) delete target.blocks; else target.blocks = next;
  });
  const setOf = (key: string) => pick({ activeSheetKind: key || null });
  const addKind = () => {
    focusNew(tPlain('common:name.sheetKind'));
    const key = freeId([...Object.keys(system.sheets ?? {}), ...Object.keys(system.tables ?? {})], 'list');
    editSystem(draft => { (draft.sheets ??= {})[key] = { label: td('rolls:new.sheetKind') }; });
    setOf(key);
    setKindOpen(key);
  };
  const openKind = (key: string) => { setOf(key); setKindOpen(key); };
  const addBlock = () => {
    addSheetBlock(system, editSystem, pick);
    const made = useWorld.getState().activeBlock;
    if (made) onOpen(made);
  };

  const drag = useDragList((from, to, after) => editSystem(draft => moveInOutline(draft, from, to, after)));
  const countOf = (block: SheetBlock): number => fields.filter(f => (f.placements ?? []).some(place => place.group === block.key)).length;
  const deskOnly = (block: SheetBlock): boolean => {
    if (!hasDesk(system) || block.parent) return false;
    const own = fields.filter(f => (f.placements ?? []).some(place => place.group === block.key));
    return own.length > 0 && own.every(f => livesOn(f) === 'desk');
  };

  const line = (nodes: BlockNode[], depth: number): ReactNode => nodes.map(({ block, children }) => {
    const on = isOn(block.key);
    const under = !block.parent && cellHead(system, block.key)?.key !== block.key;
    return (
      <div key={block.key}>
        <div className={`outline__row${shown === block.key ? ' outline__row--on' : ''}${on ? '' : ' outline__row--dim'}${drag.mark(block.key)}`}
          style={depth ? { paddingLeft: `${8 + depth * 18}px` } : undefined}
          title={t('outline.drag')} {...drag.props(block.key)}>
          <span className="outline__grip" aria-hidden>⋮⋮</span>
          {kind ? (
            <input type="checkbox" checked={on} title={on ? t('outline.on') : t('outline.off')} onChange={() => toggle(block.key)} />
          ) : null}
          <button type="button" className="outline__name" onClick={() => onPick(block.key)}>{blockLabel(system, block.key)}</button>
          <span className="outline__meta" title={t('outline.fields', { n: countOf(block) })}>{countOf(block)}{under ? ` · ${t('outline.underPrev')}` : ''}</span>
        </div>
        {line(children, depth + 1)}
      </div>
    );
  });

  const groupOf = (page: string | null, key: string, title: string | null, all: boolean) => {
    const own = tree.filter(node => !deskOnly(node.block) && (all || pageOfBlock(system, node.block.key) === page));
    return (
      <div key={key} className="outline__group">
        {title ? (
          <div className="outline__head"
            onDragOver={event => { if (page) event.preventDefault(); }}
            onDrop={event => {
              if (!page) return;
              event.preventDefault();
              const from = event.dataTransfer.getData('text/plain');
              if (from) editSystem(draft => moveInOutline(draft, from, `${PAGE}${page}`, true));
            }}>
            <span>{title}</span>
          </div>
        ) : null}
        {line(own, 0)}
        {page ? (
          <button type="button" className="outline__link outline__add" onClick={() => { pick({ activeBlock: null, activePage: page }); addBlock(); }}>
            {t('outline.addIn', { name: title ?? '' })}
          </button>
        ) : null}
      </div>
    );
  };

  const desk = tree.filter(node => deskOnly(node.block));
  const placed = new Set(fields.filter(f => f.placements?.length).map(f => `${f.home}.${f.cell?.column ?? f.tag}`));
  const loose: { table: string; column: string; label: string; single: boolean }[] = [];
  for (const field of fields) {
    const column = field.cell?.column ?? field.tag;
    const id = `${field.home}.${column}`;
    if (placed.has(id) || loose.some(l => `${l.table}.${l.column}` === id)) continue;
    const spec = system.tables?.[field.home]?.columns?.find(c => c.key === column);
    loose.push({ table: field.home, column, label: spec?.label || field.label, single: !field.cell });
  }
  const grants = (system.grants ?? []).length;
  const kindEdit = kindOpen ? system.sheets?.[kindOpen] : undefined;

  return (
    <aside className="outline" aria-label={t('outline.title')}>
      <div className="outline__top">
        <b>{t('outline.title')}</b>
        <button type="button" className="outline__link outline__link--end" onClick={addBlock}>{t('outline.add')}</button>
      </div>
      {kinds.length ? (
        <Select<string> label={t('sample.sheetKind')} value={of}
          options={[['', t('outline.allKinds')], ...kinds.map(([key, k]) => [key, k.label ?? key] as const)]}
          onChange={setOf} />
      ) : null}
      <div className="outline__scroll" ref={scroller}>
        {pages.length
          ? [...pages.filter(page => page.top), ...pages.filter(page => !page.top)].map(page => groupOf(page.key, page.key, pageLabel(system, page.key), false))
          : groupOf(null, 'all', null, true)}
        {desk.length ? (
          <div className="outline__group">
            <div className="outline__head"><span>{t('outline.desk')}</span></div>
            {line(desk, 0)}
          </div>
        ) : null}
        {!blocks.length ? <p className="faint">{t('outline.empty')}</p> : null}
        {loose.length ? (
          <div className="outline__group">
            <div className="outline__head"><span>{noBlockLabel()}</span></div>
            {loose.map(item => (
              <div key={`${item.table}.${item.column}`} className="outline__row outline__row--loose">
                <button type="button" className="outline__name"
                  onClick={() => pick({ activeBlock: null, activeRow: null, activeSheetTable: null, activeIn: null, activeFieldTag: item.single ? item.column : null, activeColumn: item.single ? null : { table: item.table, column: item.column } })}>{item.label}</button>
                <Select<string> label={t('outline.toBlock', { label: item.label })} value="" options={[['', t('outline.toBlockEmpty')], ...names.map(n => [n, blockLabel(system, n)] as const)]}
                  onChange={name => name && editSystem(draft => addColumnToBlock(draft, name, item.table, item.column))} />
              </div>
            ))}
          </div>
        ) : null}
      </div>
      <div className="outline__foot">
        <div>
          {t('outline.kinds')}{' '}
          {kinds.map(([key, k]) => (
            <span key={key}>
              <button type="button" className={`outline__link${of === key ? ' outline__link--on' : ''}`} onClick={() => openKind(key)}>{k.label ?? key}</button>
              {' · '}
            </span>
          ))}
          <button type="button" className="outline__link" onClick={addKind}>{t('outline.addKind')}</button>
          {hasDesk(system) && !system.sheets?.[DESK_ID] ? (
            <>
              {' · '}
              <button type="button" className="outline__link" title={t('outline.deskTitle')}
                onClick={() => editSystem(draft => { (draft.sheets ??= {})[DESK_ID] = { label: td('rolls:new.desk') }; })}>{t('outline.addDesk')}</button>
            </>
          ) : null}
        </div>
        <div>
          {t('outline.grants')}{' '}
          <button type="button" className="outline__link" data-guide="grants" onClick={() => setGrantsOpen(true)}>{t('outline.grantsCount', { count: grants })}</button>
        </div>
      </div>
      <Dialog open={Boolean(kindOpen && kindEdit)} title={t('outline.kindTitle', { name: kindEdit?.label ?? kindOpen ?? '' })} label={t('outline.kindTitle', { name: kindEdit?.label ?? kindOpen ?? '' })} live wide onClose={() => setKindOpen(null)}>
        {kindOpen && kindEdit ? (
          <div className="stack">
            <div className="inline inline--tight">
              <LabelInput key={kindOpen} value={kindEdit.label ?? ''} placeholder={tPlain('common:name.sheetKind')}
                onCommit={label => editSystem(draft => { const target = draft.sheets?.[kindOpen]; if (target) target.label = label; })} />
              <DangerButton size="sm" onConfirm={() => { editSystem(draft => { delete draft.sheets?.[kindOpen]; }); if (of === kindOpen) setOf(''); setKindOpen(null); }}>{t('outline.dropKind')}</DangerButton>
            </div>
            <SheetKindEditor id={kindOpen} kind={kindEdit} system={system} />
          </div>
        ) : null}
      </Dialog>
      <Dialog open={grantsOpen} title={t('outline.grantsTitle')} label={t('outline.grantsTitle')} sub={t('outline.grantsSub')} live wide onClose={() => setGrantsOpen(false)}>
        <div data-field={t('outline.grantsTitle')}>
          <GrantsEditor system={system} value={system.grants}
            onCreate={() => createEffect('passive', (draft, key) => { draft.grants = [...(draft.grants ?? []), key]; })}
            onChange={next => editSystem(draft => { if (next) draft.grants = next; else delete draft.grants; })} />
        </div>
      </Dialog>
    </aside>
  );
}
