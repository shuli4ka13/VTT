import { useState } from 'react';
import { Card, CardHead, Button, Input, Select, Empty, Dialog, SettingRow, Segmented, Toggle, Fold, SummaryRow, DialogStep } from '../../../ui/primitives.tsx';
import { MultiCombo } from '../../../ui/combo.tsx';
import { blockLabel, NAMES, NAME_LABELS, NO_BLOCK, resultsOf, fieldsOf, onSheet, isSingle, STEP_WORDS, ROLL_NUMBER_WORDS, rollNumberWord, numbersOf, shapeOf, withoutYesNo, tableColumnsOf } from '@vtt/engine';
import type { DieConstant } from '@vtt/engine';
import { TagsField } from '../tags-field.tsx';
import { FormulaField } from '../../../ui/formula-field.tsx';
import { dieEntries } from './dice-section.tsx';
import { addRoll } from './rolls.ts';
import { DegreesEditor } from '../degrees-editor.tsx';
import { blockOfColumn, byBlock } from '../field-groups.ts';
import type { Grouped } from '../field-groups.ts';
import type { System, SystemRoll } from '@vtt/schema';
import type { WorldState } from '../../../store/world.ts';
import { editsOnRule } from '../modifier-words.ts';
import { tagsSaid } from '../tag-said.ts';
import { useT, t } from '../../../i18n/author.ts';

type EditSystem = WorldState['editSystem'];


type Words = readonly (readonly [string, string, string])[];

const zeroWords = () => [['', t('rolls:zero.none')], ['worst', t('rolls:zero.worst')], ['best', t('rolls:zero.best')]] as const;

const ruleWords = (): Words => [
  [NAMES.roll, NAME_LABELS.roll, t('rolls:rule.roll')],
  [NAMES.rolled, NAME_LABELS.rolled, t('rolls:rule.rolled')],
  [NAMES.number, t('rolls:rule.numberLabel'), t('rolls:rule.number')],
  [NAMES.threshold, NAME_LABELS.threshold, t('rolls:rule.threshold')],
];

const degreeWords = (): Words => [
  ...ruleWords(),
  [NAMES.success, NAME_LABELS.success, t('rolls:rule.success')],
  [NAMES.margin, NAME_LABELS.margin, t('rolls:rule.margin')],
];

const namesFor = (words: Words, system: System, roll: SystemRoll) => {
  const out = new Map<string, string>(words.map(([key, label]) => [key, label]));
  for (const one of resultsOf(system, [], { type: 'roll', die: roll.die, by: { expr: `@${NAMES.roller}` } } as never, [])) if (one.path) out.set(`${NAMES.roll}${one.path}`, one.label);
  return out;
};

const degreeMeanings = () => new Map<string, string>(degreeWords().map(([key, , meaning]) => [key, t('rolls:rule.meaning', { meaning })]));

function Arrived({ words }: { words: Words }) {
  const t = useT('rolls');
  return (
    <span className="roll-arrived">
      {words.map(([key, label, meaning]) => <span key={key} className="roll-arrived__name" title={meaning}>{label}</span>)}
      <span className="faint">{t('arrived.hint')}</span>
    </span>
  );
}

function columnsOf(system: System): Grouped[] {
  const out: Grouped[] = [];
  const blockOf = blockOfColumn(system);
  for (const [id, table] of Object.entries(system.tables ?? {})) {
    if (!onSheet(table)) continue;
    for (const column of tableColumnsOf(system, table)) {
      if ((column.kind ?? 'number') !== 'number') continue;
      const name = column.label || column.key;
      out.push([`${id}\u0000${column.key}`, isSingle(table) ? name : `${table.label || id} → ${name}`, blockOf(id, column.key)]);
    }
  }
  return byBlock(system, out);
}

const kindWords = (): Record<string, string> => ({ number: t('rolls:kind.number'), boolean: t('rolls:kind.boolean'), text: t('rolls:kind.text') });

