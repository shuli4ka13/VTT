import { useMemo, useState } from 'react';
import { Button, Select, Dialog, SettingRow, Segmented, Toggle, DialogStep, DangerButton, Popover } from '../../../ui/primitives.tsx';
import { AddCombo } from '../../../ui/combo.tsx';
import { blockLabel, NAMES, NAME_LABELS, NO_BLOCK, resultsOf, fieldsOf, onSheet, isSingle, ROLL_NUMBER_WORDS, rollNumberWord, numbersOf, shapeOf, tableColumnsOf, mannequin, perform, calc } from '@vtt/engine';
import type { DieConstant } from '@vtt/engine';
import { TagsField } from '../tags-field.tsx';
import { FormulaField } from '../../../ui/formula-field.tsx';
import { formulaAsLabels } from '../../../ui/formula-labels.ts';
import { dieEntries } from './dice-section.tsx';
import { GradesDialog, presetOf } from './grades-dialog.tsx';
import { TrialNumber, withFieldValue } from './trial-value.tsx';
import { blockOfColumn, byBlock } from '../field-groups.ts';
import type { Grouped } from '../field-groups.ts';
import type { System, SystemRoll, Sheet } from '@vtt/schema';
import { useWorld } from '../../../store/world.ts';
import type { WorldState } from '../../../store/world.ts';
import { editsOnRule } from '../modifier-words.ts';
import { tagSaid } from '../tag-said.ts';
import { useDragList } from '../../../ui/drag-list.ts';
import { useT, t } from '../../../i18n/author.ts';

type EditSystem = WorldState['editSystem'];
type Words = readonly (readonly [string, string, string])[];
type RollField = SystemRoll['fields'][number];

const SEP = '\u0000';
const keyOf = (one: { table: string; column: string }) => `${one.table}${SEP}${one.column}`;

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

