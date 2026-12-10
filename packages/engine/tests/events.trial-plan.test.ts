import { describe, it, expect } from 'vitest';
import { SAMPLE_WORLDS } from '../src/samples.ts';
import { act, availableActions, withBook, flattenSystem, emptyJournal, trial, mannequin, trialPlan, drawTrial, trialSheets, trialSteps } from '../src/index.ts';
import type { Sheet, System } from '../src/model/types.ts';

const worldOf = (name: string) => {
  const found = SAMPLE_WORLDS.find(one => one.system.name === name)!;
  return { ...found, ...withBook(flattenSystem(found.system), found.compendium), clock: null, sheets: found.sheets as unknown as Sheet[] };
};

const seeded = (start: number) => {
  let seed = start;
  return () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
};

describe('проба эффекта: случайные поля и входы', () => {
  const cp = worldOf('Киберпанк RED');

  it('«Выстрел» читает поля действующего и цели, расчётное поле раскрыто до хранимых, вызов «Урона» — через вход', () => {
    const plan = trialPlan(cp.system, cp.compendium, cp.sheets, 'shoot');
    const keys = plan.fields.map(field => field.key);
    expect(keys).toEqual(expect.arrayContaining(['actor:ref', 'actor:skills.pistolety.rank', 'actor:luck_left', 'target:sp_body', 'target:sp_head', 'target:hp']));
    expect(keys).not.toContain('actor:skills.pistolety.total');
    expect(plan.fields.find(field => field.key === 'target:hp')).toMatchObject({ label: 'Хиты', low: 40, high: 45 });
  });

  it('образцы одинаковые — разброс от 0 до двух значений; закреплённое не меняется', () => {
    const plan = trialPlan(cp.system, cp.compendium, cp.sheets, 'shoot');
    expect(plan.fields.find(field => field.key === 'target:sp_body')).toMatchObject({ low: 0, high: 22, value: 11 });
    const random = seeded(7);
    for (let at = 0; at < 20; at += 1) {
      const drawn = drawTrial(plan, random, { 'target:hp': 30, aim: 'po_golove' });
      expect(drawn['target:hp']).toBe(30);
      expect(drawn.aim).toBe('po_golove');
      expect(drawn['target:sp_body']).toBeGreaterThanOrEqual(0);
      expect(drawn['target:sp_body']).toBeLessThanOrEqual(22);
      expect(drawn.spend_luck).toBeLessThanOrEqual(drawn['actor:luck_left'] as number);
      expect(drawn.distance).toBeLessThanOrEqual(800);
    }
  });

  it('проба считает то же, что настоящий бросок', () => {
    const [silver, raze] = cp.sheets as [Sheet, Sheet];
    const action = availableActions(silver, cp).find(one => one.label === 'Тяжёлый пистолет · Выстрелить')!;
    const inputs = { distance: 5, spend_luck: 2, aim: 'po_telu' };
    const real = act({ ...cp, sheets: [silver, raze], die: sides => sides, journal: emptyJournal() }, { actionId: action.id, fromId: silver.id, toIds: [raze.id], inputs });
    const tried = trial({
      system: cp.system, compendium: cp.compendium, effectId: 'shoot', from: silver, to: raze, dice: 'max',
      args: { ...inputs, damage_type: 'pulya', damage_dice: '3d6', vid_oruzhiya: 'pistolet' },
    });
    const valuesOf = (sheets: readonly Sheet[], id: string) => sheets.find(one => one.id === id)!.values;
    expect(valuesOf(tried.sheets, raze.id)).toEqual(valuesOf(real.sheets, raze.id));
    expect(valuesOf(tried.sheets, silver.id)).toEqual(valuesOf(real.sheets, silver.id));
    expect(valuesOf(real.sheets, raze.id).hp).not.toBe(raze.values.hp);
  });

  it('пробу по шагам видно у своего шага: плата отдельно, урон из «Урона» — у шага-вызова', () => {
    const system = cp.system as System;
    const plan = trialPlan(system, cp.compendium, cp.sheets, 'shoot');
    const values = drawTrial(plan, seeded(3), { 'target:sp_body': 0, 'target:sp_head': 0, distance: 1, spend_luck: 2, 'actor:luck_left': 5, aim: 'po_telu', vid_oruzhiya: 'pistolet', 'actor:skills.pistolety.rank': 6, 'actor:ref': 8 });
    const put = trialSheets(plan, values, mannequin(system, 'a', 'А'), mannequin(system, 'b', 'Б'));
    const out = trial({ system, compendium: cp.compendium, effectId: 'shoot', from: put.from, to: put.to, args: put.args, dice: 'max' });
    const said = trialSteps(system, cp.compendium, 'shoot', out);
    expect(said.some(one => one.part === 'cost' && one.index === 1 && /Удача в запасе/.test(one.text))).toBe(true);
    const call = system.effects.shoot!.steps!.findIndex(step => step.type === 'emit');
    expect(said.filter(one => one.part === 'steps' && one.index === call && one.sheetId === 'b').map(one => one.text).join(' ')).toMatch(/Броня тела/);
    expect(out.sheets.find(one => one.id === 'b')!.values.hp).toBeLessThan(put.to.values.hp as number);
  });

  it('шаги невзятой руки «Если» приходят пропущенными, без текста — экран выводит из них, какая рука взята', () => {
    const system = cp.system as System;
    const id = Object.keys(system.effects).find(key => system.effects[key]!.label === 'Урон')!;
    const steps = system.effects[id]!.steps!;
    const plan = trialPlan(system, cp.compendium, cp.sheets, id);
    const values = drawTrial(plan, seeded(5), { aim: 'po_golove' });
    const put = trialSheets(plan, values, mannequin(system, 'a', 'А'), mannequin(system, 'b', 'Б'));
    const out = trial({ system, compendium: cp.compendium, effectId: id, from: put.from, to: put.to, args: put.args, dice: 'max' });
    const said = trialSteps(system, cp.compendium, id, out);
    const firstArm = steps.findIndex(step => step.type === 'branch') + 1;
    const skipped = said.filter(one => one.skipped);
    expect(skipped.some(one => one.index === firstArm && one.text === '')).toBe(true);
    expect(said.some(one => one.skipped && one.text !== '')).toBe(false);
  });
});