function FlowList({ rows }: { rows: Words }) {
  return (
    <table className="roll-flow">
      <tbody>
        {rows.map(([name, kind, said]) => (
          <tr key={name}>
            <td className="roll-flow__name">{name}</td>
            <td className="roll-flow__kind">{kind}</td>
            <td className="roll-flow__said">{said}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

function RollFlow({ roll }: { roll: SystemRoll }) {
  const t = useT('rolls');
  const kinds = kindWords();
  const fieldGate = roll.fields.some(one => one.threshold !== undefined);
  const graded = roll.number === 'under' || roll.number === 'over' || fieldGate;
  const gate = fieldGate && roll.number !== 'under' && roll.number !== 'over' ? t('flow.gate') : '';
  const common = (STEP_WORDS.roll.outputs as readonly { label: string; kind?: string; onlyWith?: string }[]).filter(one => one.onlyWith !== 'field' && one.kind !== 'roll')
    .map(one => [withoutYesNo(one.label), kinds[one.kind ?? 'number'] ?? '', t('flow.any')] as const);
  const own: (readonly [string, string, string])[] = [
    ...(graded || roll.success ? [[t('flow.passed'), kinds.boolean!, roll.success ? t('flow.successRule') : roll.number === 'under' ? t('flow.underSaid') : t('flow.overSaid', { gate })] as const] : []),
    ...(graded || roll.margin ? [[t('flow.margin'), kinds.number!, roll.margin ? t('flow.marginRule') : roll.number === 'under' ? t('flow.marginUnder') : t('flow.marginOver', { gate })] as const] : []),
    ...((Array.isArray(roll.degrees) ? roll.degrees.length : roll.degrees) ? [[t('flow.degree'), kinds.text!, t('flow.degreeRule')] as const] : []),
  ];
  return <FlowList rows={[...own, ...common]} />;
}

const SHOWN = 6;

function EditsOnRule({ system, id }: { system: System; id: string }) {
  const t = useT('rolls');
  const { named, all } = editsOnRule(system, id);
  if (!named.length && !all.length) return null;
  const list = (items: string[]) => (items.length > SHOWN ? t('edits.rule.more', { list: items.slice(0, SHOWN).join(', '), n: items.length - SHOWN }) : items.join(', '));
  const parts = [
    named.length ? list(named.map(([label, what]) => `«${label}» — ${what}`)) : '',
    all.length ? t('edits.rule.all', { list: list(all.map(label => `«${label}»`)) }) : '',
  ].filter(Boolean);
  return (
    <div className="dict-row roll-line">
      <span className="dict-row__label" title={t('edits.rule.title')}>{t('edits.rule.label')}</span>
      <span className="faint">{parts.join('; ')}</span>
    </div>
  );
}

const degreesOf = (roll: SystemRoll): number => (Array.isArray(roll.degrees) ? roll.degrees.length : roll.degrees ? 1 : 0);

export const decidesSelf = (roll: SystemRoll): boolean =>
  roll.number === 'under' || roll.number === 'over' || Boolean(roll.success || roll.margin) || degreesOf(roll) > 0;

function RollDialog({ id, roll, system, editSystem, onClose }: { id: string; roll: SystemRoll; system: System; editSystem: EditSystem; onClose: () => void }) {
  const t = useT('rolls');
  const edit = (change: (draft: SystemRoll) => void) => editSystem(draft => { const one = draft.rolls?.[id]; if (one) change(one); });
  const columns = columnsOf(system);
  const taken = new Set(Object.values(system.rolls ?? {}).flatMap(one => one.fields.map(f => `${f.table}\u0000${f.column}`)));
  const [service, setService] = useState(false);
  const [selfShown, setSelfShown] = useState(false);
  const untaken = columns.filter(([key]) => !taken.has(key));
  const hidden = untaken.filter(([, , group]) => group === NO_BLOCK).length;
  const dice = dieEntries(system);
  const die = dice.find(([key]) => key === roll.die)?.[1] as DieConstant | undefined;
  const allowed: readonly string[] = die ? numbersOf(die, roll.pair === true) : ROLL_NUMBER_WORDS.map(([key]) => key);
  const current = roll.number ?? 'bonus';
  const numberOptions: (readonly [string, string])[] = [
    ...ROLL_NUMBER_WORDS.filter(([key]) => allowed.includes(key)),
    ...(allowed.includes(current) ? [] : [[current, t('row.notFit', { word: rollNumberWord(current) })] as const]),
  ];
  const setNumber = (next: string) => edit(draft => { if (next === 'bonus') delete draft.number; else draft.number = next as never; if (next !== 'count') { delete draft.keep; delete draft.zero; } });
  const showPair = roll.pair === true || (die ? shapeOf(die) === 'parts' : false);
  const graded = roll.number === 'under' || roll.number === 'over' || Boolean(roll.success || roll.margin);
  const self = decidesSelf(roll) || selfShown;
  const ruleNames = namesFor(ruleWords(), system, roll);
  const degreeNames = namesFor(degreeWords(), system, roll);
  const meanings = degreeMeanings();
  const name = roll.label || id;
  const sample = fieldsOf(system).find(f => roll.fields.some(one => one.table === f.home && (f.cell ? f.cell.column === one.column : f.tag === one.column)))?.roll;
  const tags = sample?.tags?.length ? t('row.tags', { list: tagsSaid(system, sample.tags) }) : '';
  const formula = (key: 'total' | 'success' | 'margin', label: string, where: string) => (
    <SettingRow label={label}>
      <FormulaField value={roll[key]?.expr ?? ''} system={system} where={where} extraNames={ruleNames} meanings={meanings} placeholder={t('row.emptyHint')}
        onCommit={text => edit(draft => { if (text.trim()) draft[key] = { expr: text.trim() }; else delete draft[key]; })} />
    </SettingRow>
  );
  return (
    <Dialog open title={roll.label || t('row.namePlaceholder')} label={t('dialog.label')} sub={rollSaid(system, roll)} wide live onClose={onClose}
      onDelete={() => { onClose(); editSystem(draft => { delete draft.rolls?.[id]; if (draft.rolls && !Object.keys(draft.rolls).length) delete draft.rolls; }); }}>
      <div className="dialog-split">
        <div className="stack">
          <SettingRow label={t('row.name')}>
            <Input value={roll.label ?? ''} placeholder={t('row.namePlaceholder')}
              onChange={next => edit(draft => { if (next) draft.label = next; else delete draft.label; })} />
          </SettingRow>
          <DialogStep n={1} title={t('dialog.fields')} hint={t('dialog.fieldsHint')}>
            <MultiCombo
              prompt={t('row.addField')}
              value={roll.fields.map(one => `${one.table}\u0000${one.column}`)}
              options={columns
                .filter(([key]) => !taken.has(key) || roll.fields.some(one => `${one.table}\u0000${one.column}` === key))
                .map(([key, label, group]) => ({ value: key, label, ...(group && group !== NO_BLOCK ? { group: blockLabel(system, group) } : { group: t('row.serviceGroup'), hidden: !service && !roll.fields.some(one => `${one.table}\u0000${one.column}` === key) }) }))}
              more={hidden && !service ? { label: t('row.serviceMore', { n: hidden }), run: () => setService(true) } : undefined}
              onChange={next => edit(draft => {
                draft.fields = next.map(key => {
                  const [table, column] = key.split('\u0000');
                  return draft.fields.find(f => f.table === table && f.column === column) ?? { table: table!, column: column! };
                });
              })}
            />
            {tags ? <span className="faint">{tags}</span> : null}
          </DialogStep>
          <DialogStep n={2} title={t('dialog.how')}>
            <SettingRow label={t('row.die')}>
              <Select label={t('row.die')} value={roll.die} options={dice.map(([key, c]) => [key, c.label || key] as const) as never}
                onChange={next => edit(draft => { draft.die = next; })} />
            </SettingRow>
            <SettingRow label={t('row.number')}>
              {numberOptions.length <= 6
                ? <Segmented value={current} options={numberOptions.map(([key, label]) => ({ key, label }))} onChange={setNumber} />
                : <Select label={t('row.number')} value={current} options={numberOptions as never} onChange={setNumber} />}
            </SettingRow>
            {showPair ? (
              <SettingRow label={t('row.pair')} hint={t('row.pairHint')}>
                <Toggle on={roll.pair === true} label={t('row.pair')}
                  onChange={on => edit(draft => { if (on) draft.pair = true; else delete draft.pair; })} />
              </SettingRow>
            ) : null}
          </DialogStep>
          <DialogStep n={3} title={t('dialog.ends')}>
            <div className="choice-cards">
              <button type="button" className="choice-card" aria-pressed={!self}
                onClick={() => { setSelfShown(false); if (decidesSelf(roll)) edit(draft => { delete draft.success; delete draft.margin; delete draft.degrees; if (draft.number === 'under' || draft.number === 'over') delete draft.number; }); }}>
                <span className="choice-card__title">{t('dialog.gives')}</span>
                <span className="choice-card__hint">{t('dialog.givesHint')}</span>
              </button>
              <button type="button" className="choice-card" aria-pressed={self} onClick={() => setSelfShown(true)}>
                <span className="choice-card__title">{t('dialog.self')}</span>
                <span className="choice-card__hint">{t('dialog.selfHint')}</span>
              </button>
            </div>
            {self ? (
              <>
                {formula('success', t('row.success'), t('row.successWhere', { name }))}
                {formula('margin', t('row.margin'), t('row.marginWhere', { name }))}
                <SettingRow label={t('row.degrees')}>
                  <div className="stack">
                    <DegreesEditor value={roll.degrees} system={system} where={t('row.degreesWhere', { name })} shared={{ extraNames: degreeNames, meanings }}
                      set={next => edit(draft => { if (next === undefined) delete draft.degrees; else draft.degrees = next; })} />
                  </div>
                </SettingRow>
              </>
            ) : null}
          </DialogStep>
          <Fold title={t('dialog.more')}>
            <div className="stack">
              {formula('total', t('row.total'), t('row.totalWhere', { name }))}
              {roll.number === 'count' || roll.zero ? (
                <SettingRow label={t('row.zero')}>
                  <Select label={t('row.zero')} value={roll.zero ? roll.zero.keep ?? 'worst' : ''} options={zeroWords() as never}
                    onChange={(next: string) => edit(draft => {
                      if (next === 'worst') draft.zero = { count: 2 };
                      else if (next === 'best') draft.zero = { count: 2, keep: 'best' };
                      else delete draft.zero;
                    })} />
                </SettingRow>
              ) : null}
              {roll.number === 'count' || roll.keep !== undefined ? (
                <SettingRow label={t('row.keep')}>
                  <FormulaField value={typeof roll.keep === 'object' ? roll.keep.expr : roll.keep ?? ''} system={system} where={t('row.keepWhere', { name })} placeholder={t('row.keepAll')}
                    onCommit={text => edit(draft => { if (text.trim()) draft.keep = { expr: text.trim() }; else delete draft.keep; })} />
                </SettingRow>
              ) : null}
              <SettingRow label={t('row.moreTags')}>
                <TagsField system={system} value={roll.tags}
                  onChange={next => edit(draft => { const list = next.filter((one): one is string => typeof one === 'string'); if (list.length) draft.tags = list; else delete draft.tags; })} />
              </SettingRow>
              <EditsOnRule system={system} id={id} />
            </div>
          </Fold>
        </div>
        <aside className="dialog-split__aside">
          <span className="dialog-split__aside-title" title={t('flow.title')}>{t('flow.label')}</span>
          <RollFlow roll={roll} />
          <span className="dialog-step__hint">{t('row.arrives')}</span>
          <Arrived words={graded ? degreeWords() : degreeWords().filter(([key]) => key === NAMES.roll || key === NAMES.rolled || key === NAMES.number)} />
        </aside>
      </div>
    </Dialog>
  );
}

function fieldNames(system: System, roll: SystemRoll): string[] {
  const labels = new Map(columnsOf(system).map(([key, label]) => [key, label]));
  return roll.fields.map(one => labels.get(`${one.table}\u0000${one.column}`) ?? '').filter(Boolean);
}

export function rollSaid(system: System, roll: SystemRoll): string {
  const die = dieEntries(system).find(([key]) => key === roll.die)?.[1];
  const fields = fieldNames(system, roll);
  const shown = fields.length > 3 ? t('rolls:list.fieldsMore', { list: fields.slice(0, 3).join(', '), n: fields.length - 3 }) : fields.join(', ');
  return [die?.label, rollNumberWord(roll.number ?? 'bonus'), shown].filter(Boolean).join(' · ');
}

export function RollsSection({ system, editSystem }: { system: System; editSystem: EditSystem }) {
  const t = useT('rolls');
  const rolls = Object.entries(system.rolls ?? {});
  const die = dieEntries(system)[0]?.[0];
  const [open, setOpen] = useState<string | null>(null);
  const opened = open ? rolls.find(([id]) => id === open) : undefined;
  const add = () => { let made = ''; editSystem(draft => { made = addRoll(draft, die!); }); setOpen(made || null); };
  return (
    <Card>
      <CardHead title={t('section.title')} sub={t('section.sub')}
        actions={die ? <Button size="sm" onClick={add}>{t('section.add')}</Button> : null} />
      {rolls.length ? (
        <div className="summary-list">
          {rolls.map(([id, roll]) => {
            const degrees = degreesOf(roll);
            return (
              <SummaryRow key={id} name={roll.label || t('row.namePlaceholder')} said={rollSaid(system, roll)}
                tags={[decidesSelf(roll) ? t('list.self') : t('list.gives'), ...(degrees > 1 ? [t('list.degrees', { n: degrees })] : [])]}
                {...(roll.fields.length ? {} : { bad: t('list.noFields') })}
                onClick={() => setOpen(id)} />
            );
          })}
        </div>
      ) : (
        <Empty
          title={t('section.emptyTitle')}
          hint={die ? t('section.emptyWithDie') : t('section.emptyNoDie')}
          {...(die ? { action: <Button size="sm" onClick={add}>{t('section.add')}</Button> } : {})}
        />
      )}
      {opened ? <RollDialog id={opened[0]} roll={opened[1]} system={system} editSystem={editSystem} onClose={() => setOpen(null)} /> : null}
    </Card>
  );
}
