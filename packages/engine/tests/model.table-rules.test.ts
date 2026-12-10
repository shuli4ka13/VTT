import { describe, it, expect } from 'vitest';
import { SAMPLE_WORLDS } from '../src/model/systems.ts';
import { flattenSystem } from '../src/model/inherit.ts';
import { withLibrary } from '../src/model/owned.ts';
import { facesFor, HEALTH_DEFAULT } from '../src/model/scene.ts';
import type { Scene, SceneRoom } from '../src/model/scene.ts';
import { rulesOf, tidyRules, RULE_DEFAULTS } from '../src/model/table-rules.ts';
import { faceOf } from '../src/model/looks.ts';
import { healthOf } from '../src/model/health.ts';
import { lintSystem } from '../src/model/lint.ts';
import { renameRow } from '../src/model/integrity.ts';
import type { System, Sheet, Compendium } from '../src/model/types.ts';

const dnd = (SAMPLE_WORLDS as { system: System; compendium: Compendium; sheets: Sheet[] }[])[0]!;
const system = flattenSystem(dnd.system);
const book = withLibrary(system, dnd.compendium);
const strict = { ...system, tableRules: { payment: 'strict', secret: true, health: { foe: ['dot'] }, looks: { ranen: 'Раненый' } } } as System;

describe('правила стола: своё у комнаты, иначе у системы, иначе умолчание', () => {
  it('без системы и комнаты — умолчания движка', () => {
    expect(rulesOf(system, null)).toEqual({ ...RULE_DEFAULTS, looks: {} });
    expect(rulesOf(null, undefined).health).toEqual(HEALTH_DEFAULT);
  });

  it('умолчание системы действует, комната перекрывает его явным значением', () => {
    expect(rulesOf(strict, {}).payment).toBe('strict');
    expect(rulesOf(strict, { payment: 'ask' }).payment).toBe('ask');
    expect(rulesOf(strict, {}).secret).toBe(true);
    expect(rulesOf(strict, { secret: false }).secret).toBe(false);
    expect(rulesOf(strict, { states: 'gm' }).states).toBe('gm');
  });

  it('здоровье и облики сливаются по ключам; «не менять» перекрывает подпись системы', () => {
    const acting = rulesOf(strict, { health: { npc: ['number'] }, looks: { ranen: null, tyazhelo_ranen: 'При смерти' } });
    expect(acting.health).toEqual({ foe: ['dot'], npc: ['number'], ally: HEALTH_DEFAULT.ally });
    expect(acting.looks).toEqual({ tyazhelo_ranen: 'При смерти' });
    expect(rulesOf(strict, {}).looks).toEqual({ ranen: 'Раненый' });
  });

  it('в комнате на одного умолчания системы не действуют', () => {
    expect(rulesOf(strict, {}, { solo: true })).toEqual({ ...RULE_DEFAULTS, looks: {} });
    expect(rulesOf(strict, { payment: 'trust' }, { solo: true }).payment).toBe('trust');
  });

  it('значение, равное умолчанию под ним, снимается; отличное — остаётся', () => {
    expect(tidyRules(system, { payment: 'ask', states: 'self', secret: false, reactionRolls: false })).toEqual({});
    expect(tidyRules(strict, { payment: 'strict', secret: true })).toEqual({});
    expect(tidyRules(strict, { payment: 'ask', secret: false })).toEqual({ payment: 'ask', secret: false });
    expect(tidyRules(system, { health: { foe: ['dot', 'words'], ally: ['number'] } })).toEqual({ health: { ally: ['number'] } });
    expect(tidyRules(strict, { looks: { ranen: 'Раненый', cel: null, tyazhelo_ranen: 'Плох' } })).toEqual({ looks: { tyazhelo_ranen: 'Плох' } });
    expect(tidyRules(strict, { looks: { ranen: null } })).toEqual({ looks: { ranen: null } });
  });
});

