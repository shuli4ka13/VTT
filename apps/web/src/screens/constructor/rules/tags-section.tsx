import { useState } from 'react';
import type { System, TagContract } from '@vtt/schema';
import { tagWords, rowTables, onSheet } from '@vtt/engine';
import { Card, CardHead, Field, Fold, Select, Button, Chip, LabelInput, Dialog, SettingRow } from '../../../ui/primitives.tsx';
import { freeId, slugOf } from '../../../store/world.ts';
import { KEYS } from '../factory.ts';
import { dataT, useT, t as tg } from '../../../i18n/author.ts';
import { rowSaid } from '../tag-said.ts';
import { TagsField } from '../tags-field.tsx';
import type { WorldState } from '../../../store/world.ts';

type EditSystem = WorldState['editSystem'];

function contractSaid(tag: TagContract): string {
  const inputs = (tag.inputs ?? []).map(input => saidOf(tag, input.key));
  const outputs = (tag.outputs ?? []).map(output => saidOf(tag, output.key));
  const parts = [
    inputs.length ? inputs.join(', ') : '',
    outputs.length ? tg('tables:tag.saidOutputs', { list: outputs.join(', ') }) : '',
  ].filter(Boolean);
  return parts.length ? parts.join(' · ') : tg('tables:tag.saidEmpty');
}

const whereOf = (system: System, key: string): string[] =>
  Object.values(system.effects ?? {}).filter(effect => (effect.tags ?? []).includes(key)).map(effect => effect.label || '');

export function TagsSection({ system, editSystem }: { system: System; editSystem: EditSystem }) {
  const t = useT('tables');
  const td = dataT(system);
  const tags = Object.entries(system.tags ?? {});
  const rows = [...tagWords(system)];
  const sources = [...new Set(rows.map(([, table]) => table))];
  const [open, setOpen] = useState<string | null>(null);
  const [rollsOpen, setRollsOpen] = useState(false);
  const editTag = (key: string, change: (tag: TagContract) => void) => editSystem(draft => {
    const tag = draft.tags?.[key];
    if (tag) change(tag);
  });

  return (
    <Card>
      <CardHead
        title={t('tag.title')}
        sub={t('tag.sub')}
        actions={<Button size="sm" onClick={() => editSystem(draft => {
          const key = freeId(Object.keys(draft.tags ?? {}), KEYS.tag);
          (draft.tags ??= {})[key] = { label: td('tables:tag.new') };
          setOpen(key);
        })}>{t('tag.add')}</Button>}
      />
      {tags.length || rows.length ? (
        <div className="tags-table" role="table" aria-label={t('tag.title')}>
          <div className="tags-table__row tags-table__row--head" role="row">
            <span>{t('tag.col.name')}</span>
            <span>{t('tag.col.contract')}</span>
            <span>{t('tag.col.where')}</span>
          </div>
          {tags.map(([key, tag]) => {
            const where = whereOf(system, key).filter(Boolean);
            const inputs = (tag.inputs ?? []).map(input => saidOf(tag, input.key));
            const outputs = (tag.outputs ?? []).map(output => saidOf(tag, output.key));
            return (
              <button key={key} type="button" role="row" className="tags-table__row" onClick={() => setOpen(key)}>
                <b>{tag.label ?? key}</b>
                <span className="tags-table__contract">
                  {inputs.map(name => <span key={name} className="tags-table__chip">{name}</span>)}
                  {outputs.length ? <span className="faint">{t('tag.saidOutputs', { list: outputs.join(', ') })}</span> : null}
                  {inputs.length || outputs.length ? null : <span className="faint">{t('tag.saidEmpty')}</span>}
                </span>
                <span className="faint">{where.map(name => t('tag.whereEffect', { name })).join(', ')}</span>
              </button>
            );
          })}
          {rows.length ? (
            <>
              <button type="button" role="row" className="tags-table__row" aria-expanded={rollsOpen} onClick={() => setRollsOpen(!rollsOpen)}>
                <b>{t('tag.rolls')}</b>
                <span>{t('tag.rollsFrom', { tables: sources.join(', ') })}</span>
                <span className="faint">{t('tag.rollsCount', { count: rows.length })}</span>
              </button>
              {rollsOpen ? (
                <div className="tags-table__more">
                  <span className="faint">{t('tag.rollsNote')}</span>
                  <div className="inline inline--tight">
                    {rows.map(([word, table]) => <Chip key={`${table}:${word}`} title={t('tag.fromTable', { table })}>{rowSaid(system, word)}</Chip>)}
                  </div>
                </div>
              ) : null}
            </>
          ) : null}
        </div>
      ) : <span className="faint">{t('tag.empty')}</span>}

      {open && system.tags?.[open] ? (
        <Contract
          id={open} tag={system.tags[open]!} system={system}
          edit={change => editTag(open, change)}
          onClose={() => setOpen(null)}
          onDelete={() => { editSystem(draft => { delete draft.tags?.[open]; }); setOpen(null); }}
        />
      ) : null}
    </Card>
  );
}

