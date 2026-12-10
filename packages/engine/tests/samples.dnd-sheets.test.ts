import { describe, it, expect } from 'vitest';
import { PLAYABLE_WORLDS, SAMPLE_WORLDS, LITE_WORLDS } from '../src/model/systems.ts';
import { flattenSystem } from '../src/model/inherit.ts';
import { lintSystem } from '../src/model/lint.ts';
import { turnMarks } from '../src/model/per-turn.ts';
import { calc, newPass } from '../src/engine/calc.ts';
import type { System, Sheet, Compendium } from '../src/model/types.ts';

const dnd = PLAYABLE_WORLDS.find(w => (w.system as System).id === 'dnd5e')!;
const system = dnd.system as System;
const compendium = dnd.compendium as Compendium;
const sheets = dnd.sheets as Sheet[];
const read = (sheet: Sheet, tag: string): unknown => calc(system, sheet, tag, newPass(system, sheet, { compendium }));
const wears = (sheet: Sheet, of: string): boolean => (sheet.has ?? []).some(one => one.of === of);

describe('D&D: данные листов образца', () => {
  it('класс брони равен базе доспеха плюс Ловкость по тяжести доспеха и щит', () => {
    const arven = sheets.find(s => s.id === 'arven')!;
    expect(wears(arven, 'chain_mail') && wears(arven, 'shield_item')).toBe(true);
    expect(read(arven, 'armor_heaviness')).toBe('tyazhelyy');
    expect(read(arven, 'ac_base')).toBe(16);
    expect(read(arven, 'ac_dex')).toBe(0);
    expect(read(arven, 'ac')).toBe(19);

    const mirra = sheets.find(s => s.id === 'mirra')!;
    expect(wears(mirra, 'leather')).toBe(true);
    expect(read(mirra, 'armor_heaviness')).toBe('legkiy');
    expect(read(mirra, 'ac')).toBe(Number(read(mirra, 'ac_base')) + Number(read(mirra, 'ac_dex')));
  });

  it('тяжесть доспеха выбрана у тех, кто в доспехе, и пуста у тех, кто без него', () => {
    for (const sheet of sheets.filter(s => s.of === 'personazh')) {
      const armored = wears(sheet, 'chain_mail') || wears(sheet, 'leather');
      expect(read(sheet, 'armor_heaviness') !== '', sheet.id).toBe(armored);
    }
  });

  it('кости скрытой атаки — только у плута', () => {
    for (const sheet of sheets.filter(s => s.of === 'personazh')) {
      const rogue = read(sheet, 'class_name') === 'plut';
      expect(Number(read(sheet, 'sneak_dice')) > 0, sheet.id).toBe(rogue);
    }
    expect(read(sheets.find(s => s.id === 'arven')!, 'sneak_dice')).toBe(0);
  });

  it('«Действие» и «Атак осталось» лежат как запас и счётчик: ничего не вписано, действие 1, атак 0 из 4', () => {
    const rows = system.tables!.turn!.rows!;
    expect(rows.find(row => row.value === 'ataki')!.cells).toMatchObject({ max: 4, start: 0 });
    expect(rows.find(row => row.value === 'deystvie')!.cells).toMatchObject({ start: 1 });
    for (const sheet of sheets.filter(s => s.of === 'personazh' || s.of === 'protivnik')) {
      expect(Object.keys(sheet.values).filter(key => key.startsWith('turn.')), sheet.id).toEqual([]);
      expect(read(sheet, 'turn.deystvie.left'), sheet.id).toBe(1);
      expect(read(sheet, 'turn.ataki.left'), sheet.id).toBe(0);
    }
  });

  it('«Перемещение» в «За ход»: всего и осталось — скорость листа, строка показана в полосе хода после «Реакции»', () => {
    const marks = turnMarks(system).map(mark => mark.key);
    expect(marks).toEqual(['deystvie', 'bonusnoe', 'reakciya', 'peremeschenie']);
    for (const sheet of sheets.filter(s => s.of === 'personazh' || s.of === 'protivnik')) {
      const speed = read(sheet, 'speed');
      expect(speed, sheet.id).toBeGreaterThan(0);
      expect(read(sheet, 'turn.peremeschenie.max'), sheet.id).toBe(speed);
      expect(read(sheet, 'turn.peremeschenie.left'), sheet.id).toBe(speed);
    }
  });
});

