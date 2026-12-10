import { describe, expect, it } from 'vitest';
import { PIECES, dropPlan, originOf, pieceStates, restorePart, returnPiece, takePiece } from '../src/model/pieces.ts';
import { lintCompendium, lintSystem } from '../src/model/lint.ts';
import { SAMPLE_WORLDS } from '../src/model/systems.ts';
import { fieldOf } from '../src/model/sheet-columns.ts';
import { world as schema } from '@vtt/schema';
import type { Compendium, System } from '../src/model/types.ts';

const piece = (id: string) => PIECES.find(one => one.id === id)!;
const empty = (): System => ({ id: 'новая', name: 'Новая', tables: {}, effects: {} } as unknown as System);
const errors = (system: System, book?: Compendium): string[] =>
  [...lintSystem(system, book), ...(book ? lintCompendium(system, book) : [])].filter(one => one.level === 'error').map(one => one.text);
const keys = (parts: { kind: string; key: string }[]): string[] => parts.map(part => `${part.kind}:${part.key}`);
const status = (system: System, id: string, book?: Compendium) => pieceStates(system, book).find(one => one.piece.id === id)!.status;
const bare = (system: System): System => { const { pieces: _pieces, ...rest } = system; return rest as System; };

const OWN = ['effect:fall', 'effect:wake', 'effect:death_now', 'effect:stabilize', 'effect:restore_death_saves', 'field:is_dead', 'field:is_stable'];

