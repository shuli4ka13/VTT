import { describe, expect, it } from 'vitest';
import { chainOf, mapOf, tagLinks, type ChainNode } from '../src/model/sun-map.ts';
import { SAMPLE_WORLDS } from '../src/model/systems.ts';
import type { Compendium, Effect, System } from '../src/model/types.ts';

const world = SAMPLE_WORLDS[0] as { system: System; compendium: Compendium };
const dnd = world.system;

const flat = (node: ChainNode): ChainNode[] => [node, ...node.children.flatMap(flat)];

describe('цепочка записи', () => {
  it('Волшебная стрела: кнопка, плата, урон по порядку — и Щит сбоку', () => {
    const chain = chainOf(dnd, world.compendium, 'magic_missile')!;
    expect(chain.nodes).toHaveLength(1);
    const root = chain.nodes[0]!;
    expect(root).toMatchObject({ effect: 'spell_auto', via: 'button', said: 'Сотворить' });
    expect(root.seams.map(seam => seam.by)).toContain('shield');
    expect(root.children.map(child => child.via)).toEqual(['cost', 'call']);
    const damage = root.children.find(child => child.effect === 'damage')!;
    expect(damage.meddle!.sources).toContain('shield_up');
    expect(damage.seams.map(seam => seam.by)).toContain('concentration');
  });

  it('запись несёт шаги своего эффекта по порядку, чем кнопка заполняет входы и с кем эффект общий', () => {
    const chain = chainOf(dnd, world.compendium, 'fireball')!;
    const button = chain.buttons[0]!;
    expect(button).toMatchObject({ effect: 'spell_save', via: 'button', said: 'Сотворить' });
    expect(button.sun.rays[0]!.stage).toBe('cost');
    expect(button.sun.rays.some(ray => ray.bubbles.some(bubble => bubble.role === 'meddle'))).toBe(true);
    expect(button.fills.map(fill => fill.label)).toContain('Кость урона');
    expect(button.shared.length).toBeGreaterThan(0);
    expect(button.shared).not.toContain('Огненный шар');
    expect(chain.tableLabel.length).toBeGreaterThan(0);
  });

  it('выдача со входами: «Разбор» называет, чем вещь заполняет входы висящего эффекта; выдача без входов — пусто', () => {
    const system = structuredClone(dnd);
    const book = structuredClone(world.compendium);
    system.effects.t_dar = { label: 'Дар', activation: 'passive', params: [{ key: 'sila', label: 'Сила дара', kind: 'number' }], attach: [] } as unknown as Effect;
    const record = book.records!.find(one => (one.grants ?? []).length === 0 && !one.bindings)!;
    record.grants = [{ effect: 't_dar', args: { sila: { expr: '3' } } }, 'prone'];
    const chain = chainOf(system, book, record.id)!;
    const given = chain.buttons.filter(button => button.via === 'grant');
    expect(given.map(button => button.effect)).toEqual(['t_dar', 'prone']);
    expect(given[0]!.fills).toEqual([{ key: 'sila', label: 'Сила дара', value: { expr: '3' } }]);
    expect(given[1]!.fills).toEqual([]);
  });

  it('цепочка идёт по записи, а не по всем записям того же эффекта: состояния чужих заклинаний не подмешиваются', () => {
    const fireball = chainOf(dnd, world.compendium, 'fireball')!.nodes.flatMap(flat);
    const record = world.compendium.records!.find(one => one.id === 'fireball')!;
    const own = Object.values(record.cells ?? {}).filter(value => typeof value === 'string');
    for (const node of fireball.filter(one => one.via === 'state')) expect(own).toContain(node.effect);
  });

  it('круг вызовов обрывается пометкой, а не зависает', () => {
    const system = structuredClone(dnd);
    const call = (effect: string): Record<string, unknown> => ({ type: 'emit', effect, args: {} });
    system.effects.t_a = { label: 'А', steps: [call('t_b')] } as Effect;
    system.effects.t_b = { label: 'Б', steps: [call('t_a')] } as Effect;
    system.tables!.t_knopki = { label: 'Кнопки', shape: 'book', use: 'action', columns: [], bindings: [{ label: 'Нажать', effect: 't_a' }] } as never;
    const book: Compendium = { records: [{ id: 't_zapis', label: 'Запись', table: 't_knopki', cells: {} } as never] };
    const nodes = chainOf(system, book, 't_zapis')!.nodes.flatMap(flat);
    expect(nodes.map(node => node.effect)).toEqual(['t_a', 't_b', 't_a']);
    expect(nodes[2]!.again).toBe(true);
  });

  it('у каждой записи каждого образца цепочка строится', () => {
    for (const sample of SAMPLE_WORLDS as { system: System; compendium: Compendium }[]) {
      for (const record of sample.compendium.records ?? []) expect(chainOf(sample.system, sample.compendium, record.id)).not.toBeNull();
    }
  });
});

