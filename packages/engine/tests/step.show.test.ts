import { describe, it, expect } from 'vitest';
import { PLAYABLE_WORLDS } from '../src/model/systems.ts';
import { lintSystem } from '../src/model/lint.ts';
import { exchange } from './play.ts';
import type { Report, Show } from '../src/core/log.ts';
import type { System, Sheet, Compendium } from '../src/model/types.ts';

const dnd = PLAYABLE_WORLDS.find(world => world.system.id === 'dnd5e')!;

const showsOf = (reports: readonly { report: Report }[]): Show[] => {
  const out: Show[] = [];
  const walk = (report: Report) => { out.push(...(report.shows ?? [])); for (const one of report.reactions ?? []) walk(one); };
  for (const entry of reports) walk(entry.report);
  return out;
};

const strike = (face: number) => exchange({
  system: dnd.system as System, compendium: dnd.compendium as Compendium, die: () => face, sheets: dnd.sheets as Sheet[],
  actionId: 'longsword:0', fromId: 'arven', toIds: ['orc'],
});

describe('шаг «Показать»', () => {
  it('атака показывает у цели попадание, крит или промах — ровно один показ, листы шаг не меняет', () => {
    expect(showsOf(strike(15).reports)).toEqual([{ fx: 'hit', from: 'arven', to: ['orc'] }]);
    expect(showsOf(strike(20).reports)).toEqual([{ fx: 'crit', from: 'arven', to: ['orc'] }]);
    expect(showsOf(strike(1).reports)).toEqual([{ fx: 'miss', from: 'arven', to: ['orc'] }]);
  });

  it('лечение показывает «лечение» от лечащего к листу — шаг стоит в самом «Лечении»', () => {
    const cure = exchange({
      system: dnd.system as System, compendium: dnd.compendium as Compendium, die: () => 4, sheets: dnd.sheets as Sheet[],
      actionId: 'cure_wounds:0', fromId: 'doran', toIds: ['arven'], inputs: { slot: 1 },
    });
    expect(showsOf(cure.reports)).toEqual([{ fx: 'heal', from: 'doran', to: ['arven'] }]);
  });

  it('«Проблемы»: неизвестная анимация — ошибка; анимация модуля не в виде «автор/имя:ключ» — ошибка; модуль не включён — предупреждение', () => {
    const system = structuredClone(dnd.system) as System;
    system.effects.probe = { label: 'Проба', steps: [
      { type: 'show', fx: 'sparkle' },
      { type: 'show', fx: 'hit', own: 'нет такого' },
      { type: 'show', fx: 'hit', own: 'ashwood/fx-pack:slash' },
    ] } as never;
    const mine = lintSystem(system).filter(p => (p.where as { effect?: string }).effect === 'probe').map(p => `${p.level}: ${p.text}`);
    expect(mine).toEqual([
      'error: анимация: нет варианта «sparkle»',
      'error: анимация модуля «нет такого»: пишется как «автор/имя:ключ»',
      'warn: анимация модуля «ashwood/fx-pack:slash»: модуль «ashwood/fx-pack» в системе не включён — за столом, где его не включил ведущий, будет встроенная',
    ]);
    system.effects.paid = { label: 'Плата', cost: [{ type: 'show', fx: 'hit' }], steps: [] } as never;
    expect(lintSystem(system).filter(p => (p.where as { effect?: string }).effect === 'paid').map(p => p.text)).toContain('«Показать» в плате не проигрывается — поставьте шаг после платы');
    system.modules = [{ id: 'ashwood/fx-pack', version: '1.0.0' }];
    expect(lintSystem(system).filter(p => (p.where as { effect?: string }).effect === 'probe')).toHaveLength(2);
  });
});