export function columnsOf(system: System): Grouped[] {
  const out: Grouped[] = [];
  const blockOf = blockOfColumn(system);
  for (const [id, table] of Object.entries(system.tables ?? {})) {
    if (!onSheet(table)) continue;
    for (const column of tableColumnsOf(system, table)) {
      if ((column.kind ?? 'number') !== 'number') continue;
      const name = column.label || column.key;
      out.push([`${id}${SEP}${column.key}`, isSingle(table) ? name : `${table.label || id} → ${name}`, blockOf(id, column.key)]);
    }
  }
  return byBlock(system, out);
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

export const degreesOf = (roll: SystemRoll): number => (Array.isArray(roll.degrees) ? roll.degrees.length : roll.degrees ? 1 : 0);

export const decidesSelf = (roll: SystemRoll): boolean =>
  roll.number === 'under' || roll.number === 'over' || Boolean(roll.success || roll.margin) || degreesOf(roll) > 0;

const fieldsOfRoll = (system: System, one: RollField) =>
  fieldsOf(system).filter(f => f.home === one.table && (f.cell ? f.cell.column === one.column : f.tag === one.column));

function fieldNames(system: System, roll: SystemRoll): string[] {
  const labels = new Map(columnsOf(system).map(([key, label]) => [key, label]));
  return roll.fields.map(one => labels.get(keyOf(one)) ?? '').filter(Boolean);
}

export function rollSaid(system: System, roll: SystemRoll): string {
  const die = dieEntries(system).find(([key]) => key === roll.die)?.[1];
  const fields = fieldNames(system, roll);
  const shown = fields.length > 3 ? t('rolls:list.fieldsMore', { list: fields.slice(0, 3).join(', '), n: fields.length - 3 }) : fields.join(', ');
  return [die?.label, rollNumberWord(roll.number ?? 'bonus'), shown].filter(Boolean).join(' · ');
}

function FieldRow({ one, system, roll, edit, drag }: {
  one: RollField; system: System; roll: SystemRoll; edit: (change: (draft: SystemRoll) => void) => void;
  drag: ReturnType<typeof useDragList>;
}) {
  const t = useT('rolls');
  const [anchor, setAnchor] = useState<HTMLElement | null>(null);
  const table = system.tables?.[one.table];
  const column = table ? tableColumnsOf(system, table).find(c => c.key === one.column) : undefined;
  const single = table ? isSingle(table) : true;
  const where = single ? t('fields.sheet') : table?.label || one.table;
  const name = column?.label || one.column;
  const count = fieldsOfRoll(system, one).length;
  const expr = typeof column?.expr === 'object' ? column.expr.expr : '';
  const key = keyOf(one);
  const change = (fn: (draft: RollField) => void) => edit(draft => { const target = draft.fields.find(f => keyOf(f) === key); if (target) fn(target); });
  const slot = (prop: 'threshold' | 'keep', label: string, empty: string) => (
    <SettingRow label={label}>
      <FormulaField value={typeof one[prop] === 'object' ? (one[prop] as { expr: string }).expr : String(one[prop] ?? '')} system={system} where={t('fields.where', { name, what: label })} placeholder={empty}
        onCommit={text => change(draft => { if (text.trim()) draft[prop] = { expr: text.trim() }; else delete draft[prop]; })} />
    </SettingRow>
  );
  return (
    <div className={`roll-field${drag.mark(key)}`} {...drag.props(key)}>
      <span className="roll-field__grip" aria-hidden="true">⋮⋮</span>
      <span className="roll-field__main">
        <span className="roll-field__name">{where} · <b>{name}</b> <span className="faint">{t('fields.count', { count })}</span></span>
        {expr ? <span className="roll-field__expr">= {formulaAsLabels(system, expr)}</span> : null}
      </span>
      {one.tags?.length ? <span className="roll-field__tags">{one.tags.map(tag => <span key={tag} className="roll-field__tag">{tagSaid(system, tag)}</span>)}</span> : null}
      <button type="button" className="roll-field__more" aria-expanded={Boolean(anchor)} onClick={e => setAnchor(anchor ? null : e.currentTarget)}>{t('fields.more')}</button>
      <button type="button" className="roll-field__x" aria-label={t('fields.remove', { name })} title={t('fields.remove', { name })}
        onClick={() => edit(draft => { draft.fields = draft.fields.filter(f => keyOf(f) !== key); })}>✕</button>
      <Popover anchor={anchor} open={Boolean(anchor)} onClose={() => setAnchor(null)} title={t('fields.moreTitle', { name })}>
        <div className="stack">
          <SettingRow label={t('fields.tags')}>
            <TagsField system={system} value={one.tags}
              onChange={next => change(draft => { const list = next.filter((tag): tag is string => typeof tag === 'string'); if (list.length) draft.tags = list; else delete draft.tags; })} />
          </SettingRow>
          {slot('threshold', t('fields.threshold'), t('fields.thresholdEmpty'))}
          {roll.number === 'count' || one.keep !== undefined ? slot('keep', t('row.keep'), t('row.keepAll')) : null}
        </div>
      </Popover>
    </div>
  );
}

function FieldRows({ id, system, roll, edit }: { id: string; system: System; roll: SystemRoll; edit: (change: (draft: SystemRoll) => void) => void }) {
  const t = useT('rolls');
  const [service, setService] = useState(false);
  const columns = columnsOf(system);
  const taken = new Set(Object.values(system.rolls ?? {}).flatMap(one => one.fields.map(keyOf)));
  const untaken = columns.filter(([key]) => !taken.has(key));
  const hidden = untaken.filter(([, , group]) => group === NO_BLOCK).length;
  const drag = useDragList((from, to, after) => edit(draft => {
    const moving = draft.fields.find(f => keyOf(f) === from);
    if (!moving) return;
    const rest = draft.fields.filter(f => keyOf(f) !== from);
    const at = rest.findIndex(f => keyOf(f) === to);
    rest.splice(at < 0 ? rest.length : at + (after ? 1 : 0), 0, moving);
    draft.fields = rest;
  }));
  const others = Object.entries(system.rolls ?? {}).filter(([key, one]) => key !== id && one.fields.length).map(([key, one]) => `«${one.label || key}»`);
  return (
    <>
      <div className="roll-fields">
        {roll.fields.map(one => <FieldRow key={keyOf(one)} one={one} system={system} roll={roll} edit={edit} drag={drag} />)}
      </div>
      <div className="roll-fields__foot">
        <AddCombo prompt={t('fields.add')}
          options={untaken.map(([key, label, group]) => ({ value: key, label, ...(group && group !== NO_BLOCK ? { group: blockLabel(system, group) } : { group: t('row.serviceGroup'), hidden: !service }) }))}
          {...(hidden && !service ? { more: { label: t('row.serviceMore', { n: hidden }), run: () => setService(true) } } : {})}
          onPick={value => edit(draft => {
            const [table, column] = value.split(SEP);
            if (table && column && !draft.fields.some(f => f.table === table && f.column === column)) draft.fields.push({ table, column });
          })} />
        {others.length ? <span className="faint">{t('fields.others', { list: others.join(', ') })}</span> : null}
      </div>
    </>
  );
}

const roller = (sides: number) => 1 + Math.floor(Math.random() * sides);

function RollTrial({ system, roll }: { system: System; roll: SystemRoll }) {
  const t = useT('rolls');
  const compendium = useWorld(s => s.compendium);
  const fields = roll.fields.flatMap(one => fieldsOfRoll(system, one));
  const [picked, setPicked] = useState<string | null>(null);
  const [again, setAgain] = useState(0);
  const field = fields.find(f => f.tag === picked) ?? fields[0];
  const [forced, setForced] = useState<number | null>(null);
  const sheet = useMemo(() => mannequin(system as never, 'proba_a', t('trial.sheet')) as Sheet, [system, t]);
  const usual = useMemo(() => {
    if (!field) return null;
    try { return calc(system as never, sheet as never, field.tag); } catch { return null; }
  }, [system, sheet, field]);
  const tried = useMemo(() => {
    if (!field) return null;
    const used = withFieldValue(system, field, forced);
    try {
      const out = perform({ system: used as never, compendium: compendium as never, clock: null, sheets: [sheet as never], die: roller }, { op: 'roll', sheetId: sheet.id, tag: field.tag });
      const card = out.cards.flatMap(one => one?.rows ?? []).find(row => row.kind === 'roll');
      return card && card.kind === 'roll' ? { card } : null;
    } catch {
      return null;
    }
  }, [system, compendium, sheet, field, forced, again]);
  const home = field ? system.tables?.[field.home] : undefined;
  const column = field && home ? tableColumnsOf(system, home).find(c => c.key === (field.cell ? field.cell.column : field.tag)) : undefined;
  const expr = typeof column?.expr === 'object' ? column.expr.expr : '';
  const dieName = dieEntries(system).find(([key]) => key === roll.die)?.[1]?.label ?? '';
  const self = decidesSelf(roll);
  const graded = roll.number === 'under' || roll.number === 'over' || Boolean(roll.success);
  const byEffect = <span className="faint">{t('trial.byEffect')}</span>;
  const kept = tried ? tried.card.kept ?? tried.card.hits ?? tried.card.dice.reduce((sum, die) => sum + die.value, 0) : 0;
  const judged = tried?.card.judged;
  const rows: [string, React.ReactNode][] = tried ? [
    [t('trial.total'), tried.card.total],
    [t('trial.rolled'), kept],
    [t('trial.dice'), tried.card.dice.length],
    [t('flow.passed'), self && graded ? (judged?.success === undefined ? '—' : judged.success ? t('trial.yes') : t('trial.no')) : byEffect],
    [t('flow.margin'), self && (graded || roll.margin) ? (judged?.margin ?? '—') : byEffect],
    [t('flow.degree'), self && degreesOf(roll) ? (judged?.degree || '—') : byEffect],
    [t('trial.edited'), tried.card.edits.length ? t('trial.yes') : t('trial.no')],
  ] : [];
  const sign = (value: unknown) => (typeof value === 'number' && roll.number !== 'count' && roll.number !== 'sides' ? (value >= 0 ? `+${value}` : String(value)) : String(value ?? ''));
  return (
    <aside className="dialog-split__aside roll-trial">
      <div className="roll-trial__head">
        <span className="dialog-split__aside-title">{t('trial.title')}</span>
        <Button size="sm" onClick={() => setAgain(n => n + 1)} disabled={!field}>{t('trial.again')}</Button>
      </div>
      {field && tried ? (
        <div className="roll-trial__card">
          <div className="roll-trial__pick">
            <Select label={t('trial.field')} value={field.tag} options={fields.map(f => [f.tag, f.label] as const) as never} onChange={(next: string) => { setPicked(next); setForced(null); }} />
            <TrialNumber value={forced} shown={sign(usual)} label={t('trial.value')} onChange={setForced} />
          </div>
          {expr ? <span className="roll-field__expr">{field.label} = {formulaAsLabels(system, expr)}</span> : null}
          <div className="roll-trial__dice">
            {dieName ? <span className="faint">{dieName}</span> : null}
            {tried.card.dice.map((die, at) => <span key={at} className="roll-trial__die">{die.value}</span>)}
            <span className="spacer" />
            <span className="roll-trial__total">{t('trial.totalIs', { n: tried.card.total })}</span>
          </div>
        </div>
      ) : <p className="faint">{t('trial.empty')}</p>}
      {tried ? (
        <>
          <span className="roll-trial__sub">{t('trial.gives')}</span>
          <table className="roll-trial__out">
            <tbody>
              {rows.map(([label, value]) => (
                <tr key={label}><td>{label}</td><td>{value}</td></tr>
              ))}
            </tbody>
          </table>
          <span className="dialog-step__hint">{t('trial.hint')}</span>
        </>
      ) : null}
    </aside>
  );
}

export function RollDialog({ id, roll, system, editSystem, onClose }: { id: string; roll: SystemRoll; system: System; editSystem: EditSystem; onClose: () => void }) {
  const t = useT('rolls');
  const tu = useT('ui');
  const edit = (change: (draft: SystemRoll) => void) => editSystem(draft => { const one = draft.rolls?.[id]; if (one) change(one); });
  const [selfShown, setSelfShown] = useState(false);
  const [more, setMore] = useState(false);
  const [grades, setGrades] = useState(false);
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
  const self = decidesSelf(roll) || selfShown;
  const ruleNames = namesFor(ruleWords(), system, roll);
  const degreeNames = namesFor(degreeWords(), system, roll);
  const meanings = degreeMeanings();
  const name = roll.label || id;
  const formula = (key: 'total' | 'success' | 'margin', label: string, where: string) => (
    <SettingRow label={label}>
      <FormulaField value={roll[key]?.expr ?? ''} system={system} where={where} extraNames={ruleNames} meanings={meanings} placeholder={t('row.emptyHint')}
        onCommit={text => edit(draft => { if (text.trim()) draft[key] = { expr: text.trim() }; else delete draft[key]; })} />
    </SettingRow>
  );
  const remove = () => { onClose(); editSystem(draft => { delete draft.rolls?.[id]; if (draft.rolls && !Object.keys(draft.rolls).length) delete draft.rolls; }); };
  const title = (
    <input className="dialog__title-input" value={roll.label ?? ''} placeholder={t('row.namePlaceholder')} aria-label={t('row.name')}
      onChange={e => { const next = e.target.value; edit(draft => { if (next) draft.label = next; else delete draft.label; }); }} />
  );
  const footer = (
    <>
      <DangerButton onConfirm={remove}>{t('dialog.delete')}</DangerButton>
      <button type="button" className="dialog__more" aria-expanded={more} onClick={() => setMore(on => !on)}>{t('dialog.more')} {more ? '▾' : '▸'}</button>
      <span className="spacer" />
      <span className="dialog__live">{tu('dialog.live')}</span>
      <Button variant="primary" onClick={onClose}>{tu('dialog.done')}</Button>
    </>
  );
  const preset = presetOf(roll);
  const levels = degreesOf(roll);
  const gradesSaid = [
    preset ? t(`grades.preset.${preset}`) : t('grades.noMargin'),
    Array.isArray(roll.degrees) ? t('grades.levels', { count: levels }) : roll.degrees ? t('grades.byTable') : t('grades.noLevels'),
  ].join(' · ');
  if (grades) {
    return (
      <GradesDialog roll={roll} system={system} fields={roll.fields.flatMap(one => fieldsOfRoll(system, one))} edit={edit}
        shared={{ extraNames: degreeNames, meanings }} marginShared={{ extraNames: ruleNames, meanings }} back={t('grades.back', { name, system: system.name ?? '' })}
        onBack={() => setGrades(false)} onClose={onClose} />
    );
  }
  return (
    <Dialog open eyebrow={t('dialog.eyebrow', { system: system.name ?? '' })} title={title} label={t('dialog.label')} sub={rollSaid(system, roll)} wide onClose={onClose} footer={footer}>
      <div className="dialog-split">
        <div className="stack">
          <DialogStep n={1} title={t('dialog.fields')} hint={t('dialog.fieldsHint')}>
            <FieldRows id={id} system={system} roll={roll} edit={edit} />
          </DialogStep>
          <DialogStep n={2} title={t('dialog.how')}>
            <SettingRow label={t('row.die')}>
              <Select label={t('row.die')} value={roll.die} options={dice.map(([key, c]) => [key, c.label || key] as const) as never}
                onChange={next => edit(draft => { draft.die = next; })} />
            </SettingRow>
            <SettingRow label={t('row.number')}>
              <Segmented value={current} options={numberOptions.map(([key, label]) => ({ key, label: allowed.includes(key) ? t(`number.${key}`) : t('row.notFit', { word: t(`number.${key}`) }), title: label }))} onChange={setNumber} />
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
                <SettingRow label={t('grades.row')}>
                  <span className="inline inline--tight">
                    <span className="faint">{gradesSaid}</span>
                    <Button size="sm" onClick={() => setGrades(true)}>{t('grades.open')}</Button>
                  </span>
                </SettingRow>
              </>
            ) : null}
          </DialogStep>
          {more ? (
            <section className="dialog-step" aria-label={t('dialog.more')}>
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
              <SettingRow label={t('row.arrives')}>
                <Arrived words={decidesSelf(roll) ? degreeWords() : degreeWords().filter(([key]) => key === NAMES.roll || key === NAMES.rolled || key === NAMES.number)} />
              </SettingRow>
            </section>
          ) : null}
        </div>
        <RollTrial system={system} roll={roll} />
      </div>
    </Dialog>
  );
}
