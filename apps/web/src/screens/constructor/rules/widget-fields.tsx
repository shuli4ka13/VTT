import type { Column, Control, System } from '@vtt/schema';
import { ControlEditor } from '../control-editor.tsx';
import { Field, Segmented } from '../../../ui/primitives.tsx';
import { useT } from '../../../i18n/author.ts';

export function WidgetFields({ tableId, column, system, set }: {
  tableId: string;
  column: Column;
  system: System;
  set: (change: (column: Column) => void) => void;
}) {
  const t = useT('tables');
  const widget = column.widget;
  const write = (change: (next: NonNullable<Column['widget']>) => void) => set(c => {
    const next = { ...(c.widget ?? {}) };
    change(next);
    c.widget = next;
  });
  return (
    <>
      <label className="inline inline--tight">
        <input
          type="checkbox"
          checked={widget !== undefined}
          onChange={event => set(c => { if (event.currentTarget.checked) c.widget = {}; else delete c.widget; })}
        />
        {t('column.widget')}
      </label>
      {widget ? (
        <div className="view-settings">
          <Field label={t('column.widgetAt')}>
            <Segmented
              value={widget.at ?? 'top'}
              options={[{ key: 'top', label: t('column.widgetTop') }, { key: 'side', label: t('column.widgetSide') }]}
              onChange={next => write(draft => { if (next === 'side') draft.at = 'side'; else delete draft.at; })}
            />
          </Field>
          <ControlEditor
            tableId={tableId}
            column={column}
            system={system}
            control={widget.view}
            title={t('column.widgetView')}
            stored={column.expr === undefined}
            plain={{ label: t('column.widgetPlain'), hint: t('column.widgetPlainHint') }}
            onControl={(next: Control | undefined) => write(draft => { if (next) draft.view = next; else delete draft.view; })}
          />
        </div>
      ) : null}
    </>
  );
}
