import { describe, it, expect } from 'vitest';
import { SAMPLE_WORLDS } from '../src/model/systems.ts';
import { flattenSystem } from '../src/model/inherit.ts';
import { withLibrary } from '../src/model/owned.ts';
import { closedOf, coarseShare, expandScene, healthFor, healthTags, sheetsOnScene, sideOf } from '../src/model/scene.ts';
import type { Scene, SceneRoom } from '../src/model/scene.ts';
import { authorize, unseenSheet } from '../src/core/authorize.ts';
import { perform } from '../src/core/perform.ts';
import { hasVeil, unveil, veiling } from '../src/words/veil.ts';
import { exchange } from './play.ts';
import { healthSteps } from '../src/model/health.ts';
import { describeMoment } from '../src/events/moments.ts';
import { traceLine as applyLine } from '../src/engine/steps/apply.ts';
import type { System, Sheet, Compendium } from '../src/model/types.ts';

const dnd = (SAMPLE_WORLDS as { system: System; compendium: Compendium; sheets: Sheet[] }[])[0]!;
const system = flattenSystem(dnd.system);
const book = withLibrary(system, dnd.compendium);
const members = [
  { userId: 'gm', role: 'gm' as const, sheetId: null },
  { userId: 'a', role: 'player' as const, sheetId: 'arven' },
  { userId: 'm', role: 'player' as const, sheetId: 'mirra' },
  { userId: 'new', role: 'player' as const, sheetId: null },
];
const scene: Scene = { cast: [{ sheet: 'ogre', as: 'foe' }, { sheet: 'goblin', as: 'npc' }, { sheet: 'orc', as: 'foe', hidden: true }, { sheet: 'doran', as: 'pc' }] };
const room = (extra: Partial<SceneRoom> = {}): SceneRoom & { members: typeof members } => ({ system, sheets: dnd.sheets, members, scene, ...extra });
const arven = { gm: false, sheetId: 'arven' };

describe('сцена: кто кому кто', () => {
  it('без сцены правил нет; ведущему — всё', () => {
    expect(sideOf(room({ scene: null }), arven, 'ogre')).toBe('open');
    expect(sideOf(room(), { gm: true, sheetId: null }, 'orc')).toBe('gm');
  });

  it('свой, союзник, свободный персонаж, враг, NPC, скрытый, в запасе, стол', () => {
    const r = room();
    expect(sideOf(r, arven, 'arven')).toBe('self');
    expect(sideOf(r, arven, 'mirra')).toBe('ally');
    expect(sideOf(r, arven, 'doran')).toBe('ally');
    expect(sideOf(r, arven, 'ogre')).toBe('foe');
    expect(sideOf(r, arven, 'goblin')).toBe('npc');
    expect(sideOf(r, arven, 'orc'), 'скрыт от игроков').toBe('off');
    expect(sideOf(r, arven, 'sil'), 'не в составе и никем не взят — в запасе').toBe('off');
    expect(sideOf(r, arven, 'desk')).toBe('open');
    expect(sideOf(r, arven, 'ghost')).toBe('off');
  });

  it('первое изменение состава разворачивает неявную сцену: все не-игровые листы — враги, стола и игровых нет', () => {
    const cast = expandScene(room({ scene: null })).cast;
    expect(cast.map(one => one.sheet)).toEqual(['doran', 'sil', 'goblin', 'orc', 'ogre']);
    expect(cast.every(one => one.as === 'foe' && !one.hidden)).toBe(true);
  });
});

