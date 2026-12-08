import { newGroup } from '../groups.ts';
import { labelBlock, withColumn, singleTableOf, pageOfBlock } from '@vtt/engine';
import type { Field as FieldModel, Holder } from '@vtt/engine';
import { useWorld } from '../../../store/world.ts';
import { newColumn, newTable } from '../factory.ts';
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

export function addSheetField(system: System, editSystem: WorldState['editSystem'], pick: WorldState['pick'], block?: string): string {
  focusNew(tPlain('common:name.field'));
  const made = newColumn(system);
  editSystem(draft => addColumn(draft, made.value, 'sheet', block));
  pick({ activeFieldTag: made.key, activeIn: block ?? null, activeBlock: null, activeColumn: null, activeRow: null });
  return made.key;
}

export function addSheetTable(system: System, editSystem: WorldState['editSystem'], pick: WorldState['pick'], block: string): void {
  focusNew(tPlain('common:name.table'));
  const made = newTable(system);
  editSystem(draft => {
    (draft.tables ??= {})[made.key] = made.value;
    readyForSheet(draft, made.key);
    (draft.blocks ?? []).find(b => b.key === block)?.parts.push({ table: made.key });
  });
  pick({ activeSheetTable: made.key, activeFieldTag: null, activeColumn: null, activeBlock: null, activeRow: null });
}
