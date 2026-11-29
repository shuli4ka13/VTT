import type { System } from '@vtt/schema';
import { Field, Fold, Input, Select } from '../../../../ui/primitives.tsx';
import { SheetPick } from '../../sheet-pick.tsx';
import { TypedPick } from '../../typed-pick.tsx';
import { sheetChoices } from '../../slots.tsx';
import type { SlotContext } from '../../slots.tsx';
import type { EditFn } from '../words.ts';
import { showFxChoices } from '../../readback.ts';
import { useT } from '../../../../i18n/author.ts';

const loose = (draft: unknown): Record<string, unknown> => draft as Record<string, unknown>;

export function ShowBody({ step, context, edit, system }: { step: Record<string, unknown>; context: SlotContext; edit: EditFn; system: System }) {
  const t = useT('stepCards');
  const own = typeof step.own === 'string' ? step.own : '';
  const sheetField = (key: 'from' | 'to') => {
    const set = (next: { expr: string } | null) => edit(0, draft => { if (next) loose(draft)[key] = next; else delete loose(draft)[key]; });
    return (
      <Field label={t(`show.${key}.label`)} hint={t(`show.${key}.hint`)} needed={!step.from && !step.to}>
        <TypedPick want={{ kind: 'sheet' }} value={step[key]} context={context} blank={t(`show.${key}.empty`)} label={t(`show.${key}.label`)} onChange={set}>
          <SheetPick value={step[key]} sheets={sheetChoices(context).singles} system={system} empty={t(`show.${key}.empty`)} where={t(`show.${key}.where`)} onChange={set} />
        </TypedPick>
      </Field>
    );
  };
  return (
    <>
      <div className="row">
        <Field label={t('show.fx.label')}>
          <Select<string>
            value={String(step.fx ?? '')}
            label={t('show.fx.label')}
            options={showFxChoices()}
            onChange={next => edit(0, draft => { loose(draft).fx = next; })}
          />
        </Field>
        {sheetField('from')}
        {sheetField('to')}
      </div>
      <Fold title={t('common:more')} summary={own ? t('show.own.summary') : undefined} open={Boolean(own)}>
        <Field label={t('show.own.label')} hint={t('show.own.hint')}>
          <Input value={own} placeholder={t('show.own.placeholder')}
            onChange={next => edit(0, draft => { if (next.trim()) loose(draft).own = next.trim(); else delete loose(draft).own; })} />
        </Field>
      </Fold>
    </>
  );
}
