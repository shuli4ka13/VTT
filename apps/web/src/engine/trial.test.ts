import { describe, it, expect } from 'vitest';
import { SAMPLE_WORLDS } from '@vtt/engine/samples';
import type { System, Compendium, Sheet } from '@vtt/schema';
import { trialOutcome } from './trial.ts';

const cp = SAMPLE_WORLDS.find(one => one.system.name === 'Киберпанк RED')!;
const system = cp.system as unknown as System;
const book = cp.compendium as unknown as Compendium;
const samples = cp.sheets as unknown as Sheet[];

describe('одна проба на эффект', () => {
  it('то же зерно и замки — тот же итог; новое зерно меняет незакреплённое', () => {
    const state = { seed: 4, dice: 'random' as const, kept: { 'target:hp': 30 }, hidden: false };
    const one = trialOutcome(system, book, samples, 'shoot', state);
    const two = trialOutcome(system, book, samples, 'shoot', state);
    expect(two.values).toEqual(one.values);
    expect(two.lines).toEqual(one.lines);
    const other = trialOutcome(system, book, samples, 'shoot', { ...state, seed: 5 });
    expect(other.values['target:hp']).toBe(30);
    expect(other.values).not.toEqual(one.values);
  });

  it('«Что выпало» — отдельно у А и у Б, урон из вызова — у Б', () => {
    const kept = { 'target:sp_body': 0, 'target:hp': 40, distance: 1, aim: 'po_telu', vid_oruzhiya: 'pistolet', spend_luck: 1, 'actor:luck_left': 4, 'actor:ref': 8, 'actor:skills.pistolety.rank': 6 };
    const out = trialOutcome(system, book, samples, 'shoot', { seed: 1, dice: 'max', kept, hidden: false });
    expect(out.trouble).toBeNull();
    expect(out.changes.actor).toEqual(expect.arrayContaining([{ tag: 'luck_left', from: 4, to: 3 }]));
    expect(out.changes.target.find(change => change.tag === 'hp')).toMatchObject({ from: 40 });
  });
});