describe('набор ядра: система из кусков', () => {
  const built = (): System => {
    let system = empty();
    for (const id of ['dnd-damage', 'dnd-rest', 'dnd-death']) system = takePiece(system, piece(id));
    system.effects.damage!.description = 'Своё описание автора';
    return system;
  };

  it('взятый кусок записан: ключ, версия и что он принёс; схема принимает список', () => {
    const system = built();
    expect(system.pieces!.map(entry => [entry.id, entry.version, entry.off])).toEqual([['dnd-damage', 1, undefined], ['dnd-rest', 1, undefined], ['dnd-death', 1, undefined]]);
    expect(keys(system.pieces![0]!.parts)).toContain('effect:damage');
    expect(keys(system.pieces![2]!.parts)).toEqual(expect.arrayContaining(['effect:fall', 'field:is_dead']));
    expect(schema.system.safeParse(system).success).toBe(true);
    expect(errors(system)).toEqual([]);
  });

  it('выключил «Спасброски от смерти»: эффекты и поля ушли, «Проблемы» чистые, изменённый «Урон» цел', () => {
    const system = built();
    const plan = dropPlan(system, 'dnd-death');
    expect(keys(plan.removed)).toEqual(expect.arrayContaining([...OWN, 'field:death_ok', 'field:death_fail']));
    for (const id of ['fall', 'wake', 'death_now', 'stabilize', 'restore_death_saves']) expect(plan.system.effects[id]).toBeUndefined();
    for (const tag of ['is_dead', 'is_stable', 'death_ok', 'death_fail']) expect(fieldOf(plan.system, tag)).toBeUndefined();
    expect(plan.breaks).toEqual([]);
    expect(errors(plan.system)).toEqual([]);
    expect(plan.system.effects.damage!.description).toBe('Своё описание автора');
    expect(status(plan.system, 'dnd-death')).toBe('off');
    expect(status(plan.system, 'dnd-damage')).toBe('changed');
    expect(JSON.stringify(system)).toBe(JSON.stringify(built()));
  });

  it('вернул — эффекты и поля на месте, «Урон» по-прежнему изменён', () => {
    const back = returnPiece(dropPlan(built(), 'dnd-death').system, 'dnd-death');
    for (const id of ['fall', 'wake', 'death_now', 'stabilize', 'restore_death_saves']) expect(back.effects[id]).toBeDefined();
    expect(fieldOf(back, 'is_dead')).toBeDefined();
    expect(back.grants).toEqual(expect.arrayContaining(['fall', 'wake', 'death_now', 'stabilize']));
    expect(back.effects.damage!.description).toBe('Своё описание автора');
    expect(back.pieces!.find(entry => entry.id === 'dnd-death')).not.toHaveProperty('off');
    expect(back.pieces!.find(entry => entry.id === 'dnd-death')).not.toHaveProperty('given');
    expect(errors(back)).toEqual([]);
  });

  it('вернуть к исходному: изменённая часть снова как у донора; у выключенного куска она после этого уходит', () => {
    const system = built();
    expect(pieceStates(system).find(one => one.piece.id === 'dnd-damage')!.changed).toEqual([{ kind: 'effect', key: 'damage' }]);
    const reset = restorePart(system, 'dnd-damage', { kind: 'effect', key: 'damage' });
    expect(reset.effects.damage!.description).not.toBe('Своё описание автора');
    expect(status(reset, 'dnd-damage')).toBe('on');

    const off = built();
    off.effects.fall!.description = 'Правка автора';
    const dropped = dropPlan(off, 'dnd-death');
    expect(dropped.system.effects.fall).toBeDefined();
    expect(dropped.kept.find(one => one.part.key === 'fall')).toMatchObject({ why: 'changed' });
    expect(pieceStates(dropped.system).find(one => one.piece.id === 'dnd-death')!.changed).toEqual([{ kind: 'effect', key: 'fall' }]);
    expect(restorePart(dropped.system, 'dnd-death', { kind: 'effect', key: 'fall' }).effects.fall).toBeUndefined();
  });

  it('общее остаётся, пока нужно включённому куску, и уходит, когда выключены оба', () => {
    let system = empty();
    for (const id of ['dnd-death', 'dnd-conditions']) system = takePiece(system, piece(id));
    expect(keys(system.pieces![0]!.parts)).toContain('field:death_ok');
    const first = dropPlan(system, 'dnd-death');
    expect(fieldOf(first.system, 'death_ok')).toBeDefined();
    expect(first.kept.find(one => one.part.key === 'death_ok')).toMatchObject({ why: 'needed', by: 'dnd-conditions' });
    expect(first.breaks).toEqual([]);
    const both = dropPlan(first.system, 'dnd-conditions').system;
    expect(fieldOf(both, 'death_ok')).toBeUndefined();
    expect(Object.keys(both.effects)).toEqual([]);
  });

  it('своё одноимённое, стоявшее до взятия, куску не принадлежит: не «изменено», без значка, не уходит и не затирается', () => {
    const own = empty();
    own.effects.damage = { label: 'Мой урон', steps: [] } as never;
    const system = takePiece(own, piece('dnd-damage'));
    expect(system.effects.damage!.label).toBe('Мой урон');
    expect(keys(system.pieces![0]!.parts)).not.toContain('effect:damage');
    expect(pieceStates(system).find(one => one.piece.id === 'dnd-damage')!.changed).toEqual([]);
    expect(originOf(system).has('effect:damage')).toBe(false);
    expect(dropPlan(system, 'dnd-damage').system.effects.damage!.label).toBe('Мой урон');
  });

  it('вернуть к исходному поле — колонка остаётся на своём месте', () => {
    const system = built();
    const at = (one: System): number => one.tables!.list!.columns!.findIndex(column => column.key === 'is_dead');
    const before = at(system);
    system.tables!.list!.columns![before]!.label = 'Совсем мёртв';
    expect(keys(pieceStates(system).find(one => one.piece.id === 'dnd-death')!.changed)).toEqual(['field:is_dead']);
    const reset = restorePart(system, 'dnd-death', { kind: 'field', key: 'is_dead' });
    expect(at(reset)).toBe(before);
    expect(reset.tables!.list!.columns![before]!.label).not.toBe('Совсем мёртв');
    expect(status(reset, 'dnd-death')).toBe('on');
  });

  it('неизвестный ключ куска в списке не роняет ни статусы, ни операции', () => {
    const system = built();
    system.pieces!.push({ id: 'чужой/кусок', version: 3, parts: [{ kind: 'effect', key: 'damage' }] });
    expect(() => pieceStates(system)).not.toThrow();
    expect(dropPlan(system, 'чужой/кусок').removed).toEqual([]);
    expect(dropPlan(system, 'dnd-death').system.effects.fall).toBeUndefined();
  });

  it('значок происхождения: нетронутое из включённого куска — его, изменённое и своё — нет', () => {
    const system = built();
    system.effects.own = { label: 'Своё', steps: [] } as never;
    const origin = originOf(system);
    expect(origin.get('effect:fall')).toBe('dnd-death');
    expect(origin.has('effect:damage')).toBe(false);
    expect(origin.has('effect:own')).toBe(false);
  });
});

