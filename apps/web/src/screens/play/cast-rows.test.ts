import { describe, it, expect } from 'vitest';
import type { Sheet } from '@vtt/schema';
import { castRows, isDense, onSceneIds } from './cast-rows.ts';

const sheet = (id: string, extra: object = {}): Sheet => ({ id, systemId: 'x', name: id, values: {}, has: [], effects: [], ...extra } as unknown as Sheet);
const ids = (row: { sheet: Sheet }[]) => row.map(one => one.sheet.id);

const sheets = [sheet('desk'), sheet('арвен'), sheet('мирра'), sheet('огр'), sheet('гоблин'), sheet('купец'), sheet('запас'), sheet('орда')];
const members = [{ role: 'gm' }, { role: 'player', sheetId: 'арвен' }, { role: 'player', sheetId: 'мирра' }];

describe('раскладка фишек на два ряда', () => {
  it('без сцены снизу листы, которыми играют, сверху остальные; стола нет', () => {
    const rows = castRows({ sheets, scene: null, members, gm: true });
    expect(ids(rows.bottom)).toEqual(['арвен', 'мирра']);
    expect(ids(rows.top)).toEqual(['огр', 'гоблин', 'купец', 'запас', 'орда']);
  });

  it('при собранной сцене: враги и NPC сверху, партия и свободные персонажи снизу, запаса нет', () => {
    const scene = { cast: [{ sheet: 'огр', as: 'foe' as const }, { sheet: 'купец', as: 'npc' as const }, { sheet: 'гоблин', as: 'pc' as const }] };
    const rows = castRows({ sheets, scene, members, gm: true });
    expect(ids(rows.top)).toEqual(['огр', 'купец']);
    expect(ids(rows.bottom)).toEqual(['арвен', 'мирра', 'гоблин']);
    expect(onSceneIds(rows).has('запас')).toBe(false);
    expect(onSceneIds(rows).has('орда')).toBe(false);
  });

  it('скрытый виден только ведущему и помечен', () => {
    const scene = { cast: [{ sheet: 'огр', as: 'foe' as const, hidden: true as const }, { sheet: 'купец', as: 'npc' as const }] };
    const gm = castRows({ sheets, scene, members, gm: true });
    expect(gm.top.map(one => [one.sheet.id, one.hidden])).toEqual([['огр', true], ['купец', false]]);
    const player = castRows({ sheets, scene, members, gm: false });
    expect(ids(player.top)).toEqual(['купец']);
  });

  it('лист, которым играет ведущий, стороны не меняет: без записи в составе он в запасе', () => {
    const scene = { cast: [] };
    const rows = castRows({ sheets, scene, members: [{ role: 'gm', sheetId: 'огр' }, ...members], gm: true });
    expect(ids(rows.top)).toEqual([]);
    expect(ids(rows.bottom)).toEqual(['арвен', 'мирра']);
  });

  it('ряд уплотняется, когда в нём больше четырёх фишек — столько крупных влезает на телефон', () => {
    expect(isDense(new Array(4))).toBe(false);
    expect(isDense(new Array(5))).toBe(true);
  });
});