describe('граница поля формулой', () => {
  it('Хиты не выше «Хиты, максимум» образцов, даже когда разброс от 0 до двух значений', () => {
    const cp = worldOf('Киберпанк RED');
    const same = (cp.sheets as Sheet[]).map(sheet => ({ ...sheet, values: { ...sheet.values, hp: 30 } }));
    const hp = trialPlan(cp.system, cp.compendium, same, 'shoot').fields.find(field => field.key === 'target:hp')!;
    expect(hp.low).toBe(0);
    expect(hp.high).toBeLessThanOrEqual(60);
    expect(hp.high).toBeLessThan(60);
  });
});

describe('границы входов и неявные листы', () => {
  const tiny = (extra: Record<string, unknown>) => {
    const cp = worldOf('Киберпанк RED');
    const system = structuredClone(cp.system) as System;
    system.effects.probe_bound = {
      label: 'Проба границы',
      params: [{ key: 'kto', label: 'Кто', kind: 'sheet' }, { key: 'skolko', label: 'Сколько', kind: 'number', min: 0, max: { expr: '@luck' } }],
      steps: [{ type: 'apply', target: { expr: '@kto.hp' }, value: { expr: '@skolko' } }],
      ...extra,
    } as never;
    return { cp, system };
  };

  it('граница входа голым полем — поле действующего попадает в пробу, вход не выше него', () => {
    const { cp, system } = tiny({});
    const plan = trialPlan(system, cp.compendium, cp.sheets, 'probe_bound');
    expect(plan.fields.map(field => field.key)).toContain('actor:luck');
    const random = seeded(11);
    for (let at = 0; at < 10; at += 1) {
      const drawn = drawTrial(plan, random);
      expect(drawn.skolko).toBeLessThanOrEqual(drawn['actor:luck'] as number);
    }
  });

  it('пустая область границ не выходит за верх', () => {
    const plan = { fields: [], inputs: [{ key: 'x', label: 'x', kind: 'number', value: 0, low: 3, high: 1 }] };
    expect(drawTrial(plan, seeded(2)).x).toBe(1);
  });
});