describe('видимость здоровья', () => {
  it('закрыты хиты, максимум и всё, что от них считается', () => {
    const tags = healthTags(system);
    expect(tags.has('hp_current')).toBe(true);
    expect(tags.has('hp_max')).toBe(true);
    expect(tags.has('down'), '«на нуле» считается от хитов').toBe(true);
    expect(tags.has('ac')).toBe(false);
    expect(tags.has('level')).toBe(false);
  });

  it('врагу по умолчанию — слова и точка: чисел нет, ступень есть; значение хитов из листа убрано; свой и союзник — числом', () => {
    const r = room();
    const hurt = { ...r, sheets: dnd.sheets.map(sheet => (sheet.id === 'ogre' ? { ...sheet, values: { ...sheet.values, hp_current: 20 } } : sheet)) };
    const digest = healthFor(hurt, arven, book)!;
    expect(digest.ogre).not.toHaveProperty('value');
    expect(digest.ogre).not.toHaveProperty('max');
    expect(digest.ogre).not.toHaveProperty('share');
    expect(digest.ogre!.step).toBeTruthy();
    expect(digest.arven).toHaveProperty('value');
    expect(digest.mirra).toHaveProperty('value');
    expect(digest).not.toHaveProperty('orc');
    expect(digest).not.toHaveProperty('sil');
    const seen = sheetsOnScene(hurt, arven);
    expect(seen.map(sheet => sheet.id)).toEqual(['arven', 'mirra', 'doran', 'goblin', 'ogre', 'desk']);
    expect(seen.find(sheet => sheet.id === 'ogre')!.values).not.toHaveProperty('hp_current');
    expect(seen.find(sheet => sheet.id === 'arven')!.values).toEqual(dnd.sheets.find(sheet => sheet.id === 'arven')!.values);
    expect(closedOf(hurt, arven, 'ogre').tags.has('hp_current')).toBe(true);
    expect(closedOf(hurt, arven, 'mirra').tags.size).toBe(0);
    expect(closedOf(hurt, arven, 'orc').all).toBe(true);
  });

  it('полоса — доля десятками вверх, ноль только у нуля; число открывает всё; пустой список — ничего', () => {
    expect([0, 1, 10, 11, 95, 100].map(coarseShare)).toEqual([0, 10, 10, 20, 100, 100]);
    const hurt = (rule: SceneRoom['health']) => ({ ...room({ health: rule }), sheets: dnd.sheets.map(sheet => (sheet.id === 'ogre' ? { ...sheet, values: { ...sheet.values, hp_current: 20 } } : sheet)) });
    const bar = healthFor(hurt({ foe: ['bar'] }), arven, book)!.ogre!;
    expect(bar).toEqual({ share: 40 });
    expect(healthFor(hurt({ foe: ['number'] }), arven, book)!.ogre).toMatchObject({ value: 20, max: 59 });
    expect(closedOf(hurt({ foe: ['number'] }), arven, 'ogre').tags.size).toBe(0);
    expect(healthFor(hurt({ foe: [] }), arven, book)!.ogre).toEqual({});
  });

  it('без сцены и у системы без объявленного здоровья сводки нет и ничего не закрыто', () => {
    expect(healthFor(room({ scene: null }), arven, book)).toBeNull();
    expect(sheetsOnScene(room({ scene: null }), arven)).toEqual(dnd.sheets);
    const plain = { ...system, health: undefined } as System;
    expect(healthFor({ ...room(), system: plain }, arven, book)).toBeNull();
    expect(closedOf({ ...room(), system: plain }, arven, 'ogre').tags.size).toBe(0);
  });
});

describe('сцена — это и права', () => {
  const act = (toIds: string[]) => ({ kind: 'world' as const, op: { op: 'act' as const, intent: { actionId: 'longsword:0', fromId: 'arven', toIds } } });

  it('скрытый лист и лист из запаса для игрока — как лист, которого нет: цель, взять, бросок, правка', () => {
    const r = room();
    expect(unseenSheet(r, 'a', act(['orc']))).toBe('в комнате нет листа «orc»');
    expect(unseenSheet(r, 'a', act(['sil']))).toBe('в комнате нет листа «sil»');
    expect(unseenSheet(r, 'a', act(['ogre']))).toBeNull();
    expect(unseenSheet(r, 'a', { kind: 'claim', sheetId: 'orc' })).toBe('в комнате нет листа «orc»');
    expect(unseenSheet(r, 'new', { kind: 'world', op: { op: 'roll', sheetId: 'sil', tag: 'ac' } })).toBe('в комнате нет листа «sil»');
    expect(unseenSheet(r, 'new', { kind: 'world', op: { op: 'set', sheetId: 'orc', tag: 'hp_current', value: 1 } })).toBe('в комнате нет листа «orc»');
    expect(unseenSheet(r, 'gm', act(['orc']))).toBeNull();
    expect(unseenSheet(room({ scene: null }), 'a', act(['orc']))).toBeNull();
    const gone = perform({ system, compendium: book, clock: null, sheets: dnd.sheets, die: () => 1 }, { op: 'set', sheetId: 'arven', tag: 'level', value: 5 });
    expect(gone.kind).toBe('done');
    expect(() => perform({ system, compendium: book, clock: null, sheets: dnd.sheets, die: () => 1 }, { op: 'roll', sheetId: 'ghost', tag: 'ac' }))
      .toThrow('в комнате нет листа «ghost»');
  });

  it('новичок берёт свободного персонажа; врага и NPC взять нельзя', () => {
    const r = room();
    expect(authorize(r, 'new', { kind: 'claim', sheetId: 'doran' })).toBeNull();
    expect(authorize(r, 'new', { kind: 'claim', sheetId: 'ogre' })).toMatch(/играет ведущий/);
    expect(authorize(r, 'new', { kind: 'claim', sheetId: 'goblin' })).toMatch(/играет ведущий/);
    expect(authorize(r, 'new', { kind: 'claim', sheetId: 'orc' })).toBe('в комнате нет листа «orc»');
    expect(authorize(room({ scene: null }), 'new', { kind: 'claim', sheetId: 'ogre' }), 'без сцены — как раньше').toBeNull();
  });
});