describe('связи метки и карта', () => {
  it('метка «Атака»: носят обе атаки, на бросок ставит «Бросок атаки», слышат Щит и «Показ атаки», правят четырнадцать эффектов', () => {
    const links = tagLinks(dnd, 'ataka', world.compendium);
    expect(links.carries.sort()).toEqual(['spell_strike', 'strike']);
    expect(links.marks).toEqual(['attack_roll']);
    expect(links.hears).toHaveLength(2);
    expect(links.hears).toEqual(expect.arrayContaining([{ effect: 'shield', handler: 0, phase: 'before' }, { effect: 'attack_show', handler: 0, phase: 'after' }]));
    expect(new Set(links.edits.map(edit => edit.effect)).size).toBe(14);
    expect(links.contract!.outputs!.map(output => output.key)).toContain('popal');
  });

  it('в образце D&D подписок по имени чужого эффекта нет; добавленная — находится, чтение чужого шага — тоже', () => {
    expect(mapOf(dnd, world.compendium).leaks.filter(leak => leak.kind !== 'silent-tag')).toEqual([]);
    const system = structuredClone(dnd);
    system.effects.t_po_imeni = { label: 'По имени', activation: 'passive', on: [{ on: 'after:strike', if: { expr: '@uron.total > 5' }, steps: [] }] } as Effect;
    const leaks = mapOf(system, world.compendium).leaks.filter(leak => leak.kind !== 'silent-tag');
    expect(leaks).toEqual([
      { kind: 'by-name', effect: 't_po_imeni', handler: 0, of: 'strike' },
      { kind: 'inner', effect: 't_po_imeni', handler: 0, of: 'strike', names: ['uron'] },
    ]);
  });

  it('метка с договором, которую никто не слышит и не правит, названа', () => {
    const system = structuredClone(dnd);
    system.tags!.t_tihaya = { label: 'Тихая' };
    expect(mapOf(system).leaks).toContainEqual({ kind: 'silent-tag', tag: 't_tihaya' });
  });

  it('карта раскладывает эффекты по слоям: общие вызываемые, действия кнопкой, висящие', () => {
    const map = mapOf(dnd, world.compendium);
    const layer = (id: string): string => map.effects.find(one => one.id === id)!.layer;
    expect(layer('damage')).toBe('called');
    expect(layer('attack_roll')).toBe('called');
    expect(layer('strike')).toBe('action');
    expect(layer('shield')).toBe('hanging');
    expect(map.tags.find(tag => tag.id === 'ataka')).toMatchObject({ contract: true, carries: 1, hears: 2 });
    expect(map.effects.find(one => one.id === 'shield')!.groupLabel).toBe('Реакции');
    expect(map.effects.find(one => one.id === 'strike')!.groupLabel).toBe('Атака');
  });

  it('карта: связи ведут к существующим эффектам и меткам', () => {
    for (const sample of SAMPLE_WORLDS as { system: System; compendium: Compendium }[]) {
      const map = mapOf(sample.system, sample.compendium);
      const known = new Set([...map.effects.map(one => one.id), ...map.tags.map(one => one.id), '*']);
      for (const link of map.links) {
        expect(known.has(link.from)).toBe(true);
        if (link.kind !== 'calls' && link.kind !== 'applies') expect([link.to, known.has(link.to)]).toEqual([link.to, true]);
      }
    }
  });
});
