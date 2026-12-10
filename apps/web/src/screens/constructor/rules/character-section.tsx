import { newGroup } from '../groups.ts';
import { labelBlock, withColumn, singleTableOf, pageOfBlock, fieldsOf } from '@vtt/engine';
import type { Field as FieldModel, Holder } from '@vtt/engine';
import { useWorld, freeId, slugOf } from '../../../store/world.ts';
import { newColumn, newTable, KEYS } from '../factory.ts';
import { readyForSheet } from '../table-field.tsx';
import { addColumnToBlock, SHEET_TABLE } from '../block-panel.tsx';
import type { System, Column, SheetBlock } from '@vtt/schema';
import type { WorldState } from '../../../store/world.ts';
import { focusNew } from '../../../ui/focus-new.ts';
import { t as tPlain } from '../../../i18n/author.ts';

export const isCharacterColumn = (field: FieldModel): boolean => !field.cell;

export function addColumn(draft: System, column: Column, holder: Holder = 'sheet', block?: string): void {
  draft.tables = withColumn(draft, column, holder).tables;
  if (block) addColumnToBlock(draft, block, singleTableOf(draft, holder) ?? SHEET_TABLE, column.key);
}

export function addSheetBlock(system: System, editSystem: WorldState['editSystem'], pick: WorldState['pick'], parent?: string): void {
  focusNew(tPlain('common:name.block'));
  const { key, title: shown } = newGroup(system);
  const { activeBlock, activePage } = useWorld.getState();
  const open = parent ? undefined : (activeBlock ? pageOfBlock(system, activeBlock) : undefined) ?? activePage ?? undefined;
  editSystem(draft => {
    const block: SheetBlock = { key, ...(parent ? { parent } : {}), parts: [] };
    (draft.blocks ??= []).push(block);
    labelBlock(draft, key, shown);
    if (open && draft.pages?.some(page => page.key === open) && pageOfBlock(draft, key) !== open) block.page = open;
  });
  pick({ activeBlock: key, activeFieldTag: null, activeColumn: null, activeRow: null });
}

export function addSheetField(system: System, editSystem: WorldState['editSystem'], pick: WorldState['pick'], block?: string, draft?: { label: string; kind: string }): string {
  if (!draft) focusNew(tPlain('common:name.field'));
  const made = newColumn(system);
  if (draft) {
    made.key = freeId([...fieldsOf(system).map(f => f.tag), ...Object.keys(system.tables ?? {})], draft.label);
    made.value = { key: made.key, label: draft.label, kind: draft.kind as Column['kind'] };
  }
  editSystem(target => addColumn(target, made.value, 'sheet', block));
  pick({ activeFieldTag: made.key, activeIn: block ?? null, activeBlock: null, activeColumn: null, activeRow: null });
  return made.key;
}

export function addSheetTable(system: System, editSystem: WorldState['editSystem'], pick: WorldState['pick'], block: string, draft?: { label: string; columns: string[] }): string {
  if (!draft) focusNew(tPlain('common:name.table'));
  const made = newTable(system);
  if (draft) {
    const taken = [...Object.keys(system.tables ?? {}), ...Object.keys(system.tableForms ?? {}), ...fieldsOf(system).map(f => f.tag)];
    made.key = freeId(taken, slugOf(draft.label) ? draft.label : KEYS.table);
    const keys: string[] = [];
    made.value.label = draft.label;
    made.value.owner = 'sheet';
    if (draft.columns.length) {
      made.value.columns = draft.columns.map(label => {
        const key = freeId(keys, label);
        keys.push(key);
        return { key, label, kind: 'number' } as Column;
      });
    }
  }
  editSystem(target => {
    (target.tables ??= {})[made.key] = made.value;
    readyForSheet(target, made.key);
    (target.blocks ?? []).find(b => b.key === block)?.parts.push({ table: made.key });
  });
  pick({ activeSheetTable: made.key, activeFieldTag: null, activeColumn: null, activeBlock: null, activeRow: null });
  return made.key;
}
