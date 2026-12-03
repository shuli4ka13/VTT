import { addFormTable, takenKeys } from '@vtt/engine';
import { freeId, slugOf, useWorld } from '../../store/world.ts';
import type { TableTools } from '../../ui/value-editor.tsx';
import { KEYS } from './factory.ts';

export function useTableTools(named?: string): TableTools {
  const editSystem = useWorld(state => state.editSystem);
  const pick = useWorld(state => state.pick);
  const label = named?.trim() ?? '';
  return {
    ...(label ? { named: label } : {}),
    make: (form, said) => {
      let key = '';
      editSystem(draft => {
        key = freeId(takenKeys(draft), slugOf(said) || KEYS.table);
        addFormTable(draft, form, key, said);
      });
      return key;
    },
    open: key => pick({ activeTab: 'dictionaries', activeTableId: key }),
  };
}