describe('набор ядра: каждый кусок берётся и выключается без следа', () => {
  for (const one of PIECES) {
    it(`«${one.label}»: взял и выключил — система как до взятия, «Проблемы» чистые`, () => {
      const taken = takePiece(empty(), one);
      const plan = dropPlan(taken, one.id);
      expect(plan.breaks.map(problem => problem.text)).toEqual([]);
      expect(errors(plan.system)).toEqual([]);
      expect(Object.keys(plan.system.effects)).toEqual([]);
      expect(Object.keys(plan.system.tables ?? {})).toEqual([]);
      expect((plan.system.blocks ?? []).map(block => block.key)).toEqual([]);
      expect(plan.system.grants ?? []).toEqual([]);
      const back = returnPiece(plan.system, one.id);
      expect(Object.keys(back.effects).sort()).toEqual(Object.keys(taken.effects).sort());
      expect(errors(back)).toEqual([]);
    });
  }
});

describe('набор ядра: копия образца кусков не помнит', () => {
  const world = (): { system: System; compendium: Compendium } => structuredClone(SAMPLE_WORLDS[0]) as never;

  it('куски своего донора, стоящие целиком, считаются взятыми; чужие по совпадению ключей — нет', () => {
    const { system, compendium } = world();
    const states = pieceStates(system, compendium);
    expect(states.filter(one => one.piece.donor === 'dnd5e').map(one => [one.piece.id, one.status]).filter(([, at]) => at !== 'on')).toEqual([]);
    expect(states.filter(one => one.piece.donor !== 'dnd5e').every(one => one.status === 'none')).toBe(true);
    expect(system.pieces).toBeUndefined();
  });

  it('копия с сервера: другой порядок ключей и пустая книга не делают куски «изменёнными» и «не взятыми»', () => {
    const { system } = world();
    const stored = schema.system.parse(JSON.parse(JSON.stringify(system))) as unknown as System;
    const shuffled = JSON.parse(JSON.stringify(stored, (_key, value) => (value && typeof value === 'object' && !Array.isArray(value)
      ? Object.fromEntries(Object.entries(value as Record<string, unknown>).reverse()) : value))) as System;
    for (const one of [stored, shuffled]) {
      const states = pieceStates(one, { records: [] });
      expect(states.filter(state => state.piece.donor === 'dnd5e').map(state => [state.piece.id, state.status]).filter(([, at]) => at !== 'on')).toEqual([]);
    }
    expect(keys(dropPlan(shuffled, 'dnd-death', { records: [] }).removed).sort()).toEqual([...OWN].sort());
  });

  it('изменённый «Урон» помечает свой кусок, а не соседей', () => {
    const { system, compendium } = world();
    system.effects.damage!.description = 'Своё';
    expect(pieceStates(system, compendium).filter(one => one.status === 'changed').map(one => one.piece.id)).toEqual(['dnd-damage']);
  });

  it('выключение записывает все стоящие куски разом, уносит своё и снимает правила с типа листа; ничего не ломается', () => {
    const { system, compendium } = world();
    system.effects.damage!.description = 'Своё';
    const plan = dropPlan(system, 'dnd-death', compendium);
    expect(plan.system.pieces!.map(entry => entry.id).sort()).toEqual(PIECES.filter(one => one.donor === 'dnd5e').map(one => one.id).sort());
    expect(keys(plan.removed).sort()).toEqual([...OWN].sort());
    expect(plan.system.sheets!.personazh!.grants).not.toEqual(expect.arrayContaining(['fall']));
    expect(plan.system.pieces!.find(entry => entry.id === 'dnd-death')!.given).toEqual(expect.arrayContaining([{ effect: 'fall', sheet: 'personazh' }]));
    expect(plan.breaks).toEqual([]);
    expect(errors(plan.system, compendium)).toEqual([]);
    expect(plan.system.effects.damage!.description).toBe('Своё');
    expect(schema.system.safeParse(plan.system).success).toBe(true);
  });

  it('возврат ставит правила обратно на «Персонажа», не на всех, и «Проблемы» снова чистые', () => {
    const { system, compendium } = world();
    const back = returnPiece(dropPlan(system, 'dnd-death').system, 'dnd-death', compendium);
    expect(back.sheets!.personazh!.grants).toEqual(expect.arrayContaining(['fall', 'wake', 'death_now', 'stabilize']));
    expect(back.grants ?? []).not.toEqual(expect.arrayContaining(['fall']));
    expect(errors(back, compendium)).toEqual([]);
    expect(Object.keys(bare(back).effects).sort()).toEqual(Object.keys(system.effects).sort());
    for (const id of ['fall', 'wake', 'death_now', 'stabilize', 'restore_death_saves']) expect(back.effects[id]).toEqual(system.effects[id]);
  });

  it('взять кусок, который уже стоит, ничего не меняет в системе, кроме списка', () => {
    const { system, compendium } = world();
    const next = takePiece(system, piece('dnd-death'));
    expect(bare(next)).toEqual(system);
  });
});

