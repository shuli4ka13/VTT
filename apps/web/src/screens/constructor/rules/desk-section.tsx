import type { System } from '@vtt/schema';
import { Card, CardHead } from '../../../ui/primitives.tsx';
import { TableRulesEditor } from '../../../ui/table-rules.tsx';
import type { WorldState } from '../../../store/world.ts';
import { useT } from '../../../i18n/author.ts';

type EditSystem = WorldState['editSystem'];

export function DeskSection({ system, editSystem }: { system: System; editSystem: EditSystem }) {
  const t = useT('tables');
  return (
    <Card>
      <CardHead title={t('desk.title')} sub={t('desk.sub')} />
      <TableRulesEditor
        system={system}
        rules={system.tableRules ?? {}}
        onChange={next => editSystem(draft => {
          if (Object.keys(next).length) draft.tableRules = next;
          else delete draft.tableRules;
        })}
      />
    </Card>
  );
}
