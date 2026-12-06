import type { System, Effect, Compendium, CompendiumRecord } from '@vtt/schema';
import type { Lesson, View, Move } from '../types.ts';
import { lintCompendium, flattenSystem } from '@vtt/engine';
import { fieldBy, stepsOf, is, same, actorKey, subtracts, numberOf } from '../find.ts';
import { visible } from '../anchor.ts';
import { lazyLesson, seedIn } from '../lazy.ts';
import seed from '../seeds/book.json' with { type: 'json' };

export const BOOK_RECORDS = { oath: 'krovavaya_klyatva', dash: 'ryvok', leap: 'pryzhok' } as const;

export const bookErrorsOf = (system: System, compendium: Compendium): number =>
  lintCompendium(flattenSystem(system, true), compendium).filter(problem => problem.level === 'error').length;

export const bookEffects: Lesson = lazyLesson('book-effects', words => {
  const { t } = words;
  const OATH_RECORD = t('lessonBookEffects:name.oathRecord');
  const DASH = t('lessonBookEffects:name.dash');
  const LEAP = t('lessonBookEffects:name.leap');
  const OATH = t('lessonBookEffects:name.oath');
  const FATIGUE = t('lessonBookEffects:name.fatigue');
  const HP = t('lessonBookEffects:name.hp');
  const OWN = t('lessonBookEffects:chapter.own.title');
  const SHELF_CHAPTER = t('lessonBookEffects:chapter.shelf.title');
  const ALONE = t('lessonBookEffects:chapter.alone.title');
  const SHELF = t('book:shelf.title');
  const ADD_EFFECT = t('book:record.effects.addButton');
  const ADD_BUTTON = t('book:record.buttons.add');
  const CALLS = t('records:button.effect');
  const NAME = t('common:name.effect');
  const ADD_STEP = t('constructor:brick.change.label');
  const FIELD = t('fields:target.field');
  const AMOUNT = t('stepCards:change.amount.label');

  const recordOf = (view: View, label: string): CompendiumRecord | undefined =>
    (view.compendium.records ?? []).find(record => same(record.label, label));
  const ownOf = (view: View, record: string, label: string): [string, Effect] | undefined =>
    Object.entries(recordOf(view, record)?.effects ?? {}).find(([, effect]) => same(effect.label, label));
  const shelfOf = (view: View, label: string): [string, Effect] | undefined =>
    Object.entries(view.compendium.effects ?? {}).find(([, effect]) => same(effect.label, label));
  const oath = (view: View) => ownOf(view, OATH_RECORD, OATH);
  const fatigue = (view: View) => shelfOf(view, FATIGUE);
  const fatigues = (view: View): number => [
    ...Object.values(view.compendium.effects ?? {}),
    ...(view.compendium.records ?? []).flatMap(record => Object.values(record.effects ?? {})),
  ].filter(effect => same(effect.label, FATIGUE)).length;
  const shelfShown = (view: View): boolean => view.entry === null && visible({ text: ADD_EFFECT });

  const hpOf = (view: View, found: [string, Effect] | undefined): string =>
    `@${actorKey(found?.[1])}.${fieldBy(view.system, HP)?.tag ?? ''}`;
  const appliesHp = (view: View, found: [string, Effect] | undefined): boolean =>
    stepsOf(found?.[1]).some(step => step.type === 'apply' && is(step.target, hpOf(view, found)));
  const takes = (view: View, found: [string, Effect] | undefined, amount: number): boolean =>
    stepsOf(found?.[1]).some(step => step.type === 'apply' && is(step.target, hpOf(view, found)) && subtracts(step) && numberOf(step.value) === amount);
  const calls = (view: View, record: string, found: [string, Effect] | undefined): boolean =>
    Boolean(found && (recordOf(view, record)?.bindings ?? []).some(binding => binding.effect === found[0]));

  const change = (area: string, found: (view: View) => [string, Effect] | undefined): Move[] => [
    { at: { text: ADD_STEP }, say: t(`lessonBookEffects:${area}.addStep`), done: view => stepsOf(found(view)?.[1]).some(step => step.type === 'apply') },
    { at: { text: FIELD }, say: t(`lessonBookEffects:${area}.field`), done: view => appliesHp(view, found(view)) },
    { at: { text: AMOUNT }, say: t(`lessonBookEffects:${area}.amount`) },
  ];

  const book: Compendium = {
    records: [
      { id: BOOK_RECORDS.oath, table: 'priem', label: OATH_RECORD, cells: {} },
      { id: BOOK_RECORDS.dash, table: 'priem', label: DASH, cells: {} },
      { id: BOOK_RECORDS.leap, table: 'priem', label: LEAP, cells: {} },
    ],
  };

  return {
    id: 'book-effects',
    title: t('lessonBookEffects:title'),
    sub: t('lessonBookEffects:sub'),
    start: t('lessonBookEffects:start'),
    mode: 'compendium',
    seed: seedIn(seed as unknown as System, words),
    book,
    tab: 'records',
    chapters: [
      { title: OWN, sum: t('lessonBookEffects:chapter.own.sum') },
      { title: SHELF_CHAPTER, sum: t('lessonBookEffects:chapter.shelf.sum') },
      { title: ALONE, sum: t('lessonBookEffects:chapter.alone.sum') },
    ],
    steps: [
      {
        id: 'open',
        chapter: OWN,
        lead: t('lessonBookEffects:open.lead'),
        say: t('lessonBookEffects:open.say'),
        at: { text: OATH_RECORD },
        done: view => view.entry === recordOf(view, OATH_RECORD)?.id,
        result: () => t('lessonBookEffects:open.result'),
      },
      {
        id: 'effect',
        chapter: OWN,
        say: t('lessonBookEffects:effect.say'),
        hint: t('lessonBookEffects:effect.hint'),
        at: [
          { at: { text: ADD_EFFECT }, say: t('lessonBookEffects:effect.add'), done: view => Object.keys(recordOf(view, OATH_RECORD)?.effects ?? {}).length > 0 },
          { at: { input: NAME }, say: t('lessonBookEffects:effect.name') },
        ],
        via: { text: OATH_RECORD },
        done: view => Boolean(oath(view)) && (oath(view)?.[1].activation ?? 'manual') !== 'passive',
        traps: [{
          when: view => Boolean(shelfOf(view, OATH)),
          say: t('lessonBookEffects:effect.trap'),
        }],
        result: () => t('lessonBookEffects:effect.result'),
      },
      {
        id: 'step',
        chapter: OWN,
        say: t('lessonBookEffects:step.say'),
        hint: t('lessonBookEffects:step.hint'),
        at: change('step', oath),
        via: [{ text: OATH }, { text: OATH_RECORD }],
        done: view => takes(view, oath(view), 2),
        result: () => t('lessonBookEffects:step.result'),
      },
      {
        id: 'button',
        chapter: OWN,
        say: t('lessonBookEffects:button.say'),
        hint: t('lessonBookEffects:button.hint'),
        at: [
          { at: { text: ADD_BUTTON }, say: t('lessonBookEffects:button.add'), done: view => (recordOf(view, OATH_RECORD)?.bindings ?? []).length > 0 },
          { at: { text: CALLS }, say: t('lessonBookEffects:button.effect') },
        ],
        via: { text: OATH_RECORD },
        done: view => calls(view, OATH_RECORD, oath(view)),
        result: () => t('lessonBookEffects:button.result'),
      },
      {
        id: 'shelf',
        chapter: SHELF_CHAPTER,
        lead: t('lessonBookEffects:shelf.lead'),
        say: t('lessonBookEffects:shelf.say'),
        at: [
          { at: { text: SHELF }, say: t('lessonBookEffects:shelf.open'), done: view => shelfShown(view) || Object.keys(view.compendium.effects ?? {}).length > 0 },
          { at: { text: ADD_EFFECT }, say: t('lessonBookEffects:shelf.add'), done: view => Object.keys(view.compendium.effects ?? {}).length > 0 },
          { at: { input: NAME }, say: t('lessonBookEffects:shelf.name') },
        ],
        done: view => Boolean(fatigue(view)) && (fatigue(view)?.[1].activation ?? 'manual') !== 'passive',
        traps: [{
          when: view => (view.compendium.records ?? []).some(record => Object.values(record.effects ?? {}).some(effect => same(effect.label, FATIGUE))),
          say: t('lessonBookEffects:shelf.trap'),
        }],
        result: () => t('lessonBookEffects:shelf.result'),
      },
      {
        id: 'tire',
        chapter: SHELF_CHAPTER,
        say: t('lessonBookEffects:tire.say'),
        at: change('tire', fatigue),
        via: [{ text: FATIGUE }, { text: SHELF }],
        done: view => takes(view, fatigue(view), 1),
        result: () => t('lessonBookEffects:tire.result'),
      },
      {
        id: 'use',
        chapter: SHELF_CHAPTER,
        say: t('lessonBookEffects:use.say'),
        hint: t('lessonBookEffects:use.hint'),
        at: [
          { at: { text: DASH }, say: t('lessonBookEffects:use.open'), done: view => view.entry === recordOf(view, DASH)?.id || (recordOf(view, DASH)?.bindings ?? []).length > 0 },
          { at: { text: ADD_BUTTON }, say: t('lessonBookEffects:use.add'), done: view => (recordOf(view, DASH)?.bindings ?? []).length > 0 },
          { at: { text: CALLS }, say: t('lessonBookEffects:use.effect') },
        ],
        done: view => calls(view, DASH, fatigue(view)),
        result: () => t('lessonBookEffects:use.result'),
      },
      {
        id: 'leap',
        chapter: ALONE,
        lead: t('lessonBookEffects:leap.lead'),
        alone: true,
        say: t('lessonBookEffects:leap.say'),
        goal: t('lessonBookEffects:leap.goal'),
        hint: t('lessonBookEffects:leap.hint'),
        done: view => calls(view, LEAP, fatigue(view)) && fatigues(view) === 1 && bookErrorsOf(view.system, view.compendium) === 0,
        result: () => t('lessonBookEffects:leap.result'),
      },
    ],
  };
});