const namesOf = (tag: TagContract): string[] => [...(tag.inputs ?? []).map(input => input.key), ...(tag.each ? [tag.each] : []), ...(tag.outputs ?? []).map(output => output.key), ...(tag.traits ?? []).map(trait => trait.key)];

function keyed(draft: TagContract, typed: string, fixed?: string): string {
  const text = typed.trim().replace(/\s+/g, ' ');
  const key = fixed ?? (slugOf(text) || text);
  if (key && key !== text) draft.said = { ...(draft.said ?? {}), [key]: text };
  return key;
}

function tidySaid(draft: TagContract): void {
  const used = new Set(namesOf(draft));
  const said = Object.fromEntries(Object.entries(draft.said ?? {}).filter(([key]) => used.has(key)));
  if (Object.keys(said).length) draft.said = said; else delete draft.said;
}

const saidOf = (tag: TagContract, key: string): string => tag.said?.[key] ?? key;

function Contract({ id, tag, system, edit, onClose, onDelete }: {
  id: string; tag: TagContract; system: System;
  edit: (change: (tag: TagContract) => void) => void;
  onClose: () => void;
  onDelete: () => void;
}) {
  const t = useT('tables');
  const td = dataT(system);
  const inputs = tag.inputs ?? [];
  const tables: [string, string][] = rowTables(system).filter(([, table]) => !onSheet(table)).map(([key, table]) => [key, table.label || key]);
  return (
    <Dialog open title={tag.label ?? id} label={t('tag.dialog')} sub={contractSaid(tag)} wide live onClose={onClose} onDelete={onDelete}>
      <SettingRow label={t('tag.name')}>
        <LabelInput value={tag.label ?? id} placeholder={t('common:name.tag')} onCommit={label => edit(draft => { draft.label = label; })} />
      </SettingRow>
      <Field label={t('tag.has')} hint={t('tag.hasHint')}>
        <div className="stack stack--tight">
          {inputs.map((input, index) => (
            <div key={index} className="contract-row">
              <LabelInput value={saidOf(tag, input.key)} placeholder={t('tag.inputName')} onCommit={next => edit(draft => {
                const one = draft.inputs?.[index];
                if (!one || !next.trim()) return;
                one.key = keyed(draft, next);
                tidySaid(draft);
              })} />
              <Select<string>
                value={input.kind === 'sheet' ? (input.many ? 'sheets' : 'sheet') : input.kind === 'choice' && input.many ? 'choices' : String(input.kind)}
                options={[['sheet', t('tag.sheet')], ['sheets', t('tag.sheets')], ['number', t('tag.number')], ['boolean', t('tag.yesNo')], ['choice', t('tag.choice')], ['choices', t('tag.choices')]]}
                onChange={next => edit(draft => {
                  const one = draft.inputs?.[index];
                  if (!one) return;
                  one.kind = next === 'sheets' ? 'sheet' : next === 'choices' ? 'choice' : next as never;
                  if (next === 'sheets' || next === 'choices') one.many = true; else delete one.many;
                  if (next === 'choice' || next === 'choices') { if (tables[0]) one.from = one.from ?? tables[0][0]; } else delete one.from;
                })}
              />
              {input.kind === 'choice' ? (
                <Select<string>
                  value={input.from ?? ''}
                  options={[...(input.from ? [] : [['', t('tag.pickTable')] as const]), ...tables]}
                  onChange={next => edit(draft => { const one = draft.inputs?.[index]; if (!one) return; if (next) one.from = next; else delete one.from; })}
                />
              ) : null}
              <Button size="sm" variant="ghost" title={t('tag.removeInput')} onClick={() => edit(draft => {
                draft.inputs = (draft.inputs ?? []).filter((_, at) => at !== index);
                if (!draft.inputs.length) delete draft.inputs;
                tidySaid(draft);
              })}>×</Button>
            </div>
          ))}
          <Button size="sm" onClick={() => edit(draft => {
            const key = inputs.length ? keyed(draft, td('tables:tag.input', { n: inputs.length + 1 }), `vhod_${inputs.length + 1}`) : keyed(draft, td('tables:tag.actor'), KEYS.actor);
            (draft.inputs ??= []).push({ key, kind: 'sheet' });
          })}>{t('tag.addInput')}</Button>
        </div>
      </Field>
      <Fold title={t('common:more')} summary={t('tag.moreSummary')}>
        <div className="row">
          <Field label={t('tag.each')} hint={t('tag.eachHint')}>
            <LabelInput value={tag.each ? saidOf(tag, tag.each) : ''} placeholder={t('tag.eachPlaceholder')} onCommit={next => edit(draft => {
              if (next.trim()) draft.each = keyed(draft, next); else delete draft.each;
              tidySaid(draft);
            })} />
          </Field>
          <Field label={t('tag.outputs')} hint={t('tag.outputsHint')}>
            <div className="stack stack--tight">
              {(tag.outputs ?? []).map((output, index) => (
                <div key={index} className="contract-row">
                  <LabelInput value={saidOf(tag, output.key)} placeholder={t('tag.outputName')} onCommit={next => edit(draft => {
                    const one = draft.outputs?.[index];
                    if (!one || !next.trim()) return;
                    one.key = keyed(draft, next);
                    tidySaid(draft);
                  })} />
                  <Select<string>
                    value={String(output.kind)}
                    options={[['boolean', t('tag.yesNo')], ['number', t('tag.number')], ['choice', t('tag.choice')]]}
                    onChange={next => edit(draft => {
                      const one = draft.outputs?.[index];
                      if (!one) return;
                      one.kind = next as never;
                      if (next === 'choice') one.from = one.from ?? tables[0]?.[0];
                      else delete one.from;
                      if (next === 'choice' && !one.from) delete one.from;
                    })}
                  />
                  {output.kind === 'choice' ? (
                    <Select<string>
                      value={output.from ?? ''}
                      options={tables}
                      onChange={next => edit(draft => { const one = draft.outputs?.[index]; if (one) one.from = next; })}
                    />
                  ) : null}
                  <Button size="sm" variant="ghost" title={t('tag.removeOutput')} onClick={() => edit(draft => {
                    draft.outputs = (draft.outputs ?? []).filter((_, at) => at !== index);
                    if (!draft.outputs.length) delete draft.outputs;
                    tidySaid(draft);
                  })}>×</Button>
                </div>
              ))}
              <Button size="sm" onClick={() => edit(draft => {
                const n = (draft.outputs ?? []).length + 1;
                (draft.outputs ??= []).push({ key: keyed(draft, td('tables:tag.output', { n }), `itog_${n}`), kind: 'boolean' });
              })}>{t('tag.addOutput')}</Button>
            </div>
          </Field>
          <Field label={t('tag.traits')} hint={t('tag.traitsHint')}>
            <div className="stack stack--tight">
              {(tag.traits ?? []).map((trait, index) => (
                <div key={index} className="contract-row">
                  <LabelInput value={saidOf(tag, trait.key)} placeholder={t('tag.traitName')} onCommit={next => edit(draft => {
                    const one = draft.traits?.[index];
                    if (!one || !next.trim()) return;
                    one.key = keyed(draft, next);
                    tidySaid(draft);
                  })} />
                  <Select<string>
                    value={trait.from === undefined ? 'mark' : 'table'}
                    options={[['mark', t('tag.traitMark')], ['table', t('tag.traitTable')]]}
                    onChange={next => edit(draft => {
                      const one = draft.traits?.[index];
                      if (!one) return;
                      if (next === 'table') { if (tables[0]) one.from = tables[0][0]; } else delete one.from;
                    })}
                  />
                  {trait.from !== undefined ? (
                    <Select<string>
                      value={trait.from}
                      options={tables}
                      onChange={next => edit(draft => { const one = draft.traits?.[index]; if (one) one.from = next; })}
                    />
                  ) : null}
                  <Button size="sm" variant="ghost" title={t('tag.removeTrait')} onClick={() => edit(draft => {
                    draft.traits = (draft.traits ?? []).filter((_, at) => at !== index);
                    if (!draft.traits.length) delete draft.traits;
                    tidySaid(draft);
                  })}>×</Button>
                </div>
              ))}
              <Button size="sm" onClick={() => edit(draft => {
                const n = (draft.traits ?? []).length + 1;
                (draft.traits ??= []).push({ key: keyed(draft, td('tables:tag.trait', { n }), `priznak_${n}`) });
              })}>{t('tag.addTrait')}</Button>
            </div>
          </Field>
          <Field label={t('tag.includes')} hint={t('tag.includesHint')}>
            <TagsField
              system={{ ...system, tables: {} }}
              value={tag.includes}
              known={Object.keys(system.tags ?? {}).filter(key => key !== id)}
              onChange={next => edit(draft => { const list = next.filter((t): t is string => typeof t === 'string'); if (list.length) draft.includes = list; else delete draft.includes; })}
            />
          </Field>
        </div>
      </Fold>
    </Dialog>
  );
}
