import { describe, it, expect } from 'vitest';
import { PLAYABLE_WORLDS } from '../src/model/systems.ts';
import { formReading } from '../src/index.ts';
import type { System, Compendium } from '../src/model/types.ts';

describe('«Как набор читают»: пример цепочки до строки', () => {
  const world = PLAYABLE_WORLDS.find(one => one.system.name === 'Киберпанк RED')!;
  const system = world.system as System;
  const compendium = world.compendium as Compendium;

  it('пистолет: вещь → справочник → таблица → вход → строка → итог', () => {
    const seen = formReading(system, compendium, 'slozhnost_po_distancii', 'pistolet')!;
    expect(seen.effect).toBe('Выстрел');
    expect(seen.record).toEqual({ label: 'Тяжёлый пистолет', prop: expect.any(String), row: 'Пистолет' });
    expect(seen.via).toEqual({ table: 'Вид оружия', row: 'Пистолет', member: 'Пистолет' });
    const row = system.tables!.pistolet!.rows![seen.at!]! as { from: number; to: number; cells: Record<string, unknown> };
    expect(seen.input).toEqual({ label: 'Дистанция, метров', value: expect.any(Number), row: `${row.from}–${row.to}` });
    expect(Number(seen.input!.value)).toBeGreaterThanOrEqual(row.from);
    expect(Number(seen.input!.value)).toBeLessThanOrEqual(row.to);
    expect(seen.result).toEqual({ label: 'Сложность', value: row.cells.slozhnost });
  });

  it('книги под рукой нет — вещь названа типом', () => {
    const seen = formReading(system, { records: [] } as unknown as Compendium, 'slozhnost_po_distancii', 'pistolet')!;
    expect(seen.record).toEqual({ label: 'Оружие', prop: expect.any(String), row: 'Пистолет' });
  });

  it('таблица не из набора и чужой набор — примера нет', () => {
    expect(formReading(system, compendium, 'slozhnost_po_distancii', 'vid_oruzhiya')).toBeNull();
    expect(formReading(system, compendium, 'нет_такого', 'pistolet')).toBeNull();
  });
});
