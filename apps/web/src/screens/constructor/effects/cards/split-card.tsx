import { STEP_WORDS, loopOf, rowTables, isRange, stepSaid } from '@vtt/engine';
import type { Effect, Step, System } from '@vtt/schema';
import { Select } from '../../../../ui/primitives.tsx';
import { applyName, loopNames, namedSteps, stepNameTrouble } from '../../keys.ts';
import type { EarlierStep } from '../../slots.tsx';
import { useT } from '../../../../i18n/author.ts';
import { NameField, LOOP_KEYS } from './step-name.tsx';
import { BodyRow, BodyNote } from './body-parts.tsx';
import { StepRow, StepFrame } from './step-shell.tsx';

const TABLE_ROWS = 'rows:';

export function SplitCard({ step, position, system, effect, earlier, edit, trial, foldKey, folded, onFold, onUp, onDown, upTitle, downTitle, onDelete }: {
  step: { of?: unknown; rows?: unknown; as?: unknown; asLabel?: unknown };
  position: number;
  system: System;
  effect: Effect;
  earlier: EarlierStep[];
  edit: (slotIndexInGroup: number, change: (draft: Step) => void) => void;
  trial: string | undefined;
  foldKey: string;
  folded: boolean;
  onFold: (() => void) | undefined;
  onUp: (() => void) | undefined;
  onDown: (() => void) | undefined;
  upTitle: string | undefined;
  downTitle: string | undefined;
  onDelete: () => void;
}) {
  const t = useT('stepCards');
  const lists = (effect.params ?? []).filter(p => p.kind === 'sheet' && p.many).map(p => [p.key, p.label || p.key] as const);
  const tables = rowTables(system).filter(([, table]) => !isRange(system, table) && (table.rows ?? []).length).map(([id, table]) => [`${TABLE_ROWS}${id}`, t('split.rowsOf', { name: table.label || id })] as const);
  const rows = typeof step.rows === 'string' ? step.rows : '';
  const value = rows ? `${TABLE_ROWS}${rows}` : String(step.of ?? '');
  const known = [...lists, ...tables].some(([key]) => key === value);
  const name = typeof step.as === 'string' ? step.as : '';
  const taken = [
    ...(effect.params ?? []).map(p => p.key),
    ...earlier.map(one => one.id),
  ].filter(one => one !== name);
  const plate = { word: t('split.plate'), tone: 'plain' };
  const listName = [...lists, ...tables].find(([key]) => key === value)?.[1] ?? '';
  const each = rows
    ? (name ? stepSaid({ id: name, label: step.asLabel }) : '')
    : (loopOf(effect.params, step)?.label ?? '?');
  const title = listName ? t(rows ? 'split.titleRows' : 'split.titleList', { n: position, list: listName, name: each }) : t('split.titleBare', { n: position });
  if (folded) {
    return (
      <div className="steps__split">
        <StepRow foldKey={foldKey} plate={plate} title={title} trial={trial} bad={false} name={plate.word} onOpen={onFold} titleClass="steps__split-title" />
      </div>
    );
  }
  return (
    <div className="steps__split" title={STEP_WORDS.each.hint}>
      <StepFrame
        called={plate.word} foldKey={foldKey} tone="flat" plate={plate} title={title}
        said={t(rows ? 'split.rowsNote' : 'split.eachNote')} trial={trial} label={t('group.card.label', { name: plate.word })}
        body={(
          <>
            <BodyRow label={t('split.list.title')}>
              <Select<string> label={t('split.list.label')} value={value}
                options={[...(known ? [] : [['', t('split.list.blank')] as const]), ...lists, ...tables]}
                onChange={next => edit(0, draft => {
                  const loop = draft as { of?: string; rows?: string; as?: string; asLabel?: string };
                  if (next.startsWith(TABLE_ROWS)) {
                    delete loop.of;
                    loop.rows = next.slice(TABLE_ROWS.length);
                  } else {
                    delete loop.rows;
                    delete loop.as;
                    delete loop.asLabel;
                    loop.of = next;
                  }
                })} />
            </BodyRow>
            {rows ? (
              <BodyRow label={t('split.rowName')}>
                <div className="inline inline--tight">
                  <NameField shown={name ? stepSaid({ id: name, label: step.asLabel }) : ''}
                    check={typed => stepNameTrouble(typed, { id: name, label: step.asLabel }, [...namedSteps(effect), ...loopNames(effect).filter(one => one.id !== name)])}
                    onCommit={typed => edit(0, draft => applyName(draft as unknown as Record<string, unknown>, LOOP_KEYS, typed, taken))} />
                </div>
              </BodyRow>
            ) : (
              <BodyRow label={t('split.each')}>
                <span className="chips__chip"><span>{each}</span></span>
              </BodyRow>
            )}
            <BodyNote>{t('split.namesRead')}</BodyNote>
          </>
        )}
        gives={null} onUp={onUp} onDown={onDown} upTitle={upTitle} downTitle={downTitle}
        onDelete={onDelete} onClose={onFold} extra={null} titleClass="steps__split-title"
      />
    </div>
  );
}