describe('сцена: по замечаниям проверки', () => {
  it('игрок без листа при собранной сцене не действует и не правит за врага и NPC; свободного персонажа — правит', () => {
    const r = room();
    const set = (sheetId: string) => ({ kind: 'world' as const, op: { op: 'set' as const, sheetId, tag: 'level', value: 2 } });
    expect(authorize(r, 'new', set('ogre'))).toMatch(/играет ведущий/);
    expect(authorize(r, 'new', set('goblin'))).toMatch(/играет ведущий/);
    expect(authorize(r, 'new', set('doran'))).toBeNull();
    expect(authorize(r, 'new', { kind: 'world', op: { op: 'act', intent: { actionId: 'x:0', fromId: 'ogre', toIds: ['arven'] } } })).toMatch(/играет ведущий/);
    expect(authorize(room({ scene: null }), 'new', set('ogre')), 'без сцены — как раньше').toBeNull();
  });

  it('лист, которым играет ведущий, союзником не становится', () => {
    const led = { ...room(), members: [{ userId: 'gm', role: 'gm' as const, sheetId: 'ogre' }, members[1]!] };
    expect(sideOf(led, arven, 'ogre')).toBe('foe');
    expect(closedOf(led, arven, 'ogre').tags.has('hp_current')).toBe(true);
  });

  it('при «ничего» игроку не уходят и состояния-ступени врага («без сознания», «мёртв»), и архив закрытых полей', () => {
    const state = healthSteps(system).find(one => one.state)!.state!;
    const sheets = dnd.sheets.map(sheet => (sheet.id === 'ogre'
      ? { ...sheet, effects: [...sheet.effects, { effectId: state }], archive: [{ tag: 'hp_current', label: 'Хиты', value: 5, why: 'removed' as const }] }
      : sheet)) as Sheet[];
    const quiet = sheetsOnScene({ ...room({ health: { foe: [] } }), sheets }, arven).find(sheet => sheet.id === 'ogre')!;
    expect(quiet.effects.some(entry => entry.effectId === state)).toBe(false);
    expect(quiet).not.toHaveProperty('archive');
    const worded = sheetsOnScene({ ...room(), sheets }, arven).find(sheet => sheet.id === 'ogre')!;
    expect(worded.effects.some(entry => entry.effectId === state), 'при «словах» состояние видно — оно и есть ступень').toBe(true);
  });

  it('действие без цели и вход с ключом скрытого листа: «никто» не лист, скрытый — «листа нет»', () => {
    const r = room();
    const act = (extra: object) => ({ kind: 'world' as const, op: { op: 'act' as const, intent: { actionId: 'x:0', fromId: 'arven', toIds: ['~nobody'], ...extra } } });
    expect(unseenSheet(r, 'a', act({ inputs: { reach: { '~nobody': 1 } } }))).toBeNull();
    expect(unseenSheet(r, 'a', act({ inputs: { ally: 'orc' } }))).toBe('в комнате нет листа «orc»');
    expect(unseenSheet(r, 'a', act({ claims: { orc: ['advantage'] } }))).toBe('в комнате нет листа «orc»');
  });

  it('строка момента хода и «задать значение» закрываются так же', () => {
    const moment = { sheetId: 'ogre', report: { label: 'Регенерация', effect: 'x', changes: [{ tag: 'hp_current', from: 40, to: 43, sheetId: 'ogre' }] } };
    const marked = veiling(healthTags(system), () => describeMoment({ system, compendium: book }, moment as never, dnd.sheets));
    expect(unveil(marked, () => true)).toBe('Огр: «Регенерация» — Хиты: 40 → 43');
    expect(unveil(marked, () => false)).toBe('Огр: «Регенерация» — Хиты: больше');
    const line = (direction: string) => veiling(healthTags(system), () => applyLine({ sheet: 'ogre', target: 'hp_current', direction, from: 20, to: 59, amount: 39 }, { labelOf: () => 'Хиты' }));
    expect(unveil(line('set'), () => false), 'при «=» закрытый вид не называет и величину').toBe('применено: Хиты');
    expect(unveil(line('add'), () => false)).toBe('применено: Хиты +39');
  });
});

describe('строка журнала: скрытая часть', () => {
  const strike = (veil?: ReadonlySet<string>) => veiling(veil, () => exchange({
    system, compendium: book, sheets: dnd.sheets, die: (sides: number) => (sides === 20 ? 17 : 4), actionId: 'longsword:0', fromId: 'arven', toId: 'ogre',
  } as never).log.join('\n'));

  it('без пометок строка прежняя — проба, предпросмотр и лист без стола пометок не видят', () => {
    const plain = strike();
    expect(hasVeil(plain)).toBe(false);
    expect(plain).toContain('Хиты: 59 → 51');
  });

  it('с пометками строка раскрывается в оба вида: открытый — как прежняя, закрытый — без чисел хитов', () => {
    const marked = strike(healthTags(system));
    expect(hasVeil(marked)).toBe(true);
    expect(unveil(marked, () => true)).toBe(strike());
    const shut = unveil(marked, () => false);
    expect(hasVeil(shut)).toBe(false);
    expect(shut).not.toMatch(/59|51/);
    expect(shut).toContain('Хиты: меньше');
    expect(shut).toContain('применено: Хиты −8');
    expect(unveil(marked, (sheetId, tag) => sheetId === 'ogre' && tag === 'hp_current'), 'решает лист и поле пометки').toBe(strike());
    expect(unveil(marked, sheetId => sheetId !== 'ogre')).toBe(shut);
  });
});
