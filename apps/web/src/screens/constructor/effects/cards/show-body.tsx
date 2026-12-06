import type { System } from '@vtt/schema';
import { Input } from '../../../../ui/primitives.tsx';
import { SheetPick } from '../../sheet-pick.tsx';
import { TypedPick } from '../../typed-pick.tsx';
import { sheetChoices } from '../../slots.tsx';
import type { SlotContext } from '../../slots.tsx';
import type { EditFn } from '../words.ts';
import { showFxChoices } from '../../readback.ts';
import { useT } from '../../../../i18n/author.ts';
import { BodyRow, MoreBox, SegPick } from './body-parts.tsx';

const loose = (draft: unknown): Record<string, unknown> => draft as Record<string, unknown>;

export function ShowBody({ step, context, edit, system }: { step: Record<string, unknown>; context: SlotContext; edit: EditFn; system: System }) {
  const t = useT('stepCards');
  const own = typeof step.own === 'string' ? step.own : '';
  const sheetRow = (key: 'from' | 'to') => {
    const set = (next: { expr: string } | null) => edit(0, draft => { if (next) loose(draft)[key] = next; else delete loose(draft)[key]; });
    return (
      <BodyRow label={t(`show.${key}.label`)} hint={t(`show.${key}.hint`)} needed={!step.from && !step.to}>
        <TypedPick want={{ kind: 'sheet' }} value={step[key]} context={context} blank={t(`show.${key}.empty`)} label={t(`show.${key}.label`)} onChange={set}>
          <SheetPick value={step[key]} sheets={sheetChoices(context).singles} system={system} empty={t(`show.${key}.empty`)} where={t(`show.${key}.where`)} onChange={set} />
        </TypedPick>
      </BodyRow>
    );
  };
  return (
    <>
      <BodyRow label={t('show.fx.label')}>
        <SegPick<string>
          value={String(step.fx ?? '')}
          label={t('show.fx.label')}
          options={showFxChoices().map(([key, label]) => ({ key, label }))}
          onChange={next => edit(0, draft => { loose(draft).fx = next; })}
        />
      </BodyRow>
      {sheetRow('from')}
      {sheetRow('to')}
      <MoreBox names={[t('show.own.summary')]} open={Boolean(own)}>
        <BodyRow label={t('show.own.label')} hint={t('show.own.hint')}>
          <Input value={own} placeholder={t('show.own.placeholder')}
            onChange={next => edit(0, draft => { if (next.trim()) loose(draft).own = next.trim(); else delete loose(draft).own; })} />
        </BodyRow>
      </MoreBox>
    </>
  );
}
