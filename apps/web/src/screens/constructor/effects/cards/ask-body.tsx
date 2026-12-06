import type { System } from '@vtt/schema';
import { Input } from '../../../../ui/primitives.tsx';
import { SheetPick } from '../../sheet-pick.tsx';
import { TypedPick } from '../../typed-pick.tsx';
import { sheetChoices } from '../../slots.tsx';
import type { SlotContext } from '../../slots.tsx';
import type { EditFn } from '../words.ts';
import { NAME_LABELS, askWhom } from '@vtt/engine';
import { useT } from '../../../../i18n/author.ts';
import { BodyRow } from './body-parts.tsx';

const loose = (draft: unknown): Record<string, unknown> => draft as Record<string, unknown>;

export function AskBody({ step, context, edit, system }: { step: Record<string, unknown>; context: SlotContext; edit: EditFn; system: System }) {
  const t = useT('stepCards');
  const text = (key: string) => (typeof step[key] === 'string' ? step[key] as string : '');
  const set = (key: string) => (next: string) => edit(0, draft => { if (next.trim()) loose(draft)[key] = next; else delete loose(draft)[key]; });
  const whom = (next: { expr: string } | null) => edit(0, draft => { if (next) loose(draft).to = next; else delete loose(draft).to; });
  return (
    <>
      <BodyRow label={t('ask.question.label')} needed={!text('question').trim()}>
        <Input value={text('question')} placeholder={t('ask.question.placeholder')} onChange={set('question')} />
      </BodyRow>
      <BodyRow label={t('ask.whom.label')} hint={t('ask.whom.hint')}>
        <TypedPick want={{ kind: 'sheet' }} value={step.to} context={context} blank={askWhom()} label={t('ask.whom.label')} onChange={whom}>
          <SheetPick value={step.to} sheets={sheetChoices(context).singles} system={system} empty={askWhom()} where={t('ask.whom.where')} onChange={whom} />
        </TypedPick>
      </BodyRow>
      <BodyRow label={t('ask.yes.label')} hint={t('ask.yes.hint')}>
        <Input value={text('yes')} placeholder={NAME_LABELS.yes} onChange={set('yes')} />
      </BodyRow>
      <BodyRow label={t('ask.no.label')} hint={t('ask.no.hint')}>
        <Input value={text('no')} placeholder={NAME_LABELS.no} onChange={set('no')} />
      </BodyRow>
    </>
  );
}