describe('облик по здоровью', () => {
  const looks = [{ id: 'main', label: 'Обычный', token: 'https://x.test/a.png' }, { id: 'hurt', label: 'Раненый', token: 'https://x.test/b.png' }];
  const hurtOf = (sheet: Sheet): Sheet => {
    const health = healthOf(system, sheet, { compendium: book, shared: dnd.sheets })!;
    return { ...sheet, values: { ...sheet.values, hp_current: Math.max(1, Math.floor((health.max ?? 10) * 0.6)) } };
  };
  const ogre = dnd.sheets.find(sheet => sheet.id === 'ogre')!;
  const orc = dnd.sheets.find(sheet => sheet.id === 'orc')!;
  const sheets = dnd.sheets.map(sheet => (sheet.id === 'ogre' ? { ...hurtOf(sheet), looks, look: 'main' } : sheet.id === 'orc' ? { ...hurtOf(sheet), looks, look: 'main' } : sheet.id === 'goblin' ? { ...sheet, looks, look: 'main' } : sheet));
  const members = [{ userId: 'gm', role: 'gm' as const, sheetId: null }, { userId: 'a', role: 'player' as const, sheetId: 'arven' }];
  const scene: Scene = { cast: [{ sheet: 'ogre', as: 'foe' }, { sheet: 'goblin', as: 'foe' }, { sheet: 'orc', as: 'foe', hidden: true }] };
  const room = (extra: Partial<SceneRoom> = {}): SceneRoom => ({ system, sheets, members, scene, looks: { ranen: 'Раненый' }, ...extra });

  it('раненый лист с обликом нужной подписи показывается им; целый и лист без такого облика — нет', () => {
    expect(ogre && orc).toBeTruthy();
    expect(healthOf(system, sheets.find(sheet => sheet.id === 'ogre')!, { compendium: book, shared: sheets })!.step!.key).toBe('ranen');
    expect(facesFor(room(), { gm: true, sheetId: null }, book)).toEqual({ ogre: 'hurt', orc: 'hurt' });
    expect(facesFor(room({ looks: { ranen: 'Нет такого' } }), { gm: true, sheetId: null }, book)).toEqual({});
    expect(facesFor(room({ looks: null }), { gm: true, sheetId: null }, book)).toEqual({});
  });

  it('игроку — только листы, которые он видит: скрытого в сводке нет', () => {
    expect(facesFor(room(), { gm: false, sheetId: 'arven' }, book)).toEqual({ ogre: 'hurt' });
    expect(facesFor(room({ scene: null }), { gm: false, sheetId: 'arven' }, book)).toEqual({ ogre: 'hurt', orc: 'hurt' });
  });

  it('уже выбранный облик в сводку не попадает; лицо берётся по ключу сводки', () => {
    const chosen = sheets.map(sheet => (sheet.id === 'ogre' ? { ...sheet, look: 'hurt' } : sheet));
    expect(facesFor(room({ sheets: chosen }), { gm: true, sheetId: null }, book)).toEqual({ orc: 'hurt' });
    const sheet = sheets.find(one => one.id === 'ogre')!;
    expect(faceOf(sheet).token).toBe('https://x.test/a.png');
    expect(faceOf(sheet, 'hurt').token).toBe('https://x.test/b.png');
    expect(faceOf(sheet, 'ghost').token).toBe('https://x.test/a.png');
  });
});

describe('проверка системы: настройка стола и облик по здоровью', () => {
  const texts = (next: System) => lintSystem(next).map(problem => problem.text);

  it('образец чист; настройка стола — только хранимая колонка таблицы стола', () => {
    expect(texts(system).filter(text => /настройк|облик по здоровью/.test(text))).toEqual([]);
    const other = Object.entries(system.tables ?? {}).find(([, table]) => table.owner !== 'desk' && table.columns?.length)!;
    const moved = { ...system, tables: { ...system.tables, [other[0]]: { ...other[1], columns: other[1].columns!.map((column, at) => (at === 0 ? { ...column, setting: true } : column)) } } } as System;
    expect(texts(moved).some(text => text.includes('таблица не у стола'))).toBe(true);
    const desk = Object.entries(system.tables ?? {}).find(([, table]) => table.owner === 'desk')!;
    const formula = { ...system, tables: { ...system.tables, [desk[0]]: { ...desk[1], columns: desk[1].columns!.map((column, at) => (at === 0 ? { ...column, setting: true, expr: { expr: '1' } } : column)) } } } as System;
    expect(texts(formula).some(text => text.includes('настройкой стола она быть не может'))).toBe(true);
  });

  it('облик по здоровью — только по ступеням системы', () => {
    expect(texts({ ...system, tableRules: { looks: { ranen: 'Раненый' } } } as System).filter(text => text.includes('облик по здоровью'))).toEqual([]);
    expect(texts({ ...system, tableRules: { looks: { net_takoy: 'Раненый' } } } as System).some(text => text.includes('ступени «net_takoy»'))).toBe(true);
    const { health: _health, ...bare } = system;
    expect(texts({ ...bare, tableRules: { looks: { ranen: 'Раненый' } } } as System).some(text => text.includes('нет ступеней здоровья'))).toBe(true);
  });

  it('переименование строки ступени ведёт за собой облик по здоровью', () => {
    const own = structuredClone({ ...system, tableRules: { looks: { ranen: 'Раненый' } } }) as System;
    const row = (own.tables![own.health!.steps!.table]!.rows ?? []).find(one => one.value === 'ranen')!;
    renameRow(own, own.health!.steps!.table, row.value, 'zadet');
    expect(own.tableRules!.looks).toEqual({ zadet: 'Раненый' });
    expect(texts(own).filter(text => text.includes('облик по здоровью'))).toEqual([]);
  });
});
