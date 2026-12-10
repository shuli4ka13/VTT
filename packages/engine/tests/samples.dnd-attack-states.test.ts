import { describe, it, expect } from 'vitest';
import { act } from '../src/core/act.ts';
import { emptyJournal } from '../src/core/external.ts';
import { PLAYABLE_WORLDS } from '../src/model/systems.ts';
import { availableActions } from '../src/events/actions.ts';
import type { System, Sheet, Compendium } from '../src/model/types.ts';

const dnd = () => structuredClone(PLAYABLE_WORLDS.find(w => (w.system as System).id === 'dnd5e')!) as unknown as { system: System; compendium: Compendium; sheets: Sheet[] };

const worn = (sheets: Sheet[], id: string, effectId: string): Sheet[] =>
  sheets.map(s => (s.id === id ? { ...s, effects: [...(s.effects ?? []), { effectId }] } : s));

const attack = (world: ReturnType<typeof dnd>, sheets: Sheet[], from: string, weapon: string, to: string, dice: number[]): string => {
  const sheet = sheets.find(s => s.id === from)!;
  const action = availableActions(sheet, world).find(a => a.effect === 'strike' && a.id.startsWith(`${weapon}:`))!;
  let journal = emptyJournal();
  for (let i = 0; i < 8; i++) {
    const rest = [...dice];
    const out = act({ system: world.system, compendium: world.compendium, clock: null, sheets, die: () => rest.shift() ?? 10, journal } as never, { actionId: action.id, fromId: from, toIds: [to] }) as unknown as { kind: string; log: string[]; journal: typeof journal; question: { key: string } };
    if (out.kind !== 'paused') return out.log.join(' | ');
    journal = { ...out.journal, answers: { ...out.journal.answers, [out.question.key]: [] } };
  }
  throw new Error('действие так и не завершилось');
};

describe('состояния, правящие бросок атаки', () => {
  it('лежащий: вплотную по нему — с преимуществом, издали — с помехой, свои атаки — с помехой', () => {
    const world = dnd();
    const sheets = worn(worn(world.sheets, 'goblin', 'prone'), 'arven', 'prone');
    expect(attack(world, sheets, 'mirra', 'dagger', 'goblin', [3, 17, 4, 4])).toMatch(/преимуществ/i);
    expect(attack(world, sheets, 'sil', 'shortbow', 'goblin', [3, 17, 4, 4])).toMatch(/помех/i);
    expect(attack(world, sheets, 'arven', 'longsword', 'ogre', [3, 17, 4, 4])).toMatch(/помех/i);
  });

  for (const state of ['paralyzed', 'unconscious']) {
    it(`${state}: попадание вплотную — крит, издали — обычное`, () => {
      const world = dnd();
      const sheets = worn(world.sheets, 'goblin', state);
      expect(attack(world, sheets, 'arven', 'longsword', 'goblin', [15, 15, 4, 4, 4, 4])).toMatch(/крит/i);
      expect(attack(world, sheets, 'sil', 'shortbow', 'goblin', [15, 15, 4, 4, 4, 4])).not.toMatch(/крит/i);
    });
  }

  for (const state of ['poisoned', 'frightened']) {
    it(`${state}: свои атаки — с помехой, атаки по нему — обычные`, () => {
      const world = dnd();
      const sheets = worn(world.sheets, 'arven', state);
      expect(attack(world, sheets, 'arven', 'longsword', 'ogre', [3, 17, 4, 4])).toMatch(/помех/i);
      expect(attack(world, sheets, 'mirra', 'dagger', 'arven', [3, 17, 4, 4])).not.toMatch(/помех|преимуществ/i);
      expect(attack(world, world.sheets, 'arven', 'longsword', 'ogre', [3, 17, 4, 4])).not.toMatch(/помех/i);
    });
  }

  for (const state of ['stunned', 'paralyzed', 'unconscious']) {
    it(`${state}: по нему вплотную${state === 'unconscious' ? '' : ' и издали'} — с преимуществом`, () => {
      const world = dnd();
      const sheets = worn(world.sheets, 'goblin', state);
      expect(attack(world, sheets, 'mirra', 'dagger', 'goblin', [3, 17, 4, 4])).toMatch(/преимуществ/i);
      if (state !== 'unconscious') expect(attack(world, sheets, 'sil', 'shortbow', 'goblin', [3, 17, 4, 4])).toMatch(/преимуществ/i);
    });
  }

  it('ошеломлённый: попадание вплотную — не крит', () => {
    const world = dnd();
    const sheets = worn(world.sheets, 'goblin', 'stunned');
    expect(attack(world, sheets, 'arven', 'longsword', 'goblin', [15, 15, 4, 4, 4, 4])).not.toMatch(/крит/i);
  });

  it('бессознательный (он же лежит): издали преимущество и помеха гасят друг друга', () => {
    const world = dnd();
    const sheets = worn(worn(world.sheets, 'goblin', 'unconscious'), 'goblin', 'prone');
    const log = attack(world, sheets, 'sil', 'shortbow', 'goblin', [3, 17, 4, 4]);
    expect(log).toMatch(/погасили друг друга/);
    expect(log).toMatch(/\[3\] \+/);
  });

  it('истощение: бросок атаки меньше на 2 за каждую ступень', () => {
    const world = dnd();
    const exhausted = (level: number): Sheet[] => world.sheets.map(s => (s.id === 'arven' ? { ...s, values: { ...s.values, exhaustion: level } } : s));
    const none = attack(world, exhausted(0), 'arven', 'longsword', 'ogre', [10, 10, 4, 4]);
    const three = attack(world, exhausted(3), 'arven', 'longsword', 'ogre', [10, 10, 4, 4]);
    const total = (log: string): number => Number(/(\d+)\s*(?:против|vs)/i.exec(log)?.[1]);
    expect(total(none) - total(three)).toBe(6);
  });
});