describe('набор ядра: кнопки отдыха образца D&D не зовут чужие правила', () => {
  it('«Спасброски от смерти», «Истощение», «Ячейки заклинаний», «Ресурсы классов», «Отдых» выключаются из полной копии без поломок', () => {
    for (const id of ['dnd-death', 'dnd-exhaustion', 'dnd-slots', 'dnd-resources', 'dnd-rest']) {
      const { system, compendium } = structuredClone(SAMPLE_WORLDS[0]) as unknown as { system: System; compendium: Compendium };
      const plan = dropPlan(system, id, { records: [] });
      expect([id, plan.breaks.filter(problem => /rest_(long|short)/.test(String(problem.where.effect))).map(problem => problem.text)]).toEqual([id, []]);
      expect(compendium.records!.length).toBeGreaterThan(0);
    }
  });
});

describe('набор ядра: каждый кусок на полной копии своего донора', () => {
  for (const sample of SAMPLE_WORLDS as unknown as { system: System; compendium: Compendium }[]) {
    for (const one of PIECES.filter(candidate => candidate.donor === sample.system.id)) {
      for (const [name, book] of [['с пустой книгой', { records: [] } as Compendium], ['с книгой образца', sample.compendium]] as const) {
        it(`«${one.label}» ${name}: выключил — система цела, вернул — «Проблемы» как были, дублей нет`, () => {
          const system = structuredClone(sample.system);
          const before = errors(system, book).sort();
          const plan = dropPlan(system, one.id, book);
          expect(schema.system.safeParse(plan.system).success).toBe(true);
          expect(plan.system.pieces!.find(entry => entry.id === one.id)!.off).toBe(true);
          expect(errors(plan.system, book).sort()).toEqual([...before, ...plan.breaks.map(problem => problem.text)].sort());
          const back = returnPiece(plan.system, one.id);
          expect(schema.system.safeParse(back).success).toBe(true);
          expect(errors(back, book).sort()).toEqual(before);
          expect(Object.keys(back.effects).sort()).toEqual(Object.keys(system.effects).sort());
          expect((back.library ?? []).map(record => record.id)).toEqual((system.library ?? []).map(record => record.id));
          expect(pieceStates(back, book).find(state => state.piece.id === one.id)!.status).toBe('on');
        });
      }
    }
  }
});