describe('D&D: шапка листа', () => {
  const blocks = system.blocks ?? [];
  const onHeader = blocks.filter(block => block.page === 'shapka');
  const columnsOf = (key: string) => (blocks.find(block => block.key === key)?.parts ?? []).flatMap(part => (part.columns ?? []).map(column => `${part.table}.${column}`));

  it('в сводке шапки видны инициатива и скорость', () => {
    const shown = onHeader.flatMap(block => columnsOf(block.key as string));
    expect(shown).toContain('list.initiative');
    expect(shown).toContain('list.speed');
  });

  it('характеристики с модификаторами — одной таблицей', () => {
    const owners = blocks.filter(block => columnsOf(block.key as string).some(c => c === 'abilities.score' || c === 'abilities.mod'));
    expect(owners.length).toBe(1);
    expect(columnsOf(owners[0]!.key as string)).toEqual(expect.arrayContaining(['abilities.score', 'abilities.mod']));
  });
});

describe('D&D: у каждого состояния есть значок', () => {
  for (const [name, world] of [['полный', SAMPLE_WORLDS], ['лёгкий', LITE_WORLDS]] as const) {
    it(name, () => {
      const effects = (world.find(w => w.system.id === 'dnd5e')!.system as System).effects;
      const states = Object.entries(effects).filter(([, effect]) => effect.group === 'sostoyaniya');
      expect(states.length).toBeGreaterThan(0);
      expect(states.filter(([, effect]) => !effect.icon).map(([key]) => key)).toEqual([]);
    });
  }
});

describe('D&D: «Проблемы» и чужие эффекты', () => {
  for (const [name, world] of [['полный', SAMPLE_WORLDS], ['лёгкий', LITE_WORLDS]] as const) {
    const sample = world.find(w => w.system.id === 'dnd5e')!;
    it(`${name}: никто не слушает эффект по имени`, () => {
      const found = lintSystem(flattenSystem(sample.system as System), sample.compendium as Compendium).map(p => p.text).filter(text => text.includes('по имени'));
      expect(found).toEqual([]);
    });
    it(`${name}: подписки называют метку или «*», а не ключ эффекта`, () => {
      const system = sample.system as System;
      const named: string[] = [];
      for (const [id, effect] of Object.entries(system.effects)) {
        for (const handler of effect.on ?? []) {
          const heard = /^(?:before|after|done):(.+)$/.exec(String(handler.on))?.[1];
          if (heard && heard !== '*' && system.effects[heard]) named.push(`${id} слушает ${heard}`);
        }
      }
      expect(named).toEqual([]);
    });
  }
});

describe('D&D: обычные действия боя', () => {
  const common = ['ready', 'search', 'study', 'influence', 'utilize'];

  it('есть у героя и у противника кнопками и платят «Действием»', () => {
    for (const key of common) {
      const effect = system.effects[key];
      expect(effect, key).toBeTruthy();
      const price = (effect!.params ?? []).find(param => param.kind === 'effect');
      expect(price?.default, key).toBe('cost_action');
      expect((effect!.cost ?? []).length, key).toBe(1);
      expect(effect!.steps ?? [], key).toEqual([]);
    }
    for (const kind of ['personazh', 'protivnik']) {
      const granted = new Set((system.sheets?.[kind]?.grants ?? []) as string[]);
      expect(common.filter(key => !granted.has(key)), kind).toEqual([]);
    }
  });
});
