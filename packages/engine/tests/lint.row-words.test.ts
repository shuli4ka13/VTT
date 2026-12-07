import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { lintSystem } from '../src/model/lint.ts';
import type { System } from '../src/model/types.ts';

const world = (): { system: System } => JSON.parse(readFileSync(new URL('../../../samples/cyberpunk.lite.world.json', import.meta.url), 'utf8'));

const stray = (system: System) => lintSystem(system).filter(one => /нет строки/.test(one.text));

describe('сравнение входа со строкой его таблицы', () => {
  it('образец без находок: «Куда целишь == по голове» — строка есть', () => {
    expect(stray(world().system)).toEqual([]);
  });

  it('опечатка в строке — ошибка у шага словами экрана, со списком строк', () => {
    const { system } = world();
    const text = JSON.stringify(system.effects).replaceAll('\\"po_golove\\"', '\\"po_glove\\"');
    system.effects = JSON.parse(text);
    const found = stray(system);
    expect(found.length).toBeGreaterThan(0);
    expect(found.every(one => one.level === 'error' && one.where.tab === 'effects')).toBe(true);
    expect(found.some(one => one.text.includes('у «Куда целишь» нет строки «po_glove»') && one.text.includes('«по голове»'))).toBe(true);
  });

  it('обратный порядок, «не равно» и «есть в списке» тоже проверяются', () => {
    const system: System = {
      tables: { places: { label: 'Места', rows: [{ value: 'ruka', label: 'рука' }, { value: 'noga', label: 'нога' }] } },
      effects: {
        hit: {
          label: 'Удар', activation: 'manual',
          params: [{ key: 'place', label: 'Куда', kind: 'choice', from: 'places' }],
          steps: [
            { type: 'branch', if: { expr: '"golova" == @place' } },
            { type: 'end' },
            { type: 'branch', if: { expr: '@place != "ruka" and has(@place, "hvost")' } },
            { type: 'end' },
          ],
        },
      },
    } as unknown as System;
    const texts = stray(system).map(one => one.text);
    expect(texts.some(text => text.includes('«golova»'))).toBe(true);
    expect(texts.some(text => text.includes('«hvost»'))).toBe(true);
    expect(texts.some(text => text.includes('«ruka»'))).toBe(false);
  });
});
